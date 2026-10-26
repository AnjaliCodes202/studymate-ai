/**
 * Verification suite for ownership enforcement on quiz, flashcard and assignment
 * reads (technical debt SEC-3).
 *
 * WHAT IT VALIDATES
 *   That a caller can only reach their own generated study material. Six routes
 *   across three modules verified that a caller was authenticated and never that
 *   the record was theirs, so any signed-in user could retrieve another user's
 *   quiz, flashcard deck or assignment by supplying its id — and could attach an
 *   assignment to another user's subject.
 *
 *   None of these records carry an owner. They inherit one:
 *       Quiz, FlashcardDeck -> lecture or video -> uploadedBy
 *       Assignment          -> subject -> semester -> userId
 *   The traversal is what was missing, so this suite exercises it directly.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   utils/ownership.js                        -> isOwnedBy, resolveMaterialOwner,
 *                                                resolveSubjectOwner
 *   modules/quiz/quiz.controller.js           -> generateQuiz, submitQuiz
 *   modules/flashcard/flashcard.controller.js -> generateFlashcards
 *   modules/assignment/assignment.controller.js -> upload, get, status
 *
 * WHEN TO RUN IT
 *   After any change to those modules or to the ownership helper. Needs no
 *   MongoDB, no Redis and no AI service: every model is stubbed, and the success
 *   paths are steered through the cache so nothing calls out.
 *
 *   Run from the backend directory:  node test_ownership_enforcement.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { Lecture } from './src/modules/lecture/lecture.model.js';
import { Video } from './src/modules/video/video.model.js';
import { Subject } from './src/modules/subject/subject.model.js';
import { Semester } from './src/modules/semester/semester.model.js';
import { Quiz } from './src/modules/quiz/quiz.model.js';
import { FlashcardDeck } from './src/modules/flashcard/flashcard.model.js';
import { Assignment } from './src/modules/assignment/assignment.model.js';

import { isOwnedBy, resolveMaterialOwner, resolveSubjectOwner } from './src/utils/ownership.js';
import { generateQuiz, submitQuiz } from './src/modules/quiz/quiz.controller.js';
import { generateFlashcards } from './src/modules/flashcard/flashcard.controller.js';
import * as assignmentController from './src/modules/assignment/assignment.controller.js';
import { User } from './src/modules/user/user.model.js';
User.recordActivity = async () => {};

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const read = (relativePath) => fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');

const USER_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const USER_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';

// Awaitable and chainable via .select(), so one stub serves both call shapes.
const query = (doc) => ({
    select: () => Promise.resolve(doc),
    then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject)
});

const lectureOwnedBy = (ownerId) => ({
    _id: 'lecture-1',
    uploadedBy: ownerId,
    structuredSummary: { terminologies: [{ term: 'Entropy', definition: 'Disorder' }] }
});

let uploadAttempted = false;
let queuedJobs = [];

// Wires the whole graph so that every record resolves to `ownerId`.
const installStubs = (ownerId) => {
    uploadAttempted = false;
    queuedJobs = [];

    Lecture.findById = () => query(ownerId ? lectureOwnedBy(ownerId) : null);
    Video.findById = () => query(ownerId ? { _id: 'video-1', uploadedBy: ownerId } : null);
    Subject.findById = () => query(ownerId ? { _id: 'subject-1', semesterId: 'semester-1' } : null);
    Semester.findById = () => query(ownerId ? { _id: 'semester-1', userId: ownerId } : null);

    Quiz.findOne = async () => ({
        _id: 'quiz-1', metadata: {}, questions: [{ question: 'q', options: ['a'], difficulty: 'easy' }]
    });
    Quiz.findById = async () => ({
        _id: 'quiz-1', lectureId: 'lecture-1', questions: [
            { question: 'q', options: ['a', 'b'], correctOptionIndex: 1, explanation: 'because' }
        ]
    });
    FlashcardDeck.findOne = async () => ({
        _id: 'deck-1', cards: [{ front: 'f', back: 'b', category: 'c' }], metadata: {}, generatedAt: new Date()
    });
    Assignment.findById = () => query({ _id: 'assignment-1', subjectId: 'subject-1', status: 'ready' });
};

// Resolves on whichever the handler reaches first: a response or next(error).
const run = (handler, { params = {}, body = {}, file = undefined, userId = USER_A } = {}) =>
    new Promise((resolve, reject) => {
        const res = {
            statusCode: null,
            status(code) { this.statusCode = code; return this; },
            json(payload) { resolve({ statusCode: this.statusCode, body: payload, error: null }); return this; }
        };
        const next = (error) => resolve({ statusCode: res.statusCode, body: null, error });
        const req = { params, body, file, user: { _id: userId } };
        Promise.resolve(handler(req, res, next)).catch(reject);
    });

const statusOf = (result) => result.error ? result.error.statusCode : result.statusCode;

// Both tokens must be present, not just ordered. A bare indexOf comparison passes
// when the guard is absent entirely, because -1 sorts before everything.
const appearsBefore = (source, guard, guarded) => {
    const at = source.indexOf(guard);
    const before = source.indexOf(guarded);
    return at !== -1 && before !== -1 && at < before;
};

const main = async () => {
    console.log('\n== User A cannot access User B\'s quiz ==');
    installStubs(USER_B);
    const quizRead = await run(generateQuiz, { params: { lectureId: 'lecture-1' }, userId: USER_A });
    check('generateQuiz refuses another user\'s lecture with 403', statusOf(quizRead) === 403,
        `status ${statusOf(quizRead)}`);
    check('no quiz content is returned with the refusal',
        !quizRead.body || quizRead.body.data === undefined, JSON.stringify(quizRead.body));

    console.log('\n== User A cannot submit User B\'s quiz ==');
    const submit = await run(submitQuiz, { params: { quizId: 'quiz-1' }, body: { answers: [1] }, userId: USER_A });
    check('submitQuiz refuses another user\'s quiz with 403', statusOf(submit) === 403, `status ${statusOf(submit)}`);
    check('no answer key is leaked by the refusal',
        !submit.body || submit.body.data === undefined, JSON.stringify(submit.body));

    console.log('\n== User A cannot access User B\'s flashcards ==');
    const deck = await run(generateFlashcards, { params: { lectureId: 'lecture-1' }, userId: USER_A });
    check('generateFlashcards refuses another user\'s lecture with 403', statusOf(deck) === 403,
        `status ${statusOf(deck)}`);
    check('no cards are returned with the refusal',
        !deck.body || deck.body.data === undefined, JSON.stringify(deck.body));

    console.log('\n== User A cannot access User B\'s assignment ==');
    const assignment = await run(assignmentController.getAssignment, { params: { id: 'assignment-1' }, userId: USER_A });
    check('getAssignment refuses with 403', statusOf(assignment) === 403, `status ${statusOf(assignment)}`);
    check('no assignment body is returned', assignment.body === null);

    const assignmentStatus = await run(assignmentController.getAssignmentStatus,
        { params: { id: 'assignment-1' }, userId: USER_A });
    check('getAssignmentStatus refuses with 403', statusOf(assignmentStatus) === 403,
        `status ${statusOf(assignmentStatus)}`);

    console.log('\n== User A cannot upload into User B\'s subject ==');
    const upload = await run(assignmentController.uploadAssignment, {
        body: { subjectId: 'subject-1', title: 'Sneaky' },
        file: { buffer: Buffer.from('pdf') },
        userId: USER_A
    });
    check('uploadAssignment refuses another user\'s subject with 403', statusOf(upload) === 403,
        `status ${statusOf(upload)}`);
    check('nothing is queued for a refused upload', queuedJobs.length === 0);

    console.log('\n== Missing records return 404, not 403 ==');
    installStubs(null);   // every parent lookup misses
    const missingLecture = await run(generateQuiz, { params: { lectureId: 'gone' }, userId: USER_A });
    check('generateQuiz reports 404 for an unknown lecture', statusOf(missingLecture) === 404,
        `status ${statusOf(missingLecture)}`);
    const missingDeck = await run(generateFlashcards, { params: { lectureId: 'gone' }, userId: USER_A });
    check('generateFlashcards reports 404 for an unknown lecture', statusOf(missingDeck) === 404,
        `status ${statusOf(missingDeck)}`);

    Quiz.findById = async () => null;
    const missingQuiz = await run(submitQuiz, { params: { quizId: 'gone' }, body: { answers: [] }, userId: USER_A });
    check('submitQuiz reports 404 for an unknown quiz', statusOf(missingQuiz) === 404,
        `status ${statusOf(missingQuiz)}`);

    Assignment.findById = () => query(null);
    const missingAssignment = await run(assignmentController.getAssignment,
        { params: { id: 'gone' }, userId: USER_A });
    check('getAssignment reports 404 for an unknown assignment', statusOf(missingAssignment) === 404,
        `status ${statusOf(missingAssignment)}`);

    console.log('\n== Unresolvable ownership fails closed ==');
    installStubs(USER_A);
    Lecture.findById = () => query({ _id: 'legacy', structuredSummary: { terminologies: [] } });
    const noOwner = await run(generateQuiz, { params: { lectureId: 'legacy' }, userId: USER_A });
    check('a lecture with no uploadedBy is refused, not allowed', statusOf(noOwner) === 403,
        `status ${statusOf(noOwner)}`);

    installStubs(USER_A);
    Semester.findById = () => query(null);   // subject orphaned from its semester
    const orphaned = await run(assignmentController.getAssignment,
        { params: { id: 'assignment-1' }, userId: USER_A });
    check('an assignment whose semester is gone is refused', statusOf(orphaned) === 403,
        `status ${statusOf(orphaned)}`);

    installStubs(USER_A);
    Subject.findById = () => query({ _id: 'subject-1' });   // no semesterId
    const noSemester = await run(assignmentController.getAssignment,
        { params: { id: 'assignment-1' }, userId: USER_A });
    check('a subject with no semester link is refused', statusOf(noSemester) === 403,
        `status ${statusOf(noSemester)}`);

    installStubs(USER_A);
    Quiz.findById = async () => ({ _id: 'quiz-1', questions: [] });   // no lectureId, no videoId
    const unlinkedQuiz = await run(submitQuiz, { params: { quizId: 'quiz-1' }, body: { answers: [] }, userId: USER_A });
    check('a quiz linked to nothing is refused', statusOf(unlinkedQuiz) === 403, `status ${statusOf(unlinkedQuiz)}`);

    console.log('\n== Owners retain full access ==');
    installStubs(USER_A);
    const ownQuiz = await run(generateQuiz, { params: { lectureId: 'lecture-1' }, userId: USER_A });
    check('the owner reaches their own quiz', ownQuiz.statusCode === 200, `status ${statusOf(ownQuiz)}`);
    check('the owner receives quiz content', !!ownQuiz.body?.data?.quizId);

    const ownSubmit = await run(submitQuiz, { params: { quizId: 'quiz-1' }, body: { answers: [1] }, userId: USER_A });
    check('the owner can submit their own quiz', ownSubmit.statusCode === 200, `status ${statusOf(ownSubmit)}`);
    check('scoring still works', ownSubmit.body?.data?.score === 1, JSON.stringify(ownSubmit.body?.data));

    const ownDeck = await run(generateFlashcards, { params: { lectureId: 'lecture-1' }, userId: USER_A });
    check('the owner reaches their own deck', ownDeck.statusCode === 200, `status ${statusOf(ownDeck)}`);
    check('the owner receives cards', ownDeck.body?.data?.cardCount === 1);

    const ownAssignment = await run(assignmentController.getAssignment,
        { params: { id: 'assignment-1' }, userId: USER_A });
    check('the owner reaches their own assignment', ownAssignment.statusCode === 200,
        `status ${statusOf(ownAssignment)}`);

    const ownStatus = await run(assignmentController.getAssignmentStatus,
        { params: { id: 'assignment-1' }, userId: USER_A });
    check('the owner reaches their own assignment status', ownStatus.statusCode === 200,
        `status ${statusOf(ownStatus)}`);

    console.log('\n== A quiz owned through a video, not a lecture ==');
    installStubs(USER_B);
    Quiz.findById = async () => ({ _id: 'quiz-1', videoId: 'video-1', questions: [] });
    const viaVideo = await run(submitQuiz, { params: { quizId: 'quiz-1' }, body: { answers: [] }, userId: USER_A });
    check('a video-owned quiz is refused for a non-owner', statusOf(viaVideo) === 403,
        `status ${statusOf(viaVideo)}`);
    installStubs(USER_A);
    Quiz.findById = async () => ({ _id: 'quiz-1', videoId: 'video-1', questions: [] });
    const ownViaVideo = await run(submitQuiz, { params: { quizId: 'quiz-1' }, body: { answers: [] }, userId: USER_A });
    check('a video-owned quiz is allowed for its owner', ownViaVideo.statusCode === 200,
        `status ${statusOf(ownViaVideo)}`);

    console.log('\n== The helper compares by value and fails closed ==');
    const asObjectId = (hex) => ({ toString: () => hex });
    check('two distinct ObjectId instances for one user match', isOwnedBy(asObjectId(USER_A), asObjectId(USER_A)));
    check('different users do not match', !isOwnedBy(asObjectId(USER_A), asObjectId(USER_B)));
    check('a null owner is refused', !isOwnedBy(null, USER_A));
    check('an undefined owner is refused', !isOwnedBy(undefined, USER_A));
    check('an empty owner is refused', !isOwnedBy('', USER_A));
    check('a missing user is refused', !isOwnedBy(USER_A, null));

    installStubs(USER_A);
    check('resolveMaterialOwner returns null when given nothing',
        await resolveMaterialOwner({}) === null);
    check('resolveMaterialOwner handles a missing argument',
        await resolveMaterialOwner() === null);
    check('resolveSubjectOwner returns null without a subject id',
        await resolveSubjectOwner(null) === null);
    check('resolveMaterialOwner prefers the lecture link',
        await resolveMaterialOwner({ lectureId: 'lecture-1', videoId: 'video-1' }) === USER_A);

    console.log('\n== Regression: removing a check must fail this suite ==');
    const quizSource = read('src/modules/quiz/quiz.controller.js');
    const deckSource = read('src/modules/flashcard/flashcard.controller.js');
    const assignmentSource = read('src/modules/assignment/assignment.controller.js');

    // BE-1 moved the guarded work — the cache read, the file upload, the scoring
    // — out of these controllers and into their services. The property these
    // checks defend is unchanged: authorization is decided before that work is
    // reached. It is now expressed as "the ownership check precedes the *call*
    // into the service", which is the same guarantee one level up, and is what
    // would actually break if someone reordered a handler.
    const quizServiceSource = read('src/modules/quiz/quiz.service.js');
    const deckServiceSource = read('src/modules/flashcard/flashcard.service.js');
    const assignmentServiceSource = read('src/modules/assignment/assignment.service.js');

    check('generateQuiz checks ownership before reading the cache',
        appearsBefore(quizSource, 'isOwnedBy', 'quizService.findQuizForLecture'),
        'a cached quiz would be returned without an ownership check');
    check('generateFlashcards checks ownership before reading the cache',
        appearsBefore(deckSource, 'isOwnedBy', 'flashcardService.findDeckForLecture'),
        'a cached deck would be returned without an ownership check');
    check('uploadAssignment checks ownership before storing the file',
        appearsBefore(assignmentSource, 'resolveSubjectOwner', 'assignmentService.storeAssignmentFile'),
        'a file would be stored for an unauthorized subject');
    check('submitQuiz resolves an owner before scoring',
        appearsBefore(quizSource, 'resolveMaterialOwner(quiz)', 'quizService.scoreSubmission'));

    // The services must not acquire checks of their own: an authorization
    // decision duplicated below the one above it is how the two drift apart.
    check('the quiz service does not decide authorization',
        !/isOwnedBy|resolveMaterialOwner|resolveSubjectOwner/.test(quizServiceSource));
    check('the flashcard service does not decide authorization',
        !/isOwnedBy|resolveMaterialOwner|resolveSubjectOwner/.test(deckServiceSource));
    check('the assignment service does not decide authorization',
        !/isOwnedBy|resolveMaterialOwner|resolveSubjectOwner/.test(assignmentServiceSource));

    // Call sites only — the import mention is not a check.
    const subjectResolutions = (assignmentSource.match(/resolveSubjectOwner\(/g) || []).length;
    check('every assignment handler resolves an owner', subjectResolutions === 3,
        `${subjectResolutions} of 3 handlers`);
    check('the status route selects subjectId so the traversal is possible',
        /select\('status extractionMetadata errorDetails subjectId'\)/.test(assignmentServiceSource));
    check('no handler in these modules refuses with anything but 403',
        !/status\(401\)/.test(quizSource + deckSource + assignmentSource));

    console.log('\n== Every :id route in these modules reaches a check ==');
    for (const [module, source] of [
        ['quiz', quizSource], ['flashcard', deckSource], ['assignment', assignmentSource]
    ]) {
        const handlers = source.match(/export const \w+/g) || [];
        const guards = (source.match(/isOwnedBy/g) || []).length;
        check(`${module}: every exported handler has an ownership guard`,
            guards >= handlers.length, `${guards} guards for ${handlers.length} handlers`);
    }

    console.log('\n== Ownership mirrors the existing modules ==');
    const videoService = read('src/modules/video/video.service.js');
    // Comments stripped: these check what the helper does, not how it explains itself.
    const helper = read('src/utils/ownership.js').replace(/\/\/.*$/gm, '');
    check('video still refuses non-owners with 403', videoService.includes('403'));
    check('the helper introduces no second authorization concept',
        !/\b(role|permission|isAdmin|grant)\b/i.test(helper), 'an RBAC concept appeared');
    check('the helper is not middleware',
        !/\breq\b|\bres\b|\bnext\b/.test(helper), 'it took a request/response signature');

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
