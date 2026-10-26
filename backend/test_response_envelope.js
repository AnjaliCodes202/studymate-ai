/**
 * Verification suite for the gateway's response envelope (technical debt API-2).
 *
 * WHAT IT VALIDATES
 *   That every JSON response the gateway emits discriminates with `success`, and
 *   that every error body carries its text under `message`.
 *
 *   Before API-2 two success envelopes coexisted: auth and classroom answered
 *   `{ status: 'success', data }` while ten other modules answered
 *   `{ success: true, ... }`. Errors were worse — three shapes, not the two the
 *   register recorded: the global handler emitted `{ status, message }`, quiz
 *   and flashcard emitted `{ success: false, message }`, and chat emitted
 *   `{ success: false, error }`. The last of those was invisible to the client:
 *   all thirteen frontend error paths read `response.data.message`, so a chat
 *   refusal always fell back to generic text.
 *
 * WHAT API-2 DID NOT DO, DELIBERATELY
 *   It did **not** move top-level domain fields under `data`. Several endpoints
 *   answer `{ success: true, assignmentId, fileUrl, status }` with the payload
 *   beside the discriminator rather than nested, and `UploadAssignmentModal`
 *   polls `res.status === 'parsed'` against exactly that shape. Relocating them
 *   is a breaking payload change, which the entry did not ask for. This suite
 *   therefore asserts the *discriminator*, never that a body has a `data` key.
 *
 *   It also did not touch the SSE protocol. The gateway proxies the AI service's
 *   stream byte for byte and its events are `{ type: 'token' | 'sources' |
 *   'done' | 'error' }`, parsed by `frontend/src/services/chat.service.js`.
 *   Imposing a JSON envelope there would mean changing `ai-service/`.
 *
 * HOW IT IS ASSERTED
 *   Behaviourally. Real controllers and the real error handler are invoked with
 *   stubbed models, and the response body each one produces is captured and
 *   inspected. Nothing here greps source: a body that is never produced fails
 *   the corpus checks in section 1 rather than passing silently.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   middlewares/error.middleware.js         -> globalErrorHandler
 *   modules/auth/auth.controller.js         -> getMe (formerly status envelope)
 *   modules/classroom/classroom.controller.js -> getStatus (formerly status envelope)
 *   modules/chat/chat.controller.js         -> getHistory, streamChat (JSON errors)
 *   modules/subject/subject.controller.js   -> getSubjects (already conformant)
 *   modules/semester/semester.controller.js -> getSemesters (already conformant)
 *
 * WHEN TO RUN IT
 *   After changing any controller's response body or the error handler.
 *
 *   Run from the backend directory:  node test_response_envelope.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import { Semester } from './src/modules/semester/semester.model.js';
import { Subject } from './src/modules/subject/subject.model.js';
import { Lecture } from './src/modules/lecture/lecture.model.js';
import { ClassroomConnection } from './src/modules/classroom/classroomConnection.model.js';

import AppError from './src/utils/AppError.js';
import { globalErrorHandler } from './src/middlewares/error.middleware.js';
import { getMe } from './src/modules/auth/auth.controller.js';
import { getStatus } from './src/modules/classroom/classroom.controller.js';
import { getHistory } from './src/modules/chat/chat.controller.js';
import { getSubjects } from './src/modules/subject/subject.controller.js';
import { getSemesters } from './src/modules/semester/semester.controller.js';

const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const USER = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const OTHER = 'bbbbbbbbbbbbbbbbbbbbbbbb';

const list = (docs) => {
    const result = {
        sort: () => result,
        lean: () => result,
        select: () => result,
        then: (resolve, reject) => Promise.resolve(docs).then(resolve, reject)
    };
    return result;
};
const query = (doc) => {
    const result = {
        select: () => result,
        lean: () => result,
        then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject)
    };
    return result;
};

Semester.find = () => list([{ _id: 'sem-1', userId: USER, number: 6, isActive: true }]);
Subject.find = () => list([{ _id: 'sub-1', semesterId: 'sem-1', name: 'Physics' }]);
// Chat's ownership check resolves the lecture; this one belongs to someone else,
// which is how the refusal path below is reached.
Lecture.findById = () => query({ _id: 'lec-1', uploadedBy: OTHER });
ClassroomConnection.findOne = () => query(null);

import { Assignment } from './src/modules/assignment/assignment.model.js';
import { Quiz } from './src/modules/quiz/quiz.model.js';
import { FlashcardDeck } from './src/modules/flashcard/flashcard.model.js';
import { Video } from './src/modules/video/video.model.js';

Assignment.find = () => list([]);
Quiz.countDocuments = async () => 0;
FlashcardDeck.countDocuments = async () => 0;
Video.countDocuments = async () => 0;

/** Invokes a handler and returns whatever body it wrote, or the error it raised. */
const capture = (handler, { params = {}, body = {}, userId = USER } = {}) =>
    new Promise((resolve, reject) => {
        const res = {
            statusCode: null,
            status(code) { this.statusCode = code; return this; },
            json(payload) { resolve({ statusCode: this.statusCode, body: payload, error: null }); return this; }
        };
        const next = (error) => resolve({ statusCode: res.statusCode, body: null, error });
        Promise.resolve(handler({ params, body, user: { _id: userId }, cookies: {}, headers: {} }, res, next))
            .catch(reject);
    });

/** Runs an error through the real global handler and returns the body it emits. */
const captureError = (error, nodeEnv) => new Promise((resolve) => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = nodeEnv;
    const res = {
        statusCode: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) {
            process.env.NODE_ENV = previous;
            resolve({ statusCode: this.statusCode, body: payload });
            return this;
        }
    };
    globalErrorHandler(error, {}, res, () => {});
});

const isSuccessEnvelope = (body) => body && body.success === true && body.status === undefined;
const isErrorEnvelope = (body) =>
    body && body.success === false && typeof body.message === 'string' && body.message.length > 0;

const main = async () => {
    console.log('\nAPI-2 - one response envelope\n');

    // -----------------------------------------------------------------------
    console.log('1. Both sides of the migration are actually exercised');

    const formerStatus = [
        ['auth.getMe', await capture(getMe)],
        ['classroom.getStatus', await capture(getStatus)]
    ];
    const alreadySuccess = [
        ['subject.getSubjects', await capture(getSubjects)],
        ['semester.getSemesters', await capture(getSemesters)]
    ];
    // BE-3 moved chat's refusals onto the central error middleware: the
    // controller now raises an AppError instead of writing the body itself. The
    // envelope this suite exists to check is therefore produced one layer later,
    // so the raised error is rendered through the real handler before inspection.
    const chatRaised = await capture(getHistory, { params: { lectureId: 'lec-1' } });
    const chatRefusal = chatRaised.error
        ? await captureError(chatRaised.error, 'production')
        : chatRaised;
    const prodError = await captureError(new AppError('Not authorized to access this subject', 403), 'production');
    const devError = await captureError(new AppError('Nope', 400), 'development');
    const unknownError = await captureError(new Error('boom'), 'production');

    // If a stub returned nothing these are empty, and every assertion below
    // would pass against no data at all. Fail loudly instead.
    for (const [name, result] of [...formerStatus, ...alreadySuccess]) {
        check(`${name} produced a body to inspect`, result.body !== null,
            result.error ? result.error.message : 'no body');
    }
    check('the chat controller raised rather than writing a body',
        chatRaised.error?.statusCode === 403, String(chatRaised.statusCode));
    check('the chat refusal produced a body once rendered', chatRefusal.body !== null);
    check('the production error produced a body', prodError.body !== null);
    check('the development error produced a body', devError.body !== null);
    check('the non-operational error produced a body', unknownError.body !== null);

    // -----------------------------------------------------------------------
    console.log('\n2. The formerly status-based modules now report success');

    for (const [name, result] of formerStatus) {
        check(`${name} sets success true`, result.body?.success === true, JSON.stringify(result.body)?.slice(0, 80));
        check(`${name} no longer carries a status discriminator`,
            result.body?.status === undefined, String(result.body?.status));
        check(`${name} kept its data payload`, result.body?.data !== undefined);
    }

    // -----------------------------------------------------------------------
    console.log('\n3. The modules that already used success are unchanged');

    for (const [name, result] of alreadySuccess) {
        check(`${name} still reports success`, isSuccessEnvelope(result.body));
        check(`${name} kept its data payload`, Array.isArray(result.body?.data));
    }

    // -----------------------------------------------------------------------
    console.log('\n4. Chat JSON errors use message, not error');

    check('a chat refusal reports failure', chatRefusal.body?.success === false,
        JSON.stringify(chatRefusal.body));
    check('it carries its text under message', typeof chatRefusal.body?.message === 'string'
        && chatRefusal.body.message.length > 0, JSON.stringify(chatRefusal.body));
    check('the error key is gone', chatRefusal.body?.error === undefined,
        String(chatRefusal.body?.error));
    check('it is still a 403', chatRefusal.statusCode === 403, String(chatRefusal.statusCode));

    // -----------------------------------------------------------------------
    console.log('\n5. The global error handler uses the same envelope');

    check('a production error reports failure', isErrorEnvelope(prodError.body),
        JSON.stringify(prodError.body));
    check('it no longer carries fail/error as a status', prodError.body?.status === undefined,
        String(prodError.body?.status));
    check('it preserves the message', prodError.body?.message === 'Not authorized to access this subject');
    check('it preserves the status code', prodError.statusCode === 403, String(prodError.statusCode));

    check('a non-operational error also reports failure', isErrorEnvelope(unknownError.body),
        JSON.stringify(unknownError.body));
    check('it does not leak the internal message', unknownError.body?.message === 'Something went very wrong!');

    check('a development error reports failure', isErrorEnvelope(devError.body));
    check('development still includes the stack', typeof devError.body?.stack === 'string');
    check('development still includes the error object', devError.body?.error !== undefined);

    // -----------------------------------------------------------------------
    console.log('\n6. No response uses status as its discriminator');

    const everyBody = [
        ...formerStatus.map(([, r]) => r.body),
        ...alreadySuccess.map(([, r]) => r.body),
        chatRefusal.body, prodError.body, devError.body, unknownError.body
    ].filter(Boolean);

    check('every captured body was collected', everyBody.length === 8, String(everyBody.length));
    check('none carries status: success or fail',
        everyBody.every((b) => b.status !== 'success' && b.status !== 'fail' && b.status !== 'error'),
        JSON.stringify(everyBody.map((b) => b.status)));
    check('every body has a boolean success', everyBody.every((b) => typeof b.success === 'boolean'));
    check('every failing body has a message',
        everyBody.filter((b) => b.success === false).every((b) => typeof b.message === 'string'));

    // -----------------------------------------------------------------------
    console.log('\n7. No module was missed');

    // The captures above prove the *shape* of the endpoints they reach, and only
    // those. Auth has four response sites and classroom eight; capturing one
    // each would leave a regression in `refresh` or `disconnect` invisible —
    // which is exactly what happened while this suite was being written, when a
    // mutation to `refresh` passed unnoticed.
    //
    // This is a completeness net over the behavioural checks, not a substitute
    // for them. Comments are stripped first, because this migration left several
    // explaining what the old shape was.
    const { readdirSync, readFileSync: readSync, statSync } = await import('node:fs');
    const pathMod = await import('node:path');

    const strip = (source) => source
        .replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

    const jsFilesUnder = (dir) => readdirSync(dir).flatMap((entry) => {
        const full = pathMod.join(dir, entry);
        return statSync(full).isDirectory() ? jsFilesUnder(full) : (entry.endsWith('.js') ? [full] : []);
    });

    const moduleFiles = jsFilesUnder('./src/modules');
    const middlewareFiles = jsFilesUnder('./src/middlewares');
    const allSources = [...moduleFiles, ...middlewareFiles]
        .map((file) => [file, strip(readSync(file, 'utf8'))]);

    check('the scan found a real corpus', allSources.length >= 20, String(allSources.length));
    check('the stripper removes comments',
        !strip("// status: 'success' used to live here").includes("status: 'success'"));

    const stillStatusEnvelope = allSources
        .filter(([, src]) => /status:\s*'success'/.test(src))
        .map(([file]) => file);
    check('no module still answers with status: success', stillStatusEnvelope.length === 0,
        stillStatusEnvelope.join(', '));

    const stillFailStatus = allSources
        .filter(([, src]) => /status:\s*'(fail|error)'/.test(src))
        .map(([file]) => file);
    check('no module still answers with status: fail or error', stillFailStatus.length === 0,
        stillFailStatus.join(', '));

    // Scoped to an `error` holding a *message string* — the chat shape. The
    // global handler's development branch also has an `error` key, but it holds
    // the serialized Error object for debugging and sits beside a real
    // `message`; that is deliberate and preserved.
    const jsonErrorKey = allSources
        .filter(([, src]) => /success:\s*false,\s*error:\s*['"`]/.test(src))
        .map(([file]) => file);
    check('no JSON error body carries its text under an error key', jsonErrorKey.length === 0,
        jsonErrorKey.join(', '));
    check('the development branch still exposes the error object for debugging',
        /error: err,/.test(strip(readSync('./src/middlewares/error.middleware.js', 'utf8'))));

    // -----------------------------------------------------------------------
    console.log('\n8. AppError no longer carries the retired status property');

    const sample = new AppError('test', 404);
    check('AppError sets statusCode', sample.statusCode === 404);
    check('AppError is marked operational', sample.isOperational === true);
    check('AppError no longer defines status', sample.status === undefined, String(sample.status));

    // -----------------------------------------------------------------------
    console.log('\n8. The SSE protocol was not touched');

    const { readFileSync } = await import('node:fs');
    const chatService = readFileSync('./src/modules/chat/chat.service.js', 'utf8');

    check('the stream is still proxied byte for byte', /res\.write\(chunk\)/.test(chatService));
    check('the SSE error event still uses the type protocol',
        /type: 'error'/.test(chatService) && /data: \$\{JSON\.stringify/.test(chatService));
    check('the SSE headers are unchanged', /text\/event-stream/.test(chatService));
    check('only the JSON fallback was converted',
        /res\.status\(502\)\.json\(\{ success: false, message:/.test(chatService));

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
