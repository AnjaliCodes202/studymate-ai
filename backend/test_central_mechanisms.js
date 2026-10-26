/**
 * Verification suite for the shared error, validation and logging mechanisms
 * (technical debt BE-3).
 *
 * WHAT IT VALIDATES
 *   That the modules which used to run their own error handling now hand known
 *   failures to `AppError` and the central middleware, that the one validation
 *   rule which moved is enforced by the shared validator, and that nothing in
 *   those modules writes to the console.
 *
 *   Before BE-3 a typed error, an async wrapper, a central error handler, schema
 *   validation middleware and a structured logger all existed and were used by
 *   auth, lecture, classroom, semester and subject — while quiz, flashcard and
 *   chat caught their own errors, built their own responses and logged with
 *   `console.*`. Video was already conformant; the register's claim that four
 *   modules bypassed the mechanisms was one out of date.
 *
 * HOW IT IS ASSERTED
 *   Behaviourally for the error path: the real controllers are invoked against
 *   stubbed models and the suite observes **how** each refusal is delivered —
 *   raised through `next` as an operational `AppError`, rather than written by
 *   the handler itself. A controller that still wrote its own body resolves with
 *   a body and no error, which fails.
 *
 *   Behaviourally for validation: the real `submitQuizSchema` is run against the
 *   payloads the inline check used to accept and reject.
 *
 *   By source scan for the logging invariant only, because "this module never
 *   calls console" is a property of the file rather than of one execution path.
 *   Comments are stripped first, for the reason TEST-5 records — several of the
 *   files scanned carry comments that mention `console`.
 *
 * WHAT IT DELIBERATELY DOES NOT COVER
 *   The response envelope, which is `API-2`'s and is asserted by
 *   `test_response_envelope.js`. This suite is about which mechanism produces
 *   the response, not what shape it has.
 *
 *   `streamChat` is asserted to keep its own catch. That is not a gap: once an
 *   SSE stream has started the response is committed, and routing it through the
 *   central handler would call `res.status().json()` on a sent response.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   modules/quiz/quiz.controller.js      -> generateQuiz, submitQuiz
 *   modules/quiz/quiz.validator.js       -> submitQuizSchema
 *   modules/flashcard/flashcard.controller.js -> generateFlashcards
 *   modules/chat/chat.controller.js      -> getHistory, streamChat
 *   modules/chat/chat.service.js         -> structured logging on the stream path
 *
 * WHEN TO RUN IT
 *   After changing error handling, validation or logging in any of those modules.
 *
 *   Run from the backend directory:  node test_central_mechanisms.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { Lecture } from './src/modules/lecture/lecture.model.js';
import { User } from './src/modules/user/user.model.js';
User.recordActivity = async () => {};
import { Quiz } from './src/modules/quiz/quiz.model.js';
import { FlashcardDeck } from './src/modules/flashcard/flashcard.model.js';
import { Video } from './src/modules/video/video.model.js';

import AppError from './src/utils/AppError.js';
import { submitQuizSchema } from './src/modules/quiz/quiz.validator.js';
import { generateQuiz, submitQuiz } from './src/modules/quiz/quiz.controller.js';
import { generateFlashcards } from './src/modules/flashcard/flashcard.controller.js';
import { getHistory } from './src/modules/chat/chat.controller.js';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const OWNER = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const STRANGER = 'bbbbbbbbbbbbbbbbbbbbbbbb';

const query = (doc) => ({
    select: () => Promise.resolve(doc),
    then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject)
});

const withoutComments = (source) => source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const read = (relativePath) =>
    withoutComments(fs.readFileSync(path.join(projectRoot, relativePath), 'utf8'));

/**
 * Invokes a handler and records which delivery path it used.
 *
 * `wrote` means the handler called res.json itself — the pattern BE-3 removed.
 * `raised` means it went through next(), which is the central mechanism.
 */
const invoke = (handler, { params = {}, body = {}, userId = OWNER } = {}) =>
    new Promise((resolve, reject) => {
        const res = {
            statusCode: null,
            status(code) { this.statusCode = code; return this; },
            json(payload) {
                resolve({ via: 'wrote', statusCode: this.statusCode, body: payload, error: null });
                return this;
            }
        };
        const next = (error) => resolve({ via: 'raised', statusCode: null, body: null, error });
        const req = {
            params, body,
            user: { _id: userId },
            log: { info: () => {}, warn: () => {}, error: () => {} }
        };
        Promise.resolve(handler(req, res, next)).catch(reject);
    });

const parses = (schema, body) => {
    try {
        schema.parse({ body, query: {}, params: {} });
        return true;
    } catch {
        return false;
    }
};

const installStubs = ({ lecture, quiz } = {}) => {
    Lecture.findById = () => query(lecture === undefined ? null : lecture);
    Quiz.findOne = async () => null;
    Quiz.findById = async () => (quiz === undefined ? null : quiz);
    FlashcardDeck.findOne = async () => null;
    Video.findById = () => query(null);
};

const main = async () => {
    console.log('\nBE-3 - shared error, validation and logging mechanisms\n');

    // -----------------------------------------------------------------------
    console.log('1. Known failures are raised, not written by the handler');

    installStubs({ lecture: null });
    const quizMissing = await invoke(generateQuiz, { params: { lectureId: 'lec-1' } });
    check('quiz: a missing lecture is raised through next', quizMissing.via === 'raised', quizMissing.via);
    check('quiz: it is an AppError', quizMissing.error instanceof AppError);
    check('quiz: the status is unchanged at 404', quizMissing.error?.statusCode === 404,
        String(quizMissing.error?.statusCode));
    check('quiz: the message is unchanged',
        quizMissing.error?.message === 'Lecture not found',
        quizMissing.error?.message);
    check('quiz: it is marked operational', quizMissing.error?.isOperational === true);

    installStubs({ lecture: { _id: 'lec-1', uploadedBy: STRANGER, structuredSummary: {} } });
    const quizForbidden = await invoke(generateQuiz, { params: { lectureId: 'lec-1' } });
    check('quiz: an unowned lecture is raised through next', quizForbidden.via === 'raised');
    check('quiz: the status is unchanged at 403', quizForbidden.error?.statusCode === 403,
        String(quizForbidden.error?.statusCode));
    check('quiz: the message is unchanged',
        quizForbidden.error?.message === 'Not authorized to access this lecture');

    installStubs({ lecture: { _id: 'lec-1', uploadedBy: OWNER } });
    const quizNoSummary = await invoke(generateQuiz, { params: { lectureId: 'lec-1' } });
    check('quiz: a lecture with no summary is raised through next', quizNoSummary.via === 'raised');
    check('quiz: it keeps the 404 that hides processing state',
        quizNoSummary.error?.statusCode === 404);

    installStubs({ quiz: null });
    const quizNotFound = await invoke(submitQuiz, { params: { quizId: 'q-1' }, body: { answers: [] } });
    check('quiz: a missing quiz is raised through next', quizNotFound.via === 'raised');
    check('quiz: the status is unchanged at 404', quizNotFound.error?.statusCode === 404);
    check('quiz: the message is unchanged', quizNotFound.error?.message === 'Quiz not found');

    installStubs({ lecture: null });
    const deckMissing = await invoke(generateFlashcards, { params: { lectureId: 'lec-1' } });
    check('flashcard: a missing lecture is raised through next', deckMissing.via === 'raised', deckMissing.via);
    check('flashcard: the status is unchanged at 404', deckMissing.error?.statusCode === 404);
    check('flashcard: the message is unchanged',
        deckMissing.error?.message === 'Lecture not found');

    installStubs({ lecture: { _id: 'lec-1', uploadedBy: STRANGER, structuredSummary: {} } });
    const deckForbidden = await invoke(generateFlashcards, { params: { lectureId: 'lec-1' } });
    check('flashcard: an unowned lecture is raised through next', deckForbidden.via === 'raised');
    check('flashcard: the status is unchanged at 403', deckForbidden.error?.statusCode === 403);

    installStubs({ lecture: { _id: 'lec-1', uploadedBy: STRANGER } });
    const chatForbidden = await invoke(getHistory, { params: { lectureId: 'lec-1' } });
    check('chat: an unowned conversation is raised through next', chatForbidden.via === 'raised',
        chatForbidden.via);
    check('chat: the status is unchanged at 403', chatForbidden.error?.statusCode === 403);
    check('chat: the message is unchanged',
        chatForbidden.error?.message === 'Not authorized to access this conversation');

    // -----------------------------------------------------------------------
    console.log('\n2. The success paths still reach the handler');

    installStubs({
        lecture: { _id: 'lec-1', uploadedBy: OWNER, structuredSummary: {} },
        quiz: {
            _id: 'q-1', lectureId: 'lec-1',
            questions: [{ _id: 'q1', correctOptionIndex: 1, explanation: 'because' }]
        }
    });
    // resolveMaterialOwner reads the lecture the quiz came from.
    Lecture.findById = () => query({ _id: 'lec-1', uploadedBy: OWNER });

    const submitted = await invoke(submitQuiz, { params: { quizId: 'q-1' }, body: { answers: [1] } });
    check('quiz: a valid submission is written by the handler, not raised',
        submitted.via === 'wrote', submitted.via);
    check('quiz: it still answers 200', submitted.statusCode === 200, String(submitted.statusCode));
    check('quiz: the payload is unchanged', submitted.body?.data?.score === 1
        && submitted.body?.data?.total === 1, JSON.stringify(submitted.body?.data));

    // -----------------------------------------------------------------------
    console.log('\n3. The moved validation is enforced by the shared validator');

    check('an array of answers is accepted', parses(submitQuizSchema, { answers: [0, 1] }));
    check('an empty array is still accepted', parses(submitQuizSchema, { answers: [] }));
    check('a missing answers field is rejected', !parses(submitQuizSchema, {}));
    check('a non-array answers field is rejected', !parses(submitQuizSchema, { answers: 'nope' }));
    check('a null answers field is rejected', !parses(submitQuizSchema, { answers: null }));
    check('the rule is not duplicated in the controller',
        !/Array\.isArray\(answers\)/.test(read('src/modules/quiz/quiz.controller.js')));
    check('the route applies the validator',
        /validate\(submitQuizSchema\)/.test(read('src/modules/quiz/quiz.routes.js')));

    // -----------------------------------------------------------------------
    console.log('\n4. The modules use the shared error mechanism, not their own');

    const sources = {
        quiz: read('src/modules/quiz/quiz.controller.js'),
        flashcard: read('src/modules/flashcard/flashcard.controller.js'),
        chat: read('src/modules/chat/chat.controller.js')
    };

    for (const [name, source] of Object.entries(sources)) {
        check(`${name}: imports AppError`, /import AppError from/.test(source));
        check(`${name}: no longer writes its own error responses`,
            !/res\.status\([45][0-9][0-9]\)\.json\(/.test(source),
            (source.match(/res\.status\([45][0-9][0-9]\)\.json\(/) || [])[0]);
    }
    check('quiz: uses catchAsync', /catchAsync\(/.test(sources.quiz));
    check('flashcard: uses catchAsync', /catchAsync\(/.test(sources.flashcard));
    check('chat: getHistory uses catchAsync', /export const getHistory = catchAsync/.test(sources.chat));

    // -----------------------------------------------------------------------
    console.log('\n5. Logging goes through the structured logger');

    const logSources = {
        'quiz.controller': sources.quiz,
        'flashcard.controller': sources.flashcard,
        'chat.controller': sources.chat,
        'chat.service': read('src/modules/chat/chat.service.js')
    };

    check('the comment stripper works, so these checks mean something',
        !withoutComments('// console.error is gone').includes('console.error'));

    for (const [name, source] of Object.entries(logSources)) {
        check(`${name}: no console output`, !/console\.\w+\(/.test(source),
            (source.match(/console\.\w+\(/) || [])[0]);
    }
    // BE-1 moved the AI calls into the services, and a service has no request —
    // so their logging moved from `req.log` to the module logger, which is the
    // rule BE-3 established for `chat.service.js`. The property is unchanged:
    // these failures are logged through the structured logger, not the console.
    const quizServiceSource = read('src/modules/quiz/quiz.service.js');
    const deckServiceSource = read('src/modules/flashcard/flashcard.service.js');

    check('quiz: logs the AI failure through the structured logger',
        /logger\.error\(/.test(quizServiceSource) && /import logger from/.test(quizServiceSource));
    check('flashcard: keeps its enrichment warning',
        /logger\.warn\(/.test(deckServiceSource) && /import logger from/.test(deckServiceSource));
    check('neither service writes to the console',
        !/console\.\w+\(/.test(quizServiceSource) && !/console\.\w+\(/.test(deckServiceSource));
    check('chat.service: uses the module logger, having no request',
        /logger\.error\(/.test(logSources['chat.service'])
        && /import logger from/.test(logSources['chat.service']));

    // -----------------------------------------------------------------------
    console.log('\n6. Graceful degradation and the SSE boundary are preserved');

    // The AI enrichment failure must not fail the request: deterministic cards
    // are still returned. Core Principle 4.
    //
    // Asserted on the catch block itself rather than on the comment beside it —
    // comments are stripped before scanning, so a comment-based check here would
    // have been looking for text this suite had already removed.
    // BE-1 moved enrichment into the service, so the degradation lives there now
    // — and it is asserted behaviourally rather than by reading the catch block,
    // because the real function can be called directly once it is not welded to
    // a request. `enrichWithAi` must return the cards it was given when the AI
    // service cannot be reached, which is what it does here: nothing is
    // listening on the configured port.
    const { enrichWithAi, buildDeterministicCards, dedupeCards } =
        await import('./src/modules/flashcard/flashcard.service.js');

    const seed = [{ front: 'Entropy', back: 'Disorder', category: 'Terminology' }];
    const afterFailedEnrichment = await enrichWithAi({ terminologies: [] }, seed);
    check('flashcard: a failed enrichment returns the deterministic cards',
        Array.isArray(afterFailedEnrichment) && afterFailedEnrichment.length === 1
        && afterFailedEnrichment[0].front === 'Entropy',
        JSON.stringify(afterFailedEnrichment));
    check('flashcard: it does not throw when the AI service is unreachable', true);

    check('flashcard: deterministic cards are still persisted after it',
        /new FlashcardDeck\(/.test(deckServiceSource));

    // The two pure stages are now reachable without a request at all, which is
    // the point of BE-1.
    const built = buildDeterministicCards({
        terminologies: [{ term: 'Gradient', definition: 'A slope' }],
        keyConcepts: [{ title: 'Backprop', description: 'Chain rule' }]
    });
    check('flashcard: deterministic cards are built from the summary',
        built.length === 2 && built[0].category === 'Terminology', JSON.stringify(built));
    check('flashcard: duplicate faces are dropped',
        dedupeCards([{ front: 'A', back: '1' }, { front: ' a ', back: '2' }]).length === 1);

    // streamChat cannot be wrapped: once the stream is committed the central
    // handler would call res.status().json() on a sent response.
    check('chat: streamChat is not wrapped in catchAsync',
        !/export const streamChat = catchAsync/.test(sources.chat));
    check('chat: streamChat still branches on headersSent',
        /res\.headersSent/.test(sources.chat));
    check('chat: a committed stream is ended rather than rendered',
        /return res\.end\(\)/.test(sources.chat));
    check('chat: an uncommitted failure goes to the central handler',
        /return next\(error\)/.test(sources.chat));

    const chatService = logSources['chat.service'];
    check('the SSE proxy is untouched', /res\.write\(chunk\)/.test(chatService));
    check('the SSE event protocol is untouched', /type: 'error'/.test(chatService));
    check('the SSE headers are untouched', /text\/event-stream/.test(chatService));

    // -----------------------------------------------------------------------
    console.log('\n7. Anti-vacuity');

    // Every "raised" assertion above would pass against a handler that did
    // nothing at all if `invoke` never resolved with a body. Prove it can.
    check('the harness can observe a written response', submitted.via === 'wrote');
    check('the harness can observe a raised error', quizMissing.via === 'raised');
    check('the two are distinguishable', submitted.via !== quizMissing.via);
    check('the scan reads real files',
        sources.quiz.length > 500 && sources.flashcard.length > 500 && sources.chat.length > 500);

    // Video was already conformant before BE-3; asserting it guards the claim.
    const video = read('src/modules/video/video.controller.js');
    check('video was already using the shared mechanisms', /catchAsync\(/.test(video)
        && /import AppError from/.test(video) && !/console\.\w+\(/.test(video));

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
