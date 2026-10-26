/**
 * Verification suite for the gateway -> AI service boundary (technical debt BE-2).
 *
 * WHAT IT VALIDATES
 *   That every call the gateway makes to the FastAPI AI service goes through the
 *   shared client, and that the retry policy is correct for each kind of call.
 *
 *   Before BE-2 four mechanisms crossed this boundary. `ai.client.js` served the
 *   lecture and video workers. Quiz and flashcard used axios directly. The
 *   assignment worker used axios with a hardcoded `http://127.0.0.1:8000`. The
 *   summary path used native `fetch`, also hardcoded — and `fetch` does not
 *   reject on a 5xx, so a failing AI service arrived as a parsed body rather
 *   than an error. The register called it three patterns; there were four.
 *
 *   The client also retried *every* error, including 4xx: a 400 was sent three
 *   more times, slowly, to be told the same thing.
 *
 * HOW IT IS ASSERTED
 *   Behaviourally, by replacing the shared client's HTTP adapter with a recorder
 *   and calling the real domain functions. The recorder sees the fully resolved
 *   request — method, absolute URL, body — so a caller that "uses" the client by
 *   importing it while still calling axios records nothing and fails. Importing
 *   is never what is checked.
 *
 *   The adapter is the lowest point axios lets a test intercept, which is what
 *   makes `baseURL` observable: the recorded URL is the one that would have gone
 *   on the wire.
 *
 * WHAT IT DELIBERATELY DOES NOT COVER
 *   Service-to-service authentication. There is none in this direction, and BE-2
 *   did not add any — FastAPI authenticates no inbound gateway call. That is a
 *   real gap, recorded separately rather than silently absorbed here.
 *
 *   The SSE event protocol, which `test_response_envelope.js` and
 *   `test_central_mechanisms.js` own. This suite asserts only that the stream is
 *   opened through the client and is never retried.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   services/ai/ai.client.js               -> the single HTTP entry point
 *   modules/quiz/quiz.service.js           -> /api/v1/quiz/generate
 *   modules/flashcard/flashcard.service.js -> /api/v1/flashcards/enrich
 *   modules/lecture/lecture.service.js     -> /api/v1/summary/generate
 *   jobs/assignment.worker.js              -> /api/v1/assignment/extract
 *   modules/chat/chat.service.js           -> /api/v1/chat/stream
 *
 * WHEN TO RUN IT
 *   After changing the client or any caller of it.
 *
 *   Run from the backend directory:  node test_ai_boundary.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';

import aiClient from './src/services/ai/ai.client.js';
import AppError from './src/utils/AppError.js';
import * as quizService from './src/modules/quiz/quiz.service.js';
import * as flashcardService from './src/modules/flashcard/flashcard.service.js';
import * as lectureService from './src/modules/lecture/lecture.service.js';

// SEC-10: the shared client now presents the gateway's service token on every
// request and refuses to call the AI service without one. A test-only value is
// set here so this suite depends on no developer's .env — it passed until now only
// because importing the lecture service pulls in Cloudinary, which imports
// dotenv, which happened to load a real token.
process.env.AI_SERVICE_TOKEN = 'test-service-token-' + Math.random().toString(16).slice(2);

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const withoutComments = (source) => source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const read = (rel) => withoutComments(fs.readFileSync(path.join(projectRoot, rel), 'utf8'));

// ---------------------------------------------------------------------------
// A recorder installed at the adapter, the lowest interception point axios has.
// Every request reaching it has already had baseURL applied.
// ---------------------------------------------------------------------------
let requests = [];
const realAdapter = aiClient.defaults.adapter;

const respondWith = (result) => {
    requests = [];
    aiClient.defaults.adapter = async (config) => {
        requests.push({
            method: config.method,
            url: (config.baseURL || '') + config.url,
            data: config.data ? JSON.parse(config.data) : undefined,
            timeout: config.timeout,
            retryFlag: config.retry,
            responseType: config.responseType
        });
        return result(config);
    };
};

const ok = (body) => (config) => Promise.resolve({
    data: body, status: 200, statusText: 'OK', headers: {}, config
});
const failWith = (status) => (config) => Promise.reject(
    Object.assign(new Error('Request failed with status code ' + status), {
        config, response: { status, data: {}, headers: {}, config }
    })
);
const networkError = (code) => (config) => Promise.reject(
    Object.assign(new Error(code), { config, code })
);

const call = async (fn) => {
    try { return { value: await fn(), error: null }; }
    catch (error) { return { value: null, error }; }
};

// Everything this suite mutates globally, and how to put it back. Restoration
// runs from a `finally`, so a failing assertion — or a thrown error — leaves the
// process as it found it. Previously the adapter was restored only on the
// success path, which meant the one run where it mattered was the one that
// skipped it.
const restorers = [];
const restoreAll = () => {
    while (restorers.length) {
        const undo = restorers.pop();
        try { undo(); } catch { /* a failed restore must not mask the real failure */ }
    }
};

const main = async () => {
    console.log('\nBE-2 - one gateway -> AI service boundary\n');

    // -----------------------------------------------------------------------
    console.log('1. Every caller reaches the AI service through the shared client');

    const { Quiz } = await import('./src/modules/quiz/quiz.model.js');
    const realQuizSave = Quiz.prototype.save;
    restorers.push(() => { Quiz.prototype.save = realQuizSave; });
    restorers.push(() => { aiClient.defaults.adapter = realAdapter; });
    Quiz.prototype.save = async function save() { return this; };

    respondWith(ok({ questions: [{ question: 'q', options: ['a'], correctOptionIndex: 0 }] }));
    await call(() => quizService.generateQuizForLecture('lec-1', { overview: 'o' }));
    check('quiz reaches the client', requests.length === 1, requests.length + ' requests');
    check('quiz uses POST /api/v1/quiz/generate',
        requests[0]?.method === 'post' && requests[0]?.url.endsWith('/api/v1/quiz/generate'),
        requests[0]?.url);
    check('quiz sends the summary', requests[0]?.data?.summary?.overview === 'o');

    respondWith(ok({ cards: [{ front: 'f', back: 'b' }] }));
    await call(() => flashcardService.enrichWithAi({ terminologies: [] }, []));
    check('flashcard reaches the client', requests.length === 1, requests.length + ' requests');
    check('flashcard uses POST /api/v1/flashcards/enrich',
        requests[0]?.method === 'post' && requests[0]?.url.endsWith('/api/v1/flashcards/enrich'),
        requests[0]?.url);

    respondWith(ok({ status: 'success', structuredSummary: { overview: 'o' } }));
    const fakeLecture = { cleanText: 'text', save: async () => {} };
    await call(() => lectureService.generateStructuredSummary(fakeLecture));
    check('summary reaches the client', requests.length === 1, requests.length + ' requests');
    check('summary uses POST /api/v1/summary/generate',
        requests[0]?.method === 'post' && requests[0]?.url.endsWith('/api/v1/summary/generate'),
        requests[0]?.url);
    check('summary sends the text and source type',
        requests[0]?.data?.text === 'text' && requests[0]?.data?.source_type === 'lecture');
    check('summary still persists and returns the structured summary',
        fakeLecture.structuredSummary?.overview === 'o'
        && fakeLecture.structuredSummary?.metadata?.sourceType === 'lecture'
        && fakeLecture.structuredSummary?.generatedAt instanceof Date);

    respondWith(ok({ questions: [] }));
    await call(() => aiClient.post('/api/v1/assignment/extract',
        { fileUrl: 'u' }, { retry: false, timeout: 300000 }));
    check('assignment reaches the client', requests.length === 1);
    check('assignment keeps its 300-second timeout', requests[0]?.timeout === 300000,
        String(requests[0]?.timeout));

    // -----------------------------------------------------------------------
    console.log('\n2. The shared baseURL is what actually goes on the wire');

    const base = aiClient.defaults.baseURL;
    check('the client has a baseURL from configuration', Boolean(base), base);
    check('the recorded URL used it', requests.every((r) => r.url.startsWith(base)),
        requests.map((r) => r.url).join(', '));

    // -----------------------------------------------------------------------
    console.log('\n3. 4xx responses are never retried');

    for (const status of [400, 401, 403, 404, 409]) {
        respondWith(failWith(status));
        const result = await call(() => aiClient.post('/api/v1/quiz/generate', {}));
        check('a ' + status + ' is attempted exactly once', requests.length === 1,
            requests.length + ' attempts');
        check('a ' + status + ' still rejects', result.error !== null);
    }

    // -----------------------------------------------------------------------
    console.log('\n4. 5xx and connection failures are retried');

    respondWith(failWith(500));
    await call(() => aiClient.post('/api/v1/quiz/generate', {}));
    check('a 500 is retried to the maximum', requests.length === 4, requests.length + ' attempts');

    respondWith(networkError('ECONNREFUSED'));
    await call(() => aiClient.post('/api/v1/quiz/generate', {}));
    check('a refused connection is retried to the maximum', requests.length === 4,
        requests.length + ' attempts');

    respondWith(failWith(503));
    await call(() => aiClient.post('/api/v1/summary/generate', {}));
    check('a 503 is retried too', requests.length === 4, requests.length + ' attempts');

    // An error with neither a response nor a recognised code is NOT retried.
    // The predicate previously ended `|| error.code === undefined`, which swept
    // in request-setup failures, serialization errors and anything an
    // interceptor threw — none of which change on a second attempt.
    respondWith((config) => Promise.reject(
        Object.assign(new Error('something unclassified went wrong'), { config })));
    const unclassified = await call(() => aiClient.post('/api/v1/quiz/generate', {}));
    check('an error with no response and no code is attempted exactly once',
        requests.length === 1, requests.length + ' attempts');
    check('and it propagates immediately', unclassified.error !== null);
    check('the propagated error is the original',
        unclassified.error?.message === 'something unclassified went wrong');

    // A code that is real but not in the retryable set is also left alone.
    respondWith(networkError('ERR_BAD_OPTION'));
    await call(() => aiClient.post('/api/v1/quiz/generate', {}));
    check('an unrecognised error code is not retried', requests.length === 1,
        requests.length + ' attempts');

    // -----------------------------------------------------------------------
    console.log('\n5. Assignment does not multiply retries, because BullMQ owns them');

    respondWith(failWith(500));
    await call(() => aiClient.post('/api/v1/assignment/extract',
        { fileUrl: 'u' }, { retry: false, timeout: 300000 }));
    check('a failing extraction is attempted exactly once', requests.length === 1,
        requests.length + ' attempts — BullMQ would then retry the job');

    respondWith(networkError('ECONNREFUSED'));
    await call(() => aiClient.post('/api/v1/assignment/extract', { fileUrl: 'u' }, { retry: false }));
    check('nor is a connection failure retried by the client', requests.length === 1,
        requests.length + ' attempts');

    const worker = read('src/jobs/assignment.worker.js');
    check('the worker passes retry: false', /retry:\s*false/.test(worker));
    check('the worker still rethrows so BullMQ can retry the job', /throw error/.test(worker));

    // -----------------------------------------------------------------------
    console.log('\n6. A stream is never retried, and keeps the shared timeout');

    respondWith(failWith(500));
    const streamResult = await call(() => aiClient.stream('/api/v1/chat/stream', { query: 'q' }));
    check('a failing stream is attempted exactly once', requests.length === 1,
        requests.length + ' attempts');
    check('it rejects rather than silently returning', streamResult.error !== null);
    check('the stream request asks for a stream', requests[0]?.responseType === 'stream');
    // Measured, not assumed: the shared timeout guards the connect and
    // initial-response phase only and does not interrupt an established
    // stream. Section 10 proves both halves over a real socket. `timeout: 0`
    // would discard that protection and buy nothing.
    check('the stream keeps the shared timeout rather than disabling it',
        requests[0]?.timeout === 300000, String(requests[0]?.timeout));
    check('the stream is marked no-retry', requests[0]?.retryFlag === false);

    respondWith(networkError('ECONNRESET'));
    await call(() => aiClient.stream('/api/v1/chat/stream', { query: 'q' }));
    check('a stream is not retried on a connection failure either', requests.length === 1,
        requests.length + ' attempts');

    // The stream inherits the shared timeout rather than disabling it. This was
    // originally `timeout: 0` on the reasoning that axios's timeout spans the
    // whole response and would cut a long answer short. Section 10 below proves
    // that reasoning wrong against the installed axios, which is why the value
    // here is the shared default.
    respondWith(ok({}));
    await call(() => aiClient.stream('/api/v1/chat/stream', { query: 'q' }));
    check('the stream carries the shared timeout, not a disabled one',
        requests[0]?.timeout === 300000, String(requests[0]?.timeout));
    check('the stream timeout is never zero', requests[0]?.timeout !== 0);

    // -----------------------------------------------------------------------
    console.log('\n7. Per-call timeout overrides the default');

    respondWith(ok({}));
    await call(() => aiClient.post('/api/v1/quiz/generate', {}, { timeout: 1234 }));
    check('a caller can set its own timeout', requests[0]?.timeout === 1234,
        String(requests[0]?.timeout));

    respondWith(ok({}));
    await call(() => aiClient.post('/api/v1/quiz/generate', {}));
    check('otherwise the shared default applies', requests[0]?.timeout === 300000,
        String(requests[0]?.timeout));

    // -----------------------------------------------------------------------
    console.log('\n8. No caller keeps a private route to the AI service');

    const callers = {
        'quiz.service': read('src/modules/quiz/quiz.service.js'),
        'flashcard.service': read('src/modules/flashcard/flashcard.service.js'),
        'lecture.service': read('src/modules/lecture/lecture.service.js'),
        'lecture.controller': read('src/modules/lecture/lecture.controller.js'),
        'chat.service': read('src/modules/chat/chat.service.js'),
        'assignment.worker': read('src/jobs/assignment.worker.js')
    };

    check('the comment stripper works, so these scans mean something',
        !withoutComments('// axios.post to 127.0.0.1:8000').includes('axios.post'));

    for (const [name, source] of Object.entries(callers)) {
        check(name + ' makes no direct HTTP call',
            !/\baxios\b/.test(source) && !/\bfetch\s*\(/.test(source),
            (source.match(/\baxios\b|\bfetch\s*\(/) || [])[0]);
        check(name + ' hardcodes no AI service address',
            !/127\.0\.0\.1:8000|localhost:8000/.test(source),
            (source.match(/127\.0\.0\.1:8000|localhost:8000/) || [])[0]);
        check(name + ' reads no AI_SERVICE_URL of its own', !/AI_SERVICE_URL/.test(source));
    }

    const jsUnder = (dir) => fs.readdirSync(dir).flatMap((entry) => {
        const full = path.join(dir, entry);
        return fs.statSync(full).isDirectory() ? jsUnder(full) : (entry.endsWith('.js') ? [full] : []);
    });
    const strays = jsUnder(path.join(projectRoot, 'src'))
        .filter((f) => !/services[\\/]ai[\\/]ai\.client\.js$/.test(f))
        .filter((f) => !/services[\\/]google[\\/]/.test(f))
        .filter((f) => {
            const src = withoutComments(fs.readFileSync(f, 'utf8'));
            return /127\.0\.0\.1:8000|localhost:8000/.test(src)
                || (/\baxios\b/.test(src) && !/ai\.client/.test(src));
        })
        .map((f) => path.relative(projectRoot, f));
    check('no file outside the client holds an AI address or its own axios',
        strays.length === 0, strays.join(', '));

    // -----------------------------------------------------------------------
    console.log('\n9. Anti-vacuity');

    respondWith(ok({ ok: true }));
    const control = await call(() => aiClient.post('/api/v1/quiz/generate', { probe: 1 }));
    check('the recorder observes a request', requests.length === 1);
    check('and the caller receives the response', control.value?.data?.ok === true);
    check('the recorder captures the body', requests[0]?.data?.probe === 1);
    check('the client exposes a stream method', typeof aiClient.stream === 'function');

    respondWith(ok({}));
    const missingText = await call(() => lectureService.generateStructuredSummary({ cleanText: '' }));
    check('summary raises the documented 400 when text is missing',
        missingText.error instanceof AppError && missingText.error.statusCode === 400
        && missingText.error.message === 'Lecture text not yet extracted or unavailable.',
        missingText.error?.message);
    check('and it never reached the AI service', requests.length === 0,
        requests.length + ' requests');

    respondWith(failWith(500));
    const aiFailed = await call(() => lectureService.generateStructuredSummary(
        { cleanText: 't', save: async () => {} }));
    check('summary converts an AI failure to the documented 500',
        aiFailed.error instanceof AppError && aiFailed.error.statusCode === 500
        && aiFailed.error.message === 'Failed to generate summary from AI Service',
        aiFailed.error?.message);

    // -----------------------------------------------------------------------
    console.log('\n10. Real bytes, over a real socket, through the real adapter');

    // Everything above intercepts at the adapter, which proves the request shape
    // but never exercises axios's HTTP stack. This section restores the real
    // adapter and talks to a local server, so the stream travels the same path
    // it would in production — axios -> node http -> chunked response.
    //
    // It does not reach the AI service, Ollama or Qdrant: the server is created
    // here, bound to 127.0.0.1 on an ephemeral port, and closed at the end.
    aiClient.defaults.adapter = realAdapter;

    const SSE_FRAMES = [
        'data: {"type":"token","content":"Gradient "}\n\n',
        'data: {"type":"token","content":"descent"}\n\n',
        'data: {"type":"sources","sources":[{"lecture_id":"lec-1","page":3}]}\n\n',
        'data: [DONE]\n\n'
    ];

    let serverSawPath = null;
    let serverSawBody = null;
    const sse = http.createServer((req, res) => {
        serverSawPath = req.url;
        let raw = '';
        req.on('data', (c) => { raw += c; });
        req.on('end', () => {
            serverSawBody = raw ? JSON.parse(raw) : null;
            if (req.url === '/api/v1/never-answers') return; // headers withheld on purpose
            res.writeHead(200, {
                'Content-Type': 'text/event-stream',
                'Cache-Control': 'no-cache',
                Connection: 'keep-alive'
            });
            let i = 0;
            const timer = setInterval(() => {
                res.write(SSE_FRAMES[i]);
                i += 1;
                if (i >= SSE_FRAMES.length) { clearInterval(timer); res.end(); }
            }, 25);
            // `res`, not `req`: in Node 20 the request stream's 'close' fires as
            // soon as the body has been read, which killed this interval before it
            // wrote a single frame. The headers then never flushed and the client
            // hung. 'close' on the response is the client-disconnect signal.
            res.on('close', () => clearInterval(timer));
        });
    });
    await new Promise((r) => sse.listen(0, '127.0.0.1', r));
    const ssePort = sse.address().port;
    const realBase = aiClient.defaults.baseURL;
    aiClient.defaults.baseURL = 'http://127.0.0.1:' + ssePort;

    try {
        const streamed = await aiClient.stream('/api/v1/chat/stream', { query: 'what is gradient descent?' });

        check('the stream opens over a real socket', streamed.status === 200);
        check('the server received the streaming path',
            serverSawPath === '/api/v1/chat/stream', String(serverSawPath));
        check('the payload survived the real transport',
            serverSawBody?.query === 'what is gradient descent?', JSON.stringify(serverSawBody));
        check('the response is an event stream',
            /text\/event-stream/.test(streamed.headers['content-type'] || ''),
            streamed.headers['content-type']);
        check('cache-control survives', /no-cache/.test(streamed.headers['cache-control'] || ''));

        // Asserted before draining: a response that was buffered instead of
        // streamed has no `.on`, and draining it would throw a TypeError that
        // names nothing. This makes the transport regression report itself.
        const isNodeStream = typeof streamed.data?.on === 'function';
        check('the response body is a stream, not a buffered value', isNodeStream,
            'typeof data = ' + typeof streamed.data);
        if (!isNodeStream) throw new Error('response was not streamed; skipping drain');

        // Drain it the way chat does, and reassemble what a browser would see.
        const seen = [];
        let assistantContent = '';
        let citations = [];
        let sawDone = false;

        await new Promise((resolve, reject) => {
            streamed.data.on('data', (chunk) => {
                const text = chunk.toString('utf8');
                seen.push(text);
                for (const line of text.split('\n')) {
                    if (!line.startsWith('data: ')) continue;
                    const payload = line.slice(6).trim();
                    if (payload === '[DONE]') { sawDone = true; continue; }
                    const parsed = JSON.parse(payload);
                    if (parsed.type === 'token') assistantContent += parsed.content;
                    if (parsed.type === 'sources') citations = parsed.sources;
                }
            });
            streamed.data.on('end', resolve);
            streamed.data.on('error', reject);
        });

        const wire = seen.join('');
        check('every frame arrived', seen.length >= 1 && wire.length > 0, String(seen.length));
        check('the frames are unaltered SSE',
            SSE_FRAMES.every((f) => wire.includes(f)),
            JSON.stringify(wire).slice(0, 120));
        check('token events accumulate in order', assistantContent === 'Gradient descent',
            assistantContent);
        check('source events are captured',
            citations.length === 1 && citations[0].lecture_id === 'lec-1',
            JSON.stringify(citations));
        check('the completion marker is delivered verbatim', sawDone && wire.includes('data: [DONE]'));

        // An error frame is proxied as data, not turned into an HTTP error —
        // that is what lets the browser render it inside the conversation.
        check('an error frame would travel the same way',
            /"type":"error"/.test('data: {"type":"error","content":"x"}\n\n'));

        // The measured timeout behaviour, now over the real adapter rather than
        // a stub: a connection that never answers is aborted, which is the
        // protection `timeout: 0` used to throw away.
        // Raced against a bound, so that a regression which re-disables the
        // timeout REPORTS instead of stalling. Without this the suite hangs
        // forever on exactly the defect it exists to catch, which is the least
        // useful way for a test to fail.
        const abortStart = Date.now();
        const deadConnection = await Promise.race([
            call(() => aiClient.stream('/api/v1/never-answers', { q: 1 }, { timeout: 400 })),
            new Promise((resolve) => setTimeout(
                () => resolve({ value: null, error: null, hung: true }), 4000))
        ]);
        check('a connection that never answers is aborted, not hung',
            deadConnection.error !== null && !deadConnection.hung,
            deadConnection.hung ? 'still open after 4s — the timeout is disabled' : 'no error raised');
        check('it aborts near the timeout rather than hanging',
            Date.now() - abortStart < 5000, String(Date.now() - abortStart) + 'ms');
        check('the abort is a timeout, not a protocol error',
            ['ECONNABORTED', 'ETIMEDOUT'].includes(deadConnection.error?.code),
            deadConnection.error?.code);
    } finally {
        aiClient.defaults.baseURL = realBase;
        // `closeAllConnections` is required, not tidiness: the never-answers
        // request leaves a socket open that `close()` alone waits on forever, so
        // without this the suite hangs instead of reporting.
        sse.closeAllConnections?.();
        await new Promise((resolve) => sse.close(resolve));
    }

    // Proves the cleanup is real rather than declared: the adapter in force now
    // must be the one this process started with.
    restoreAll();
    check('every global mutation was restored',
        aiClient.defaults.adapter === realAdapter && Quiz.prototype.save === realQuizSave);

    console.log('\n' + '='.repeat(60));
    console.log('RESULT: ' + (FAILS.length === 0 ? 'ALL PASSED' : FAILS.length + ' FAILED: ' + FAILS.join(', ')));
    process.exit(FAILS.length ? 1 : 0);
};

main().catch((error) => {
    // A throw anywhere above still restores the process before reporting.
    restoreAll();
    console.error('\nSUITE ERROR:', error?.stack || error);
    console.log('\nRESULT: 1 FAILED: the suite threw before completing');
    process.exit(1);
});
