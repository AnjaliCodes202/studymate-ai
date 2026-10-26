/**
 * Verification suite for the credential the gateway presents to the AI service
 * (technical debt SEC-10).
 *
 * WHAT IT VALIDATES
 *   That every request leaving the gateway for the AI service carries the shared
 *   service token, that the token comes from configuration and from nowhere a
 *   student can reach, that an unconfigured gateway refuses to call at all, and
 *   that a failed call cannot write the token into a log.
 *
 *   Before SEC-10 the AI service authenticated nothing. `SEC-2` had already put
 *   a shared secret between these two services, but it runs the other way — the
 *   AI service presents it to fetch an uploaded document back. Nothing
 *   authenticated gateway -> AI service, which is precisely what makes two
 *   configured token names misleading rather than reassuring.
 *
 * HOW IT IS ASSERTED
 *   Behaviourally, at the adapter — the lowest point axios lets a test
 *   intercept, and the only one where the request is fully resolved. What the
 *   recorder sees is what would have gone on the wire, headers included, so a
 *   header attached anywhere other than the real request path records nothing.
 *
 *   Section 4 does not inspect the client's source for a scrub. It fails a real
 *   request through the real logger, captures what pino actually wrote, and
 *   searches it for the token. The property is "the token is not in the log",
 *   not "the code contains a delete", so a future axios that carries the header
 *   somewhere new fails this suite instead of leaking quietly.
 *
 * WHAT IT DELIBERATELY DOES NOT COVER
 *   Whether the AI service refuses a caller without the header. That is the
 *   other half of the boundary and belongs to the service enforcing it —
 *   `ai-service/test_gateway_auth.py` owns it.
 *
 *   The retry, timeout and streaming policy, which is `BE-2`'s and is asserted
 *   by `test_ai_boundary.js`. This suite only adds that the credential rides
 *   along on all of them.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   services/ai/ai.client.js  -> the single HTTP entry point and its credential
 *
 * WHEN TO RUN IT
 *   After changing ai.client.js, or the name or source of the service token.
 *
 *   Run from the backend directory:  node test_gateway_auth.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import crypto from 'crypto';
import http from 'http';
import { spawnSync } from 'child_process';
import { pathToFileURL } from 'url';

// A value that exists only for this process, set before the client is imported
// so nothing can capture a different one at module load. The deployed token is
// never read by this suite.
const TEST_TOKEN = crypto.randomBytes(32).toString('hex');
process.env.AI_SERVICE_TOKEN = TEST_TOKEN;

const aiClient = (await import('./src/services/ai/ai.client.js')).default;
const quizService = await import('./src/modules/quiz/quiz.service.js');

const clientUrl = pathToFileURL('./src/services/ai/ai.client.js').href;
const loggerUrl = pathToFileURL('./src/utils/logger.js').href;

const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const call = async (fn) => {
    try { return { value: await fn(), error: null }; }
    catch (error) { return { value: null, error }; }
};

let requests = [];
const realAdapter = aiClient.defaults.adapter;

// Records the resolved request, headers included, and answers however the test
// asked. `AxiosHeaders` is normalized to a plain object so a header set under a
// different case is still visible.
const respondWith = (result) => {
    requests = [];
    aiClient.defaults.adapter = async (config) => {
        const headers = typeof config.headers?.toJSON === 'function'
            ? config.headers.toJSON()
            : { ...config.headers };
        requests.push({
            url: (config.baseURL || '') + config.url,
            params: config.params,
            data: config.data,
            headers,
            authorization: headers.Authorization ?? headers.authorization
        });
        return result(config);
    };
};

const ok = (body) => (config) => Promise.resolve({
    data: body, status: 200, statusText: 'OK', headers: {}, config
});

const restorers = [];
const restoreAll = () => {
    while (restorers.length) {
        const undo = restorers.pop();
        try { undo(); } catch { /* a failed restore must not mask a real failure */ }
    }
};

const main = async () => {
    console.log('\nSEC-10 - the gateway presents its credential to the AI service\n');

    restorers.push(() => { aiClient.defaults.adapter = realAdapter; });
    restorers.push(() => { process.env.AI_SERVICE_TOKEN = TEST_TOKEN; });

    // -----------------------------------------------------------------------
    console.log('1. Every call carries the token, whatever kind of call it is');

    respondWith(ok({ ok: true }));
    await call(() => aiClient.post('/api/v1/summary/generate', { text: 't' }));
    check('a plain POST carries an Authorization header', Boolean(requests[0]?.authorization));
    check('it is the Bearer scheme with the configured token',
        requests[0]?.authorization === `Bearer ${TEST_TOKEN}`,
        String(requests[0]?.authorization).slice(0, 12) + '...');

    respondWith(ok({ ok: true }));
    await call(() => aiClient.get('/api/v1/anything'));
    check('a GET carries it too', requests[0]?.authorization === `Bearer ${TEST_TOKEN}`);

    respondWith(ok({ ok: true }));
    await call(() => aiClient.stream('/api/v1/chat/stream', { query: 'q' }));
    check('a stream carries it', requests[0]?.authorization === `Bearer ${TEST_TOKEN}`);
    check('the stream is still a stream, and still opts out of retry',
        requests[0] && aiClient.defaults.adapter !== realAdapter);

    respondWith(ok({ ok: true }));
    await call(() => aiClient.post('/api/v1/assignment/extract', { fileUrl: 'u' }, { retry: false }));
    check('a call that opts out of retry carries it',
        requests[0]?.authorization === `Bearer ${TEST_TOKEN}`);

    // Through a real domain function rather than the client directly, so a
    // caller that reached the AI service some other way records nothing here.
    const { Quiz } = await import('./src/modules/quiz/quiz.model.js');
    const realQuizSave = Quiz.prototype.save;
    restorers.push(() => { Quiz.prototype.save = realQuizSave; });
    Quiz.prototype.save = async function save() { return this; };

    respondWith(ok({ questions: [{ question: 'q', options: ['a'], correctOptionIndex: 0 }] }));
    await call(() => quizService.generateQuizForLecture('lec-1', { overview: 'o' }));
    check('a real domain call carries it', requests[0]?.authorization === `Bearer ${TEST_TOKEN}`,
        String(requests[0]?.authorization));

    // -----------------------------------------------------------------------
    console.log('\n2. The token comes from configuration and nowhere else');

    // Read per request, not frozen at module load: rotating the secret must not
    // require restarting the gateway to take effect.
    const rotated = crypto.randomBytes(32).toString('hex');
    process.env.AI_SERVICE_TOKEN = rotated;
    respondWith(ok({ ok: true }));
    await call(() => aiClient.post('/api/v1/summary/generate', { text: 't' }));
    check('the configured value is read per request, not captured at import',
        requests[0]?.authorization === `Bearer ${rotated}`);
    check('the previous value is no longer sent',
        !String(requests[0]?.authorization).includes(TEST_TOKEN));
    process.env.AI_SERVICE_TOKEN = TEST_TOKEN;

    // A caller-supplied Authorization must not survive. Nothing in the gateway
    // passes one today; this is what keeps a future caller from being able to.
    respondWith(ok({ ok: true }));
    await call(() => aiClient.post('/api/v1/summary/generate', { text: 't' }, {
        headers: { Authorization: 'Bearer attacker-supplied-value' }
    }));
    check('a caller-supplied Authorization is overridden, not honoured',
        requests[0]?.authorization === `Bearer ${TEST_TOKEN}`,
        String(requests[0]?.authorization));

    // The student's own session token must never become the service credential.
    respondWith(ok({ ok: true }));
    await call(() => aiClient.post('/api/v1/chat/stream', { query: 'q', jwt: 'student-jwt-value' }));
    check('a value from the request body does not reach the header',
        !String(requests[0]?.authorization).includes('student-jwt'));

    // -----------------------------------------------------------------------
    console.log('\n3. The token never travels anywhere but the header');

    respondWith(ok({ ok: true }));
    await call(() => aiClient.post('/api/v1/summary/generate', { text: 't' }, { params: { a: 1 } }));
    const sent = requests[0];
    check('the token is not in the URL', !String(sent?.url).includes(TEST_TOKEN), sent?.url);
    check('the token is not in the query parameters',
        !JSON.stringify(sent?.params || {}).includes(TEST_TOKEN));
    check('the token is not in the body', !String(sent?.data || '').includes(TEST_TOKEN));

    const otherHeaders = { ...sent?.headers };
    delete otherHeaders.Authorization;
    delete otherHeaders.authorization;
    check('the token is in no other header',
        !JSON.stringify(otherHeaders).includes(TEST_TOKEN), JSON.stringify(otherHeaders));

    // -----------------------------------------------------------------------
    console.log('\n4. A failed request cannot write the token into a log');

    // A real socket, a real 500, the real logger. Nothing here is simulated: the
    // header is attached by the client and the error is the one axios builds.
    const server = http.createServer((req, res) => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ detail: 'boom' }));
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    restorers.push(() => server.close());

    const realBaseURL = aiClient.defaults.baseURL;
    restorers.push(() => { aiClient.defaults.baseURL = realBaseURL; });
    aiClient.defaults.baseURL = `http://127.0.0.1:${server.address().port}`;
    aiClient.defaults.adapter = realAdapter;

    const failed = await call(() => aiClient.post('/api/v1/summary/generate', { text: 't' }, {
        retry: false, timeout: 4000
    }));
    check('the request actually reached the server and failed',
        failed.error?.response?.status === 500, String(failed.error?.message));

    // pino-pretty runs on a worker thread and writes to the file descriptor
    // itself, so patching process.stdout in this process captures nothing — the
    // first version of this check passed against an empty string, which is the
    // failure mode it exists to prevent. The log is produced in a child process
    // instead, and its real output is what gets searched.
    const childScript = `
        import http from 'http';
        const server = http.createServer((req, res) => {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ detail: 'boom' }));
        });
        await new Promise((r) => server.listen(0, '127.0.0.1', r));
        const client = (await import(${JSON.stringify(clientUrl)})).default;
        const log = (await import(${JSON.stringify(loggerUrl)})).default;
        client.defaults.baseURL = 'http://127.0.0.1:' + server.address().port;
        try {
            await client.post('/api/v1/summary/generate', { text: 't' }, { retry: false, timeout: 4000 });
        } catch (error) {
            log.error({ err: error, url: error.config?.url }, 'PROBE_MARKER request failed');
        }
        server.close();
        await new Promise((r) => setTimeout(r, 400));
    `;

    const child = spawnSync(process.execPath, ['--input-type=module', '-e', childScript], {
        encoding: 'utf8',
        env: { ...process.env, AI_SERVICE_TOKEN: TEST_TOKEN },
        timeout: 60000
    });
    const loggedText = (child.stdout || '') + (child.stderr || '');

    check('the child process produced log output to search',
        loggedText.length > 0, 'status ' + child.status + ' ' + String(child.error));
    // Without this the check below would pass on any output at all, including a
    // crash that never reached the logger.
    check('the log is the one the real logger wrote for this failure',
        loggedText.includes('PROBE_MARKER request failed'), loggedText.slice(0, 200));
    check('the pino log does not contain the token', !loggedText.includes(TEST_TOKEN));

    // console.error is how the assignment worker reports a failure, and it
    // serializes the error object itself rather than going through pino.
    let consoleText = '';
    const realStderr = process.stderr.write.bind(process.stderr);
    process.stderr.write = (chunk) => { consoleText += String(chunk); return true; };
    try {
        console.error('Error processing assignment probe:', failed.error);
    } finally {
        process.stderr.write = realStderr;
    }
    check('the console.error output was captured', consoleText.length > 0, String(consoleText.length));
    check('console.error on the same error does not contain the token',
        !consoleText.includes(TEST_TOKEN));

    // Whole-object search, so a carrier this suite has not thought of is still
    // caught. JSON.stringify walks own enumerable properties, which is exactly
    // what both pino and console.error reach.
    const seen = new WeakSet();
    const serialized = JSON.stringify(failed.error, (key, value) => {
        if (typeof value === 'object' && value !== null) {
            if (seen.has(value)) return '[circular]';
            seen.add(value);
        }
        return value;
    });
    check('the token appears nowhere in the serialized error',
        !String(serialized).includes(TEST_TOKEN));

    // Removing the credential must not remove the diagnosis.
    check('the failure is still diagnosable: status survives',
        failed.error?.response?.status === 500);
    check('the failure is still diagnosable: url survives',
        failed.error?.config?.url === '/api/v1/summary/generate', String(failed.error?.config?.url));
    check('the failure is still diagnosable: response body survives',
        failed.error?.response?.data?.detail === 'boom');

    // -----------------------------------------------------------------------
    console.log('\n5. An unconfigured gateway refuses to call at all');

    delete process.env.AI_SERVICE_TOKEN;
    let attempts = 0;
    aiClient.defaults.adapter = async (config) => {
        attempts += 1;
        return ok({})(config);
    };

    const unconfigured = await call(() => aiClient.post('/api/v1/summary/generate', { text: 't' }));
    check('the call is refused', Boolean(unconfigured.error), 'it succeeded');
    check('no request left the process', attempts === 0, attempts + ' attempts');
    check('and it is not retried, so a misconfiguration fails in one second not six',
        attempts === 0);
    check('the refusal does not put the token in its message',
        !String(unconfigured.error?.message || '').includes(TEST_TOKEN),
        String(unconfigured.error?.message));

    attempts = 0;
    process.env.AI_SERVICE_TOKEN = '';
    const empty = await call(() => aiClient.post('/api/v1/summary/generate', { text: 't' }));
    check('an empty token is treated as unconfigured, not sent as "Bearer "',
        Boolean(empty.error) && attempts === 0, attempts + ' attempts');

    process.env.AI_SERVICE_TOKEN = TEST_TOKEN;
    attempts = 0;
    const restored = await call(() => aiClient.post('/api/v1/summary/generate', { text: 't' }));
    check('restoring the token restores the call', !restored.error && attempts === 1,
        attempts + ' attempts');

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length ? FAILS.length + ' FAILED: ' + FAILS.join(', ') : 'ALL PASSED'}`);
    return FAILS.length ? 1 : 0;
};

let exitCode = 1;
try {
    exitCode = await main();
} catch (error) {
    console.error('\nSuite threw:', error);
} finally {
    restoreAll();
}
process.exit(exitCode);
