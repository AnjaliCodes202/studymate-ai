/**
 * Verification suite for the semester and subject read surface (technical debt API-1).
 *
 * WHAT IT VALIDATES
 *   That the four reads return the requester's own records and nothing else,
 *   that a malformed identifier is refused before it reaches Mongoose, and that
 *   the five empty-object routes API-1 removed are actually gone while their
 *   working replacements remain.
 *
 *   Before API-1 all four handlers were `(req, res) => res.json({})`. They were
 *   mounted and authenticated, so a client could not tell them from working
 *   endpoints — the reason the register rated this High.
 *
 * THE AUTHORIZATION RULE, AND WHY IT IS NOT 404
 *   A record that does not exist and a record belonging to another user return
 *   the **same 403**. That is deliberate: a 404-for-missing / 403-for-yours-not
 *   split turns the endpoint into an oracle for which identifiers exist. This
 *   follows `SEC-9`, the most recent security decision in the repository, rather
 *   than the older lecture and assignment modules which still split the two.
 *
 * HOW IT IS ASSERTED
 *   Behaviourally, against an in-memory store with real query semantics —
 *   including `$in` — so the assertions are about which records come back, not
 *   about which arguments a mock received. Two users' records are present in
 *   every list test, so a missing owner filter shows up as extra data rather
 *   than as an empty result that could pass for either reason.
 *
 *   Needs no MongoDB, no Redis and no AI service.
 *
 * WHAT IT DELIBERATELY DOES NOT CHECK
 *   That `Subject.progress` is absent from the payload. It is present and always
 *   zero (`PROG-1`); the rule this project enforces is that no page *renders* it,
 *   which is a frontend concern and is asserted by the scanner in
 *   `frontend/test_no_fabricated_progress.js`.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   modules/semester/semester.controller.js -> getSemesters, getSemester
 *   modules/subject/subject.controller.js   -> getSubjects, getSubject
 *   modules/semester/semester.service.js    -> getSemestersForUser, getSemesterForUser
 *   modules/subject/subject.service.js      -> getSubjectsForUser
 *   Both validators                         -> the ObjectId param schemas
 *   lecture, video, chat, api route tables -> that the removed stubs stay removed
 *
 * WHEN TO RUN IT
 *   After changing either module, the ownership helper, or the route tables.
 *
 *   Run from the backend directory:  node test_academic_reads.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import { Semester } from './src/modules/semester/semester.model.js';
import { Subject } from './src/modules/subject/subject.model.js';
import { Lecture } from './src/modules/lecture/lecture.model.js';
import { Assignment } from './src/modules/assignment/assignment.model.js';
import { Quiz } from './src/modules/quiz/quiz.model.js';
import { FlashcardDeck } from './src/modules/flashcard/flashcard.model.js';
import { Video } from './src/modules/video/video.model.js';

import { getSemesters, getSemester } from './src/modules/semester/semester.controller.js';
import { getSubjects, getSubject } from './src/modules/subject/subject.controller.js';
import { semesterIdParamSchema } from './src/modules/semester/semester.validator.js';
import { subjectIdParamSchema } from './src/modules/subject/subject.validator.js';
import { getAllLectures } from './src/modules/lecture/lecture.controller.js';

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const USER_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const USER_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const ABSENT = 'cccccccccccccccccccccccc';

const query = (doc) => {
    const result = {
        select: () => result,
        lean: () => result,
        then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject)
    };
    return result;
};

// A chainable list result: awaitable, and supporting .sort() and .select().
const list = (docs) => {
    let projectedDocs = docs;
    const result = {
        sort: () => result,
        lean: () => result,
        select: (fields) => {
            if (typeof fields === 'string') {
                const excludes = fields.split(' ').filter(f => f.startsWith('-')).map(f => f.slice(1));
                if (excludes.length > 0) {
                    projectedDocs = projectedDocs.map(doc => {
                        const copy = { ...doc };
                        for (const ex of excludes) delete copy[ex];
                        return copy;
                    });
                }
            }
            return result;
        },
        then: (resolve, reject) => Promise.resolve(projectedDocs).then(resolve, reject)
    };
    return result;
};

// ---------------------------------------------------------------------------
// Fixtures: two users, each with a semester and a subject.
// ---------------------------------------------------------------------------
let semesters = [];
let subjects = [];
let lectures = [];

const matches = (row, filter) =>
    Object.entries(filter).every(([key, value]) => {
        if (value && typeof value === 'object' && Array.isArray(value.$in)) {
            return value.$in.some((candidate) => String(candidate) === String(row[key]));
        }
        return String(row[key]) === String(value);
    });

const installStore = () => {
    semesters = [
        { _id: 'sem-a', userId: USER_A, number: 6, isActive: true },
        { _id: 'sem-a2', userId: USER_A, number: 5, isActive: false },
        { _id: 'sem-b', userId: USER_B, number: 3, isActive: true }
    ];
    lectures = [{ _id: 'lec-a', uploadedBy: USER_A, title: 'Lecture 1', rawText: 'heavy', cleanText: 'heavy', structuredSummary: { overview: 'heavy' }, documentMetadata: { pages: 5 } }];
    subjects = [
        { _id: 'sub-a', semesterId: 'sem-a', name: 'Machine Learning', source: 'manual', progress: 0 },
        { _id: 'sub-a2', semesterId: 'sem-a2', name: 'Databases', source: 'classroom', progress: 0 },
        { _id: 'sub-b', semesterId: 'sem-b', name: 'Private Course', source: 'manual', progress: 0 }
    ];

    Semester.find = (filter) => list(semesters.filter((row) => matches(row, filter)));
    Semester.findOne = async (filter) => semesters.find((row) => matches(row, filter)) || null;
    Semester.findById = (id) => query(semesters.find((row) => String(row._id) === String(id)) || null);

    Subject.find = (filter) => list(subjects.filter((row) => matches(row, filter)));
    Subject.findById = (id) => query(subjects.find((row) => String(row._id) === String(id)) || null);
    Lecture.find = (filter) => list(lectures.filter((row) => matches(row, filter)));

    Assignment.find = () => list([]);
    Quiz.countDocuments = async () => 0;
    FlashcardDeck.countDocuments = async () => 0;
    Video.countDocuments = async () => 0;
};

const run = (handler, { params = {}, userId = USER_A } = {}) =>
    new Promise((resolve, reject) => {
        const res = {
            statusCode: null,
            status(code) { this.statusCode = code; return this; },
            json(payload) { resolve({ statusCode: this.statusCode, body: payload, error: null }); return this; }
        };
        const next = (error) => resolve({ statusCode: res.statusCode, body: null, error });
        Promise.resolve(handler({ params, body: {}, user: { _id: userId } }, res, next)).catch(reject);
    });

const statusOf = (result) => (result.error ? result.error.statusCode : result.statusCode);
const dataOf = (result) => result.body?.data;

const parses = (schema, params) => {
    try {
        schema.parse({ body: {}, query: {}, params });
        return true;
    } catch {
        return false;
    }
};

/** Every route path a router object declares, as "METHOD /path". */
const routesOf = (router) => router.stack
    .filter((layer) => layer.route)
    .flatMap((layer) => Object.keys(layer.route.methods).map((m) => `${m.toUpperCase()} ${layer.route.path}`));

// ---------------------------------------------------------------------------
// Route tables that cannot be imported here.
//
// `lecture.routes.js`, `video.routes.js` and `routes/api.routes.js` reach their
// controllers, which construct BullMQ queues, which open a Redis connection at
// import time. Importing them made this suite take between 5 and 120 seconds
// depending on whether Redis answered — and the runner's whole promise is that a
// suite needs nothing running. So those three are read as source instead.
//
// Comments are stripped first. This file's own explanatory comments name the
// removed paths, and so do the ones left in the route files recording what was
// deleted — without stripping, every "is gone" assertion would match its own
// documentation and pass on unremoved code. That is the TEST-5 lesson.
// ---------------------------------------------------------------------------
const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const withoutComments = (source) => source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const routeSource = (relativePath) =>
    withoutComments(fs.readFileSync(path.join(projectRoot, relativePath), 'utf8'));

/** True when the file registers this exact method and path. */
const declares = (source, method, routePath) =>
    new RegExp(`router\\.${method}\\(\\s*['"\`]${routePath.replace(/[/:$*+?.()|[\]{}]/g, '\\$&')}['"\`]`)
        .test(source);

const main = async () => {
    console.log('\nAPI-1 - semester and subject reads\n');

    installStore();

    // -----------------------------------------------------------------------
    console.log('1. The store discriminates, so the assertions mean something');

    check('both users have records', semesters.length === 3 && subjects.length === 3);
    check('the store filters by owner', (await Semester.find({ userId: USER_B })).length === 1);
    check('the store supports $in', (await Subject.find({ semesterId: { $in: ['sem-a', 'sem-a2'] } })).length === 2);

    // -----------------------------------------------------------------------
    console.log('\n2. GET /semesters returns only the requester\'s semesters');

    const semList = await run(getSemesters, { userId: USER_A });
    check('responds 200', statusOf(semList) === 200, String(statusOf(semList)));
    check('reports success', semList.body?.success === true);
    check('returns both of user A\'s semesters', dataOf(semList)?.length === 2, String(dataOf(semList)?.length));
    check('returns none of user B\'s',
        dataOf(semList).every((s) => String(s.userId) === USER_A),
        JSON.stringify(dataOf(semList).map((s) => s.userId)));

    const semListB = await run(getSemesters, { userId: USER_B });
    check('user B sees only their own', dataOf(semListB)?.length === 1
        && String(dataOf(semListB)[0].userId) === USER_B);

    // -----------------------------------------------------------------------
    console.log('\n3. GET /semesters/:id enforces ownership without leaking existence');

    const ownSem = await run(getSemester, { params: { id: 'sem-a' }, userId: USER_A });
    check('the owner gets their semester', statusOf(ownSem) === 200 && dataOf(ownSem)?._id === 'sem-a');

    const othersSem = await run(getSemester, { params: { id: 'sem-b' }, userId: USER_A });
    check('another user\'s semester is refused 403', statusOf(othersSem) === 403, String(statusOf(othersSem)));
    check('and no data is returned with the refusal', dataOf(othersSem) === undefined);

    const missingSem = await run(getSemester, { params: { id: ABSENT }, userId: USER_A });
    check('a semester that does not exist is refused 403', statusOf(missingSem) === 403, String(statusOf(missingSem)));
    check('missing and forbidden are indistinguishable',
        statusOf(missingSem) === statusOf(othersSem)
        && missingSem.error?.message === othersSem.error?.message,
        `${missingSem.error?.message} vs ${othersSem.error?.message}`);

    // -----------------------------------------------------------------------
    console.log('\n4. GET /subjects returns only the requester\'s subjects');

    const subList = await run(getSubjects, { userId: USER_A });
    check('responds 200', statusOf(subList) === 200, String(statusOf(subList)));
    check('returns both of user A\'s subjects across semesters',
        dataOf(subList)?.length === 2, String(dataOf(subList)?.length));
    check('user B\'s subject is absent',
        !dataOf(subList).some((s) => s._id === 'sub-b'),
        JSON.stringify(dataOf(subList).map((s) => s.name)));
    check('ownership was resolved through the semester',
        dataOf(subList).every((s) => ['sem-a', 'sem-a2'].includes(String(s.semesterId))));

    const subListB = await run(getSubjects, { userId: USER_B });
    check('user B sees only their own subject',
        dataOf(subListB)?.length === 1 && dataOf(subListB)[0]._id === 'sub-b');

    // A user with no semesters must get an empty list, not everything.
    const orphan = await run(getSubjects, { userId: ABSENT });
    check('a user with no semesters gets an empty list', dataOf(orphan)?.length === 0,
        String(dataOf(orphan)?.length));

    // -----------------------------------------------------------------------
    console.log('\n5. GET /subjects/:id enforces ownership without leaking existence');

    const ownSub = await run(getSubject, { params: { id: 'sub-a' }, userId: USER_A });
    check('the owner gets their subject', statusOf(ownSub) === 200 && dataOf(ownSub)?._id === 'sub-a');
    check('the real name is returned', dataOf(ownSub)?.name === 'Machine Learning');

    const othersSub = await run(getSubject, { params: { id: 'sub-b' }, userId: USER_A });
    check('another user\'s subject is refused 403', statusOf(othersSub) === 403, String(statusOf(othersSub)));
    check('and its data never reaches the response', dataOf(othersSub) === undefined);
    check('not even its name leaks through the error',
        !String(othersSub.error?.message || '').includes('Private Course'));

    const missingSub = await run(getSubject, { params: { id: ABSENT }, userId: USER_A });
    check('a subject that does not exist is refused 403', statusOf(missingSub) === 403, String(statusOf(missingSub)));
    check('missing and forbidden are indistinguishable',
        statusOf(missingSub) === statusOf(othersSub)
        && missingSub.error?.message === othersSub.error?.message);

    // An orphaned subject — its semester is gone — must fail closed.
    subjects.push({ _id: 'sub-orphan', semesterId: 'sem-deleted', name: 'Orphan' });
    const orphanSub = await run(getSubject, { params: { id: 'sub-orphan' }, userId: USER_A });
    check('a subject whose semester is missing is refused, not read as unowned',
        statusOf(orphanSub) === 403, String(statusOf(orphanSub)));

    // -----------------------------------------------------------------------
    console.log('\n6. A malformed identifier is a 400, never a 500');

    check('a valid ObjectId passes the subject param schema',
        parses(subjectIdParamSchema, { id: 'a'.repeat(24) }));
    check('the slug the one in-app link uses is rejected',
        !parses(subjectIdParamSchema, { id: 'machine-learning' }));
    check('a short hex string is rejected', !parses(subjectIdParamSchema, { id: 'abc' }));
    check('a missing id is rejected', !parses(subjectIdParamSchema, {}));

    check('a valid ObjectId passes the semester param schema',
        parses(semesterIdParamSchema, { id: 'b'.repeat(24) }));
    check('a malformed semester id is rejected',
        !parses(semesterIdParamSchema, { id: 'not-an-object-id' }));

    // -----------------------------------------------------------------------
    console.log('\n7. The removed stub routes are gone');

    const lectureSrc = routeSource('src/modules/lecture/lecture.routes.js');
    const videoSrc = routeSource('src/modules/video/video.routes.js');
    const chatSrc = routeSource('src/modules/chat/chat.routes.js');
    const apiSrc = routeSource('src/routes/api.routes.js');

    // Prove the stripper works, or every "is gone" check below is satisfiable by
    // the comment that records the removal.
    check('comments are stripped before scanning',
        !withoutComments("// router.post('/:id/chat', stub)").includes('router.post'));
    check('the matcher detects a route that is present',
        declares("router.get('/:id/status', h);", 'get', '/:id/status'));
    check('the matcher is not fooled by a similar path',
        !declares("router.get('/:id/status', h);", 'get', '/:id/status/poll'));

    check('GET /lectures/:id/status/poll is gone', !declares(lectureSrc, 'get', '/:id/status/poll'));
    check('POST /lectures/:id/chat is gone', !declares(lectureSrc, 'post', '/:id/chat'));
    check('POST /lectures/youtube is gone', !declares(lectureSrc, 'post', '/youtube'));
    check('POST /videos/:id/chat is gone', !declares(videoSrc, 'post', '/:id/chat'));
    check('no empty-object stub remains in either file',
        !/res\.json\(\{\}\)/.test(lectureSrc) && !/res\.json\(\{\}\)/.test(videoSrc));

    // The notification route file was deleted rather than left routeless: an
    // unmounted, unimported router that declares nothing is residue, and
    // `test_auth.js` reasonably requires every *.routes.js file to apply protect.
    check('the notification route file is gone',
        !fs.existsSync(path.join(projectRoot, 'src/modules/notification/notification.routes.js')));
    check('/notifications is no longer mounted', !/['"`]\/notifications['"`]/.test(apiSrc));
    check('the notification router is no longer imported', !/notification\.routes/.test(apiSrc));

    // -----------------------------------------------------------------------
    console.log('\n8. The real replacements are still there');

    check('GET /lectures/:id/status remains', declares(lectureSrc, 'get', '/:id/status'));
    check('GET /lectures/:id/summary remains', declares(lectureSrc, 'get', '/:id/summary'));
    check('GET /lectures/ remains', declares(lectureSrc, 'get', '/'));
    check('POST /videos/youtube remains', declares(videoSrc, 'post', '/youtube'));
    check('GET /videos/:id/status remains', declares(videoSrc, 'get', '/:id/status'));
    check('GET /chat/:lectureId/history remains', declares(chatSrc, 'get', '/:lectureId/history'));
    check('POST /chat/:lectureId/stream remains', declares(chatSrc, 'post', '/:lectureId/stream'));
    check('the other module mounts are untouched',
        ['/lectures', '/subjects', '/semesters', '/videos', '/chat', '/auth']
            .every((mount) => new RegExp(`['"\`]${mount}['"\`]`).test(apiSrc)));

    // -----------------------------------------------------------------------
    console.log('\n9. Anti-vacuity');

    // If the store returned nothing, every "only their own" assertion would pass
    // for the wrong reason. Prove the other user's records are reachable at all.
    check('user B\'s records exist in the store and are reachable',
        (await Semester.find({ userId: USER_B })).length === 1
        && (await Subject.find({ semesterId: { $in: ['sem-b'] } })).length === 1);
    console.log('\n10. GET /lectures list excludes heavy text fields');
    const lecList = await run(getAllLectures, { userId: USER_A });
    check('responds 200', statusOf(lecList) === 200, String(statusOf(lecList)));
    check("returns user A's lecture", dataOf(lecList)?.length === 1);
    const projectedLec = dataOf(lecList)?.[0] || {};
    check('excludes rawText', projectedLec.rawText === undefined);
    check('excludes cleanText', projectedLec.cleanText === undefined);
    check('excludes structuredSummary', projectedLec.structuredSummary === undefined);
    check('excludes documentMetadata', projectedLec.documentMetadata === undefined);
    check('includes title', projectedLec.title === 'Lecture 1');

    check('the refusals above were not empty-store artefacts',
        semesters.some((s) => String(s.userId) === USER_B)
        && subjects.some((s) => s._id === 'sub-b'));

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
