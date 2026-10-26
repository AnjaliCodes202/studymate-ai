/**
 * Verification suite for how video reaches the AI service (technical debt ARCH-3).
 *
 * WHAT IT VALIDATES
 *   That the video worker sends a gateway **URL** and never a filesystem path,
 *   that the URL is built from configuration, that a record with no stored
 *   upload is refused before it can reach the AI service, and that everything
 *   the job carries alongside it is unchanged.
 *
 *   Before ARCH-3 the worker did this:
 *
 *       absoluteVideoPath = path.join(process.cwd(), 'uploads', basename(url))
 *
 *   and the AI service opened that path directly. The two services therefore had
 *   to share a host, and the contract also depended on this worker's working
 *   directory -- which only holds while ARCH-1 keeps workers inside the API
 *   process. Documents never had either problem: they have always travelled as a
 *   URL fetched back through the authenticated /uploads route.
 *
 * HOW IT IS ASSERTED
 *   Behaviourally, by running the real `handleJob` with the AI client's adapter
 *   replaced by a recorder. What the recorder sees is the fully resolved request
 *   that would have gone on the wire, so a worker that built the URL somewhere
 *   other than the real path records nothing.
 *
 *   The database is stubbed at the model, so no MongoDB is required and nothing
 *   is written.
 *
 * WHAT IT DELIBERATELY DOES NOT COVER
 *   Whether the AI service accepts the URL, validates its origin, or cleans up
 *   the file it downloads. That is the other half of the boundary and belongs to
 *   the service enforcing it -- `ai-service/test_video_download.py` owns it.
 *
 *   Transcript persistence and the re-index path, which are `BE-4` and `AI-4`.
 *   This suite asserts only that the re-index job still carries no file at all.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   jobs/video.worker.js    -> handleJob, and the transport it chooses
 *   utils/gatewayUrl.js     -> the one place the gateway's address is built
 *
 * WHEN TO RUN IT
 *   After changing how video reaches the AI service, or the gateway's public URL.
 *
 *   Run from the backend directory:  node test_video_transport.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

process.env.AI_SERVICE_TOKEN = 'test-service-token-' + Math.random().toString(16).slice(2);
process.env.GATEWAY_PUBLIC_URL = 'http://gateway.test:5000';

import aiClient from './src/services/ai/ai.client.js';
import { Video } from './src/modules/video/video.model.js';
import { TranscriptSegment } from './src/modules/video/transcriptSegment.model.js';
import { gatewayPublicUrl, uploadUrlFor } from './src/utils/gatewayUrl.js';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

// TEST-5: prose describing the old contract must not be able to satisfy or break
// an assertion about the current one.
const stripComments = (source) => source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const read = (rel) => fs.readFileSync(path.join(projectRoot, rel), 'utf8');

const call = async (fn) => {
    try { return { value: await fn(), error: null }; }
    catch (error) { return { value: null, error }; }
};

const OWNER = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const SUBJECT = 'cccccccccccccccccccccccc';
const STORED = '/uploads/1717000000-123456789.mp4';

let requests = [];
const realAdapter = aiClient.defaults.adapter;

const respondWith = (body) => {
    requests = [];
    aiClient.defaults.adapter = async (config) => {
        requests.push({
            url: (config.baseURL || '') + config.url,
            data: config.data ? JSON.parse(config.data) : undefined
        });
        return { data: body, status: 200, statusText: 'OK', headers: {}, config };
    };
};

const restorers = [];
const restoreAll = () => {
    while (restorers.length) {
        const undo = restorers.pop();
        try { undo(); } catch { /* a failed restore must not mask a real failure */ }
    }
};

// Awaitable and chainable, so one stub serves both `findById(x)` and
// `findById(x).select(...)`.
const query = (doc) => ({
    select: () => Promise.resolve(doc),
    then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject)
});

const main = async () => {
    console.log('\nARCH-3 - video crosses the boundary as a URL, not a path\n');

    const { handleJob } = await import('./src/jobs/video.worker.js');

    const updates = [];
    Video.findById = () => query({ _id: 'vid-1', uploadedBy: OWNER, subjectId: SUBJECT });
    Video.findByIdAndUpdate = async (id, update) => { updates.push(update); return { _id: id }; };
    TranscriptSegment.insertMany = async () => [];
    restorers.push(() => {
        delete Video.findById; delete Video.findByIdAndUpdate; delete TranscriptSegment.insertMany;
        aiClient.defaults.adapter = realAdapter;
    });

    const job = (data, name = 'process-video') => ({
        id: 'job-1', name, data, updateProgress: async () => {}
    });

    // -----------------------------------------------------------------------
    console.log('1. The AI service is sent a URL it can fetch');

    respondWith({ transcript: [{ start: 0, end: 1, text: 'hello' }], vectorization: { status: 'completed' } });
    const run = await call(() => handleJob(job({ videoId: 'vid-1', videoUrl: STORED })));
    check('the job completes', !run.error, String(run.error?.message));
    check('exactly one AI-service request was made', requests.length === 1, String(requests.length));
    check('it is the video processing route',
        requests[0]?.url.endsWith('/api/v1/video/process'), requests[0]?.url);

    const sent = requests[0]?.data || {};
    check('videoUrl is an absolute http URL',
        /^https?:\/\//.test(String(sent.videoUrl)), String(sent.videoUrl));
    check('it is built from the configured gateway origin',
        String(sent.videoUrl).startsWith('http://gateway.test:5000/'), String(sent.videoUrl));
    check('it addresses the stored file under /uploads',
        sent.videoUrl === 'http://gateway.test:5000/uploads/1717000000-123456789.mp4',
        String(sent.videoUrl));
    check('it matches what the shared builder produces',
        sent.videoUrl === uploadUrlFor('1717000000-123456789.mp4'));

    // The assertion the item exists for. A Windows drive letter, a POSIX root, or
    // a path separator would all mean the old contract is back.
    const asString = String(sent.videoUrl);
    check('no drive letter is sent', !/^[a-zA-Z]:[\\/]/.test(asString), asString);
    check('no backslash appears anywhere in it', !asString.includes('\\'), asString);
    check('the gateway upload directory is not named as a directory',
        !/[\\/]uploads[\\/].*[\\/]/.test(asString.replace(/^https?:\/\/[^/]+/, '')), asString);

    // -----------------------------------------------------------------------
    console.log('\n2. Everything else the job carried is unchanged');

    check('videoId still travels', sent.videoId === 'vid-1', String(sent.videoId));
    check('userId still travels, so Qdrant can scope the chunks',
        String(sent.userId) === OWNER, String(sent.userId));
    check('subjectId still travels', String(sent.subjectId) === SUBJECT, String(sent.subjectId));
    check('the transcript was still persisted', updates.length > 0);
    check('the video still ends completed',
        updates.some(u => u.status === 'completed' && u.progress === 100),
        JSON.stringify(updates.map(u => u.status)));

    // -----------------------------------------------------------------------
    console.log('\n3. The gateway URL comes from configuration');

    const previous = process.env.GATEWAY_PUBLIC_URL;
    process.env.GATEWAY_PUBLIC_URL = 'https://studymate.example.edu';
    respondWith({ transcript: [], vectorization: { status: 'completed' } });
    await call(() => handleJob(job({ videoId: 'vid-1', videoUrl: STORED })));
    check('changing the setting changes the URL sent',
        requests[0]?.data?.videoUrl === 'https://studymate.example.edu/uploads/1717000000-123456789.mp4',
        String(requests[0]?.data?.videoUrl));

    process.env.GATEWAY_PUBLIC_URL = previous;
    check('the builder reads the setting per call', gatewayPublicUrl() === 'http://gateway.test:5000',
        gatewayPublicUrl());

    delete process.env.GATEWAY_PUBLIC_URL;
    check('unset, it falls back to the pre-ARCH-2 default',
        gatewayPublicUrl() === 'http://localhost:5000', gatewayPublicUrl());
    process.env.GATEWAY_PUBLIC_URL = previous;

    // -----------------------------------------------------------------------
    console.log('\n4. A record with no stored upload never reaches the AI service');

    // `youtube` videos hold whatever URL the student supplied. Nothing here can
    // download one, and forwarding it would hand a caller-supplied string to the
    // AI service's fetch path. It is refused before the request is built.
    for (const [label, stored] of [
        ['a youtube watch page', 'https://www.youtube.com/watch?v=abc'],
        ['an internal address', 'http://169.254.169.254/latest/meta-data/'],
        ['a file URL', 'file:///C:/Windows/win.ini'],
        ['an absolute windows path', 'C:\\Users\\someone\\secret.env'],
        ['a relative path outside uploads', '../../etc/passwd'],
        ['an empty url', ''],
        ['no url at all', undefined]
    ]) {
        respondWith({ transcript: [], vectorization: { status: 'completed' } });
        const refused = await call(() => handleJob(job({ videoId: 'vid-1', videoUrl: stored })));
        check(`refused: ${label}`, Boolean(refused.error), 'the job succeeded');
        check(`refused: ${label} — nothing was sent to the AI service`,
            requests.length === 0, JSON.stringify(requests[0]?.data));
    }

    // A traversal inside an otherwise valid stored value is reduced to its
    // basename rather than escaping the upload directory.
    respondWith({ transcript: [], vectorization: { status: 'completed' } });
    await call(() => handleJob(job({ videoId: 'vid-1', videoUrl: '/uploads/../../../etc/passwd' })));
    check('a traversal inside /uploads is reduced to a basename',
        requests[0]?.data?.videoUrl === uploadUrlFor('passwd'), String(requests[0]?.data?.videoUrl));

    // -----------------------------------------------------------------------
    console.log('\n5. The re-index path still carries no file');

    respondWith({ vectorization: { status: 'completed', chunks: 3 } });
    TranscriptSegment.find = () => ({
        sort: () => ({ lean: async () => [{ _id: 's1', start: 0, end: 1, text: 'hi' }] })
    });
    restorers.push(() => { delete TranscriptSegment.find; });

    await call(() => handleJob(job({ videoId: 'vid-1' }, 'revectorize-transcript')));
    check('re-indexing reaches the revectorize route',
        requests[0]?.url.endsWith('/api/v1/video/revectorize'), requests[0]?.url);
    check('it sends no videoUrl at all', requests[0]?.data?.videoUrl === undefined,
        String(requests[0]?.data?.videoUrl));
    check('it still sends the transcript', Array.isArray(requests[0]?.data?.transcript));

    // -----------------------------------------------------------------------
    console.log('\n6. The old contract is gone from the source');

    const worker = stripComments(read('src/jobs/video.worker.js'));
    check('the worker no longer reads the process working directory',
        !worker.includes('process.cwd()'), 'the absolute-path construction is back');
    check('the worker no longer joins a path into uploads',
        !/path\.join\([^)]*uploads/.test(worker));
    check('the worker no longer checks the filesystem for the video',
        !worker.includes('existsSync'), 'the filesystem dependency is back');
    check('the worker builds its URL through the shared builder',
        worker.includes('uploadUrlFor'));

    // The debug block printed absolute paths and the working directory on every
    // job. It went with the contract it was debugging.
    check('the DEBUG logging is gone', !/\[DEBUG\]/.test(worker), 'debug logging returned');

    const routes = stripComments(read('src/modules/video/video.routes.js'));
    check('video upload has an explicit size limit', /limits:\s*\{\s*fileSize/.test(routes),
        'an unbounded upload becomes an unbounded download after ARCH-3');

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length ? FAILS.length + ' FAILED: ' + FAILS.join(', ') : 'ALL PASSED'}`);
    return FAILS.length ? 1 : 0;
};

let exitCode = 1;
try {
    exitCode = await main();
} catch (error) {
    console.log(`  FAIL  the suite ran to completion  [${error.message}]`);
    console.error(error);
} finally {
    restoreAll();
}
process.exit(exitCode);
