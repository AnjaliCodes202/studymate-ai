/**
 * Verification suite for transcript re-indexing (technical debt AI-4).
 *
 * WHAT IT VALIDATES
 *   That the transcriptIndexStale flag introduced by BE-4 is actually consumed.
 *   The flag records that a corrected transcript has not reached the vector store,
 *   so retrieval still answers with text the user already fixed. Nothing read it
 *   before this: a correction was recorded as stale and stayed stale forever.
 *
 *   A correction now queues a background re-index. The request itself must never
 *   embed anything, repeated edits must not pile up jobs, the flag must clear only
 *   when the index really was rebuilt, and a failure must leave it set so the
 *   inconsistency stays visible.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   jobs/video.worker.js              -> handleJob routing, re-index handler
 *   modules/video/video.controller.js -> queues, never embeds
 *   services/ai/videoAi.service.js    -> revectorizeTranscript
 *
 * WHEN TO RUN IT
 *   After any change to the video worker, the transcript route, or the AI video
 *   client. Needs no MongoDB and no AI service. It does import the worker module,
 *   which constructs a BullMQ Worker; with no Redis running that logs a connection
 *   error and is otherwise harmless.
 *
 *   Run from the backend directory:  node test_transcript_reindex.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { Video } from './src/modules/video/video.model.js';
import { TranscriptSegment } from './src/modules/video/transcriptSegment.model.js';
import aiClient from './src/services/ai/ai.client.js';
import { videoQueue } from './src/queue/video.queue.js';
import { updateTranscript } from './src/modules/video/video.controller.js';
// ARCH-1: this used to import `videoWorker` too, because the module built one
// the moment it was imported -- so testing the job handler opened a Redis
// consumer that then had to be closed at the end. Workers are now constructed
// only by the worker process, so there is nothing here to close.
import { handleJob } from './src/jobs/video.worker.js';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const read = (relativePath) => fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');

const USER_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const VIDEO_ID = 'video-1';

// ---------------------------------------------------------------------------
// Stand-ins for the collections, the queue and the AI service.
// ---------------------------------------------------------------------------

let store = [];          // TranscriptSegment documents
let videoUpdates = [];   // updates applied to the Video document
let queued = [];         // { name, data, opts } handed to videoQueue.add
let aiCalls = [];        // { url, body } posted to the AI service
let aiResult = { success: true, vectorization: { status: 'completed', chunks: 4 } };
let aiThrows = null;
let onAiCall = null;     // lets a test mutate the transcript mid-flight

const seed = (rows) => {
    store = rows.map((row, index) => ({
        _id: `seg-${index}`, videoId: VIDEO_ID, start: index * 5, end: (index + 1) * 5, text: row
    }));
};

const installStubs = () => {
    store = [];
    videoUpdates = [];
    queued = [];
    aiCalls = [];
    aiResult = { success: true, vectorization: { status: 'completed', chunks: 4 } };
    aiThrows = null;
    onAiCall = null;

    TranscriptSegment.find = (filter) => ({
        sort: () => ({
            lean: async () => store
                .filter(row => String(row.videoId) === String(filter.videoId))
                .sort((a, b) => a.start - b.start)
                .map(row => ({ ...row }))
        })
    });
    TranscriptSegment.deleteMany = async (filter) => {
        store = store.filter(row => String(row.videoId) !== String(filter.videoId));
        return { deletedCount: 0 };
    };
    TranscriptSegment.insertMany = async (docs) => {
        // Mirrors replaceTranscript: every replacement mints fresh ids.
        store = store.concat(docs.map((doc, index) => ({ _id: `new-${Date.now()}-${index}`, ...doc })));
        return docs;
    };

    Video.findById = (id) => ({
        select: async () => ({ _id: id, uploadedBy: USER_A, subjectId: 'subject-1' }),
        then: (resolve, reject) => Promise.resolve({
            _id: id, uploadedBy: USER_A, subjectId: 'subject-1', title: 'Lecture',
            toObject() { return { ...this, toObject: undefined }; }
        }).then(resolve, reject)
    });
    Video.findByIdAndUpdate = async (id, update) => {
        videoUpdates.push({ id, update });
        return { _id: id, ...update };
    };

    videoQueue.add = async (name, data, opts) => {
        // Mirrors BullMQ jobId de-duplication: an id already pending wins.
        const existing = queued.find(job => job.opts?.jobId && job.opts.jobId === opts?.jobId);
        if (existing) return existing;
        const job = { name, data, opts };
        queued.push(job);
        return job;
    };

    // Stubbed at the HTTP client rather than the service module: ESM namespace
    // exports cannot be reassigned, and this exercises the real client on the way.
    aiClient.post = async (url, body) => {
        aiCalls.push({ url, body });
        if (onAiCall) await onAiCall();
        if (aiThrows) throw aiThrows;
        return { data: aiResult };
    };
};

const runHandler = (handler, body, userId = USER_A) => new Promise((resolve) => {
    const res = {
        statusCode: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { resolve({ statusCode: this.statusCode, body: payload, error: null }); return this; }
    };
    const next = (error) => resolve({ statusCode: res.statusCode, body: null, error });
    handler({ params: { id: VIDEO_ID }, user: { _id: userId }, body }, res, next);
});

const job = (name, data = { videoId: VIDEO_ID }) => ({ id: 'job-1', name, data });

const staleUpdates = (value) => videoUpdates.filter(({ update }) => update.transcriptIndexStale === value);

const main = async () => {
    console.log('\n== A transcript edit queues a re-index ==');
    installStubs();
    seed(['before']);
    const ok = await runHandler(updateTranscript, { transcript: [{ start: 0, end: 5, text: 'after' }] });

    check('the request succeeds', ok.statusCode === 200, `status ${ok.statusCode}`);
    check('a re-index job is queued', queued.length === 1, `${queued.length} queued`);
    check('the job is a re-index, not a re-process',
        queued[0] && queued[0].name === 'revectorize-transcript', queued[0]?.name);
    check('the job carries the video id', queued[0] && queued[0].data.videoId === VIDEO_ID);

    console.log('\n== No embedding happens inside the request ==');
    check('the request does not call the AI service', aiCalls.length === 0, `${aiCalls.length} calls`);
    const controller = read('src/modules/video/video.controller.js');
    check('the controller never imports the AI video client',
        !/videoAi(Service)?|revectorizeTranscript\(/.test(controller.replace(/'revectorize-transcript'/g, '')));
    check('the controller reaches the pipeline only through the queue',
        /videoQueue\.add\(/.test(controller));

    console.log('\n== Duplicate jobs are not created ==');
    installStubs();
    seed(['before']);
    await runHandler(updateTranscript, { transcript: [{ start: 0, end: 5, text: 'edit one' }] });
    await runHandler(updateTranscript, { transcript: [{ start: 0, end: 5, text: 'edit two' }] });
    await runHandler(updateTranscript, { transcript: [{ start: 0, end: 5, text: 'edit three' }] });

    check('three edits queue one job, not three', queued.length === 1, `${queued.length} queued`);
    check('the job is keyed on the video so the id is stable',
        queued[0] && queued[0].opts.jobId === `revectorize:${VIDEO_ID}`, queued[0]?.opts?.jobId);
    check('a failed job is dropped so a later correction can queue again',
        queued[0] && queued[0].opts.removeOnFail === true);

    console.log('\n== A rejected edit queues nothing ==');
    installStubs();
    seed(['must survive']);
    const bad = await runHandler(updateTranscript, { transcript: 'not an array' });
    check('the malformed request is refused', bad.error && bad.error.statusCode === 400);
    check('no re-index is queued for a rejected edit', queued.length === 0, `${queued.length} queued`);

    console.log('\n== The worker routes each job type to its own handler ==');
    installStubs();
    seed(['a corrected line']);
    await handleJob(job('revectorize-transcript'));
    check('a re-index job reaches the AI service', aiCalls.length === 1, `${aiCalls.length} calls`);
    check('it posts to the re-index route, not the transcribing one',
        aiCalls[0] && aiCalls[0].url === '/api/v1/video/revectorize', aiCalls[0]?.url);
    check('the re-index sends the stored transcript',
        aiCalls[0] && aiCalls[0].body.transcript[0].text === 'a corrected line');
    check('the re-index carries ownership so chunks stay user-scoped',
        aiCalls[0] && aiCalls[0].body.userId === USER_A && aiCalls[0].body.subjectId === 'subject-1');
    check('the transcript is sent without database fields',
        aiCalls[0] && aiCalls[0].body.transcript.every(seg => seg._id === undefined && seg.videoId === undefined),
        JSON.stringify(aiCalls[0]?.body.transcript));

    const worker = read('src/jobs/video.worker.js');
    check('a re-index never re-transcribes', !/revectorizeTranscript[\s\S]*?videoAiService\.processVideo/.test(worker));
    check('the original processing path is still routed',
        /return await processVideo\(job\)/.test(worker));

    console.log('\n== The flag clears after a successful re-index ==');
    check('the video is marked no longer stale', staleUpdates(false).length === 1,
        JSON.stringify(videoUpdates));
    check('the flag is cleared on the right video',
        staleUpdates(false)[0] && staleUpdates(false)[0].id === VIDEO_ID);
    check('a re-index does not touch video status',
        videoUpdates.every(({ update }) => update.status === undefined && update.progress === undefined),
        JSON.stringify(videoUpdates.map(u => u.update)));

    console.log('\n== A failed re-index preserves the flag ==');
    installStubs();
    seed(['a corrected line']);
    aiResult = { success: true, vectorization: { status: 'failed', chunks: 0, error: 'qdrant unreachable' } };

    let raised = null;
    try { await handleJob(job('revectorize-transcript')); } catch (error) { raised = error; }
    check('the failure is raised so BullMQ retries', raised !== null,
        'the handler returned normally');
    check('the failure explains itself', raised && /qdrant unreachable/.test(raised.message), raised?.message);
    check('the flag is not cleared on failure', staleUpdates(false).length === 0,
        JSON.stringify(videoUpdates));

    console.log('\n== A transport failure also preserves the flag ==');
    installStubs();
    seed(['a corrected line']);
    aiThrows = new Error('connect ECONNREFUSED');

    let threw = null;
    try { await handleJob(job('revectorize-transcript')); } catch (error) { threw = error; }
    check('an unreachable AI service is raised', threw !== null && /ECONNREFUSED/.test(threw.message));
    check('the flag survives a transport failure', staleUpdates(false).length === 0);

    console.log('\n== An edit landing mid-flight is not reported as indexed ==');
    installStubs();
    seed(['first correction']);
    // A real replacement deletes and re-inserts, so the landing edit carries new ids.
    onAiCall = async () => {
        store = [{ _id: 'seg-later', videoId: VIDEO_ID, start: 0, end: 5, text: 'second correction' }];
    };

    await handleJob(job('revectorize-transcript'));
    check('the flag stays set when the transcript changed during indexing',
        staleUpdates(false).length === 0, JSON.stringify(videoUpdates));

    console.log('\n== An empty transcript is not reported as indexed ==');
    installStubs();
    store = [];
    await handleJob(job('revectorize-transcript'));
    check('an empty transcript is not sent for indexing', aiCalls.length === 0);
    check('an empty transcript leaves the flag set', staleUpdates(false).length === 0);

    console.log('\n== The AI service re-indexes without re-transcribing ==');
    const aiClient = read('src/services/ai/videoAi.service.js');
    check('the client posts to a dedicated re-index route',
        /\/api\/v1\/video\/revectorize/.test(aiClient));
    check('the client does not reuse the transcribing route for re-indexing',
        !/revectorizeTranscript[\s\S]*?video\/process/.test(aiClient));

    const pyRouter = read('../ai-service/app/api/video.py');
    const pyService = read('../ai-service/app/services/video_service.py');
    check('the re-index route exists', /@router\.post\('\/revectorize'\)/.test(pyRouter));
    check('the re-index route does not transcribe',
        !/revectorize[\s\S]*?process_video_and_store/.test(pyRouter));
    check('re-indexing overwrites rather than appending',
        /overwrite=True/.test(pyRouter), 'superseded passages would survive the correction');
    check('first-time processing still indexes through the shared function',
        /vectorization = vectorize_transcript\(/.test(pyService));
    check('the shared function still defaults to non-overwrite for first ingest',
        /overwrite: bool = False/.test(pyService));

    console.log('\n== The flag has a consumer at all ==');
    check('something clears transcriptIndexStale',
        /transcriptIndexStale:\s*false/.test(worker), 'the flag would never clear');
    check('the queue name matches what the controller enqueues',
        /'revectorize-transcript'/.test(worker) && /'revectorize-transcript'/.test(controller));

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
