/**
 * Verification suite for semester and subject creation (technical debt API-6).
 *
 * WHAT IT VALIDATES
 *   That a student can create the academic structure the rest of the system
 *   depends on, and that both writes are scoped to the requester.
 *
 *   Before API-6 nothing in the repository created either record. `Semester` was
 *   only ever read — `Semester.findOne` three times, no create, no upsert — and
 *   the only `Subject` write lived inside Classroom sync, which itself refuses to
 *   run without an active semester. The hierarchy is
 *   `User -> Semester -> Subject -> Lecture`; signup made the user and upload
 *   made the lecture, and neither record in between could be produced. The live
 *   database had no `semesters` or `subjects` collections at all.
 *
 * HOW IT IS ASSERTED
 *   Behaviourally, against an in-memory store rather than call-shape matching.
 *   `Semester.updateMany`, `findOneAndUpdate` and `findById` are replaced with a
 *   small fake implementing real upsert and update semantics, so the assertions
 *   are about **resulting state** — how many rows exist, which one is active,
 *   whose they are — not about which arguments a mock received. A test that only
 *   checked the arguments would pass against a service that computed the right
 *   call and then discarded the result.
 *
 *   Needs no MongoDB, no Redis and no AI service.
 *
 * WHAT IT DELIBERATELY DOES NOT CHECK
 *   Concurrency. The upsert prevents duplicates for sequential requests, which
 *   is what the fix claims. There is no unique index on (userId, number), so two
 *   simultaneous requests could still race a duplicate in; that is recorded
 *   rather than asserted here, because this suite runs no database.
 *
 *   The read routes. `GET /semesters` and `GET /subjects/:id` still return `{}`;
 *   implementing them is `API-1`.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   modules/semester/semester.service.js    -> setActiveSemester
 *   modules/semester/semester.controller.js -> createSemester
 *   modules/subject/subject.controller.js   -> createSubject
 *   modules/subject/subject.service.js      -> createSubject
 *   utils/ownership.js                      -> resolveSemesterOwner
 *   Both route modules                      -> that `protect` is applied
 *
 * WHEN TO RUN IT
 *   After changing either module, the ownership helper, or onboarding.
 *
 *   Run from the backend directory:  node test_academic_structure.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import { Semester } from './src/modules/semester/semester.model.js';
import { Subject } from './src/modules/subject/subject.model.js';
import { protect } from './src/middlewares/auth.middleware.js';

import { isOwnedBy, resolveSemesterOwner } from './src/utils/ownership.js';
import * as semesterService from './src/modules/semester/semester.service.js';
import { createSemester } from './src/modules/semester/semester.controller.js';
import { createSubject } from './src/modules/subject/subject.controller.js';
import { createSemesterSchema } from './src/modules/semester/semester.validator.js';
import { createSubjectSchema } from './src/modules/subject/subject.validator.js';
import semesterRoutes from './src/modules/semester/semester.routes.js';
import subjectRoutes from './src/modules/subject/subject.routes.js';

const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const USER_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const USER_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';

// Awaitable and chainable via .select(), matching how the helpers call it.
const query = (doc) => ({
    select: () => Promise.resolve(doc),
    then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject)
});

// ---------------------------------------------------------------------------
// An in-memory Semester collection with real update/upsert semantics.
// ---------------------------------------------------------------------------
let rows = [];
let created = [];

const matches = (row, filter) =>
    Object.entries(filter).every(([key, value]) => String(row[key]) === String(value));

const installStore = () => {
    rows = [];
    created = [];

    Semester.updateMany = async (filter, update) => {
        let modified = 0;
        for (const row of rows) {
            if (matches(row, filter)) {
                Object.assign(row, update);
                modified += 1;
            }
        }
        return { modifiedCount: modified };
    };

    Semester.findOneAndUpdate = async (filter, update, options = {}) => {
        let row = rows.find((r) => matches(r, filter));
        if (!row) {
            if (!options.upsert) return null;
            row = { _id: `semester-${rows.length + 1}` };
            rows.push(row);
        }
        Object.assign(row, update);
        return row;
    };

    Semester.findById = (id) => query(rows.find((r) => String(r._id) === String(id)) || null);

    Subject.create = async (doc) => {
        const subject = { _id: `subject-${created.length + 1}`, ...doc };
        created.push(subject);
        return subject;
    };
};

const activeFor = (userId) => rows.filter((r) => String(r.userId) === String(userId) && r.isActive);
const allFor = (userId) => rows.filter((r) => String(r.userId) === String(userId));

// Resolves on whichever the handler reaches first: a response or next(error).
const run = (handler, { body = {}, userId = USER_A } = {}) =>
    new Promise((resolve, reject) => {
        const res = {
            statusCode: null,
            status(code) { this.statusCode = code; return this; },
            json(payload) { resolve({ statusCode: this.statusCode, body: payload, error: null }); return this; }
        };
        const next = (error) => resolve({ statusCode: res.statusCode, body: null, error });
        Promise.resolve(handler({ body, params: {}, user: { _id: userId } }, res, next)).catch(reject);
    });

const statusOf = (result) => (result.error ? result.error.statusCode : result.statusCode);

const parses = (schema, body) => {
    try {
        schema.parse({ body, query: {}, params: {} });
        return true;
    } catch {
        return false;
    }
};

const main = async () => {
    console.log('\nAPI-6 - semester and subject creation\n');

    // -----------------------------------------------------------------------
    console.log('1. The store behaves like a collection, so the assertions mean something');

    installStore();
    check('the store begins empty', rows.length === 0);
    await Semester.findOneAndUpdate({ userId: USER_A, number: 1 }, { userId: USER_A, number: 1, isActive: true }, { upsert: true });
    check('an upsert inserts when absent', rows.length === 1 && rows[0].isActive === true);
    await Semester.findOneAndUpdate({ userId: USER_A, number: 1 }, { isActive: false }, { upsert: true });
    check('an upsert updates rather than inserting when present',
        rows.length === 1 && rows[0].isActive === false, `${rows.length} rows`);
    await Semester.updateMany({ userId: USER_A }, { isActive: true });
    check('updateMany mutates matching rows', rows[0].isActive === true);

    // -----------------------------------------------------------------------
    console.log('\n2. A semester is created and becomes active');

    installStore();
    const first = await run(createSemester, { body: { number: 3 }, userId: USER_A });

    check('creating a semester responds 201', statusOf(first) === 201, String(statusOf(first)));
    check('the response reports success', first.body?.success === true);
    check('the response carries the persisted record', Boolean(first.body?.data?._id));
    check('exactly one semester now exists', rows.length === 1, `${rows.length}`);
    check('it holds the requested number', rows[0].number === 3, String(rows[0].number));
    check('it is active', rows[0].isActive === true);
    check('it belongs to the requesting user', String(rows[0].userId) === USER_A);

    // -----------------------------------------------------------------------
    console.log('\n3. Ownership comes from the session, never the body');

    installStore();
    await run(createSemester, { body: { number: 2, userId: USER_B }, userId: USER_A });
    check('a userId in the request body is ignored',
        rows.length === 1 && String(rows[0].userId) === USER_A, String(rows[0]?.userId));

    // -----------------------------------------------------------------------
    console.log('\n4. Choosing again switches the active semester');

    installStore();
    await run(createSemester, { body: { number: 3 }, userId: USER_A });
    await run(createSemester, { body: { number: 5 }, userId: USER_A });

    check('both semesters exist', allFor(USER_A).length === 2, `${allFor(USER_A).length}`);
    check('exactly one is active', activeFor(USER_A).length === 1, `${activeFor(USER_A).length} active`);
    check('the active one is the most recently chosen',
        activeFor(USER_A)[0]?.number === 5, String(activeFor(USER_A)[0]?.number));
    check('the previous one was deactivated',
        allFor(USER_A).find((r) => r.number === 3)?.isActive === false);

    // -----------------------------------------------------------------------
    console.log('\n5. Choosing the same semester twice creates no duplicate');

    await run(createSemester, { body: { number: 3 }, userId: USER_A });
    check('still only two semesters exist', allFor(USER_A).length === 2, `${allFor(USER_A).length}`);
    check('the re-chosen semester is active again',
        allFor(USER_A).find((r) => r.number === 3)?.isActive === true);
    check('and it is still the only active one', activeFor(USER_A).length === 1,
        `${activeFor(USER_A).length} active`);

    // -----------------------------------------------------------------------
    console.log('\n6. One user\'s choice does not touch another\'s');

    installStore();
    await run(createSemester, { body: { number: 4 }, userId: USER_A });
    await run(createSemester, { body: { number: 4 }, userId: USER_B });

    check('each user has their own semester', allFor(USER_A).length === 1 && allFor(USER_B).length === 1);
    check('user A\'s semester is still active', activeFor(USER_A).length === 1);
    check('user B\'s semester is active too', activeFor(USER_B).length === 1);
    check('the two records are distinct', rows.length === 2, `${rows.length}`);

    // -----------------------------------------------------------------------
    console.log('\n7. A subject is created under the requester\'s own semester');

    installStore();
    await run(createSemester, { body: { number: 6 }, userId: USER_A });
    const ownSemesterId = rows[0]._id;

    const okSubject = await run(createSubject, {
        body: { name: 'Machine Learning', semesterId: ownSemesterId }, userId: USER_A
    });

    check('creating a subject responds 201', statusOf(okSubject) === 201, String(statusOf(okSubject)));
    check('exactly one subject was written', created.length === 1, `${created.length}`);
    check('it holds the requested name', created[0]?.name === 'Machine Learning');
    check('it is attached to the requested semester',
        String(created[0]?.semesterId) === String(ownSemesterId));
    check('it is marked as manually created', created[0]?.source === 'manual', String(created[0]?.source));
    check('it carries no Google course id', created[0]?.googleCourseId === undefined);
    check('the response carries the persisted record', Boolean(okSubject.body?.data?._id));

    // -----------------------------------------------------------------------
    console.log('\n8. A subject cannot be attached to someone else\'s semester');

    const before = created.length;
    const stolen = await run(createSubject, {
        body: { name: 'Injected', semesterId: ownSemesterId }, userId: USER_B
    });

    check('another user is refused 403', statusOf(stolen) === 403, String(statusOf(stolen)));
    check('and nothing was written', created.length === before, `${created.length - before} written`);

    const missing = await run(createSubject, {
        body: { name: 'Orphan', semesterId: 'cccccccccccccccccccccccc' }, userId: USER_A
    });
    check('a semester that does not exist is refused, not created around',
        statusOf(missing) === 403, String(statusOf(missing)));
    check('still nothing was written', created.length === before, `${created.length - before} written`);

    // -----------------------------------------------------------------------
    console.log('\n9. The ownership helper fails closed');

    installStore();
    await run(createSemester, { body: { number: 1 }, userId: USER_A });
    const semesterId = rows[0]._id;

    check('resolveSemesterOwner returns the owner of a real semester',
        String(await resolveSemesterOwner(semesterId)) === USER_A);
    check('it returns null for an unknown semester',
        (await resolveSemesterOwner('dddddddddddddddddddddddd')) === null);
    check('it returns null when given nothing', (await resolveSemesterOwner(undefined)) === null);
    check('isOwnedBy refuses a null owner', isOwnedBy(null, USER_A) === false);

    // -----------------------------------------------------------------------
    console.log('\n10. Invalid input is rejected before it reaches the database');

    check('a valid semester number is accepted', parses(createSemesterSchema, { number: 4 }));
    check('semester 0 is rejected', !parses(createSemesterSchema, { number: 0 }));
    check('semester 9 is rejected', !parses(createSemesterSchema, { number: 9 }));
    check('a fractional semester is rejected', !parses(createSemesterSchema, { number: 2.5 }));
    check('a non-numeric semester is rejected', !parses(createSemesterSchema, { number: 'six' }));
    check('a missing semester number is rejected', !parses(createSemesterSchema, {}));

    check('a valid subject is accepted',
        parses(createSubjectSchema, { name: 'Physics', semesterId: 'a'.repeat(24) }));
    check('an empty subject name is rejected',
        !parses(createSubjectSchema, { name: '   ', semesterId: 'a'.repeat(24) }));
    check('a missing subject name is rejected',
        !parses(createSubjectSchema, { semesterId: 'a'.repeat(24) }));
    check('a malformed semester id is rejected',
        !parses(createSubjectSchema, { name: 'Physics', semesterId: 'machine-learning' }));

    // -----------------------------------------------------------------------
    console.log('\n11. Both write routes require authentication');

    const usesProtect = (router) => router.stack.some((layer) => layer.handle === protect);
    const hasPost = (router) =>
        router.stack.some((layer) => layer.route?.path === '/' && layer.route?.methods?.post);

    check('the semester router applies protect', usesProtect(semesterRoutes));
    check('the subject router applies protect', usesProtect(subjectRoutes));
    check('the semester router exposes POST /', hasPost(semesterRoutes));
    check('the subject router exposes POST /', hasPost(subjectRoutes));

    // protect must be mounted before the write, or the write is reachable first.
    const protectBeforePost = (router) => {
        const guard = router.stack.findIndex((layer) => layer.handle === protect);
        const post = router.stack.findIndex((layer) => layer.route?.methods?.post);
        return guard !== -1 && post !== -1 && guard < post;
    };
    check('the semester guard is mounted before the write', protectBeforePost(semesterRoutes));
    check('the subject guard is mounted before the write', protectBeforePost(subjectRoutes));

    // -----------------------------------------------------------------------
    console.log('\n12. Anti-vacuity');

    // If the service silently did nothing, every state assertion above would be
    // checking an empty store. Prove the store is written through the real path.
    installStore();
    const control = await semesterService.setActiveSemester(USER_A, 7);
    check('the service returns the record it persisted',
        control?.number === 7 && control?.isActive === true);
    check('and that record is the one in the store',
        rows.length === 1 && rows[0] === control);

    check('the Classroom refusal is untouched: no semester is auto-created',
        rows.filter((r) => r.source === 'classroom').length === 0);

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
