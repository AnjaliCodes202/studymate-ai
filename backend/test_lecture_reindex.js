/**
 * Verification suite for lecture re-indexing (technical debt AI-4).
 *
 * WHAT IT VALIDATES
 *   That a lecture whose indexing failed can be repaired without re-uploading
 *   it, that the repair replaces its vectors rather than adding to them, and
 *   that it cannot be triggered against someone else's lecture.
 *
 *   Before AI-4 the ingestion pipeline already supported overwrite mode — it
 *   purges every existing point for a `lecture_id` + `source_type` before
 *   inserting — but only `POST /api/v1/video/revectorize` could reach it.
 *   `document_service.process_document` never set the flag, so a document could
 *   be indexed once and never corrected. A lecture whose indexing failed stayed
 *   permanently unsearchable, and the store could not be rebuilt after loss
 *   despite being reproducible from MongoDB and `backend/uploads/`.
 *
 * HOW IT IS ASSERTED
 *   Behaviourally, by running the real controller and the real worker handler
 *   with the queue and the AI client's adapter replaced by recorders. What the
 *   recorders see is the fully resolved job and the fully resolved HTTP request,
 *   so a path that computes the right values and fails to send them records
 *   nothing and fails.
 *
 *   Ownership is asserted through the real service, not a stub of it: the check
 *   that matters is the one `getLectureById` performs.
 *
 * WHAT IT DELIBERATELY DOES NOT COVER
 *   Whether Qdrant actually purges. That is the AI service's, and
 *   `ai-service/test_reindex_overwrite.py` owns it.
 *
 *   Video transcript re-indexing, which predates this item and is owned by
 *   `test_transcript_reindex.js`. Section 5 asserts only that it still routes.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   modules/lecture/lecture.controller.js -> reindexLecture
 *   jobs/lecture.worker.js                -> handleJob routing, overwrite
 *   services/ai/lectureAi.service.js      -> the overwrite flag on the wire
 *
 * WHEN TO RUN IT
 *   After changing re-indexing, the lecture worker, or the lecture AI client.
 *
 *   Run from the backend directory:  node test_lecture_reindex.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

process.env.AI_SERVICE_TOKEN = 'test-service-token-' + Math.random().toString(16).slice(2);

import aiClient from './src/services/ai/ai.client.js';
import { Lecture } from './src/modules/lecture/lecture.model.js';
import * as lectureService from './src/modules/lecture/lecture.service.js';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const stripComments = (source) => source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const read = (rel) => fs.readFileSync(path.join(projectRoot, rel), 'utf8');

const call = async (fn) => {
    try { return { value: await fn(), error: null }; }
    catch (error) { return { value: null, error }; }
};

const OWNER = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const STRANGER = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const LECTURE = 'cccccccccccccccccccccccc';

let requests = [];
const realAdapter = aiClient.defaults.adapter;

const respondWith = (body) => {
    requests = [];
    aiClient.defaults.adapter = async (config) => {
        requests.push({ url: (config.baseURL || '') + config.url, data: JSON.parse(config.data || '{}') });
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

const lectureDoc = (overrides = {}) => ({
    _id: LECTURE,
    title: 'Gradient Descent',
    uploadedBy: OWNER,
    semesterId: 'sem-1',
    subjectId: 'sub-1',
    fileUrl: 'http://gateway.test:5000/uploads/lecture_1.pdf',
    toString() { return LECTURE; },
    ...overrides
});

const main = async () => {
    console.log('\nAI-4 - a lecture can be re-indexed without re-uploading it\n');

    const { lectureQueue } = await import('./src/queue/lecture.queue.js');
    const controller = await import('./src/modules/lecture/lecture.controller.js');
    const worker = await import('./src/jobs/lecture.worker.js');

    const queued = [];
    const realAdd = lectureQueue.add;
    lectureQueue.add = async (name, data, options) => {
        queued.push({ name, data, options });
        return { id: options?.jobId || 'job-1' };
    };

    const updates = [];
    Lecture.findById = async (id) => (id === LECTURE ? lectureDoc() : null);
    Lecture.findByIdAndUpdate = async (id, update) => { updates.push({ id, update }); return { _id: id }; };
    restorers.push(() => {
        lectureQueue.add = realAdd;
        delete Lecture.findById; delete Lecture.findByIdAndUpdate;
        aiClient.defaults.adapter = realAdapter;
    });

    // `catchAsync` wraps every controller as `fn(...).catch(next)` and does NOT
    // return the promise, so awaiting the handler resolves before the work runs.
    // That is harmless in Express, which does not await handlers either, but a
    // test has to wait on the RESPONSE rather than on the call. This resolves on
    // whichever comes first: a JSON body or a next(error).
    const drive = (req) => new Promise((resolve) => {
        const res = {
            statusCode: null,
            status(code) { this.statusCode = code; return this; },
            json(body) { resolve({ status: this.statusCode, body, error: null }); return this; }
        };
        controller.reindexLecture(req, res, (error) =>
            resolve({ status: error?.statusCode, body: null, error }));
    });

    // -----------------------------------------------------------------------
    console.log('1. The owner can queue a re-index');

    queued.length = 0; updates.length = 0;
    let result = await drive({ params: { id: LECTURE }, user: { _id: OWNER } });

    check('the request succeeds', !result.error, String(result.error?.message));
    check('it answers 202, because the work is queued not done',
        result.status === 202, String(result.status));
    check('it uses the API-2 envelope', result.body?.success === true, JSON.stringify(result.body));
    check('it reports the lecture as queued', result.body?.data?.status === 'queued',
        JSON.stringify(result.body?.data));

    check('exactly one job was queued', queued.length === 1, String(queued.length));
    check('it is the re-index job type', queued[0]?.name === 'reindex-lecture', queued[0]?.name);
    check('it carries the lecture id', queued[0]?.data?.lectureId === LECTURE,
        JSON.stringify(queued[0]?.data));

    // A fixed jobId collapses repeated clicks onto one pending job.
    check('the job id is derived from the lecture, so repeats collapse',
        queued[0]?.options?.jobId === `reindex:${LECTURE}`, String(queued[0]?.options?.jobId));
    check('a failed job is dropped rather than blocking a later request',
        queued[0]?.options?.removeOnFail === true, String(queued[0]?.options?.removeOnFail));

    // The record must not be emptied on the way. Its current vectors stay
    // searchable until the re-index replaces them.
    const marked = updates.find((u) => u.update?.processingStage === 'queued_for_reindex');
    check('the lecture is marked queued', Boolean(marked), JSON.stringify(updates));
    check('the existing extracted text is NOT cleared',
        marked && !('cleanText' in marked.update) && !('rawText' in marked.update),
        JSON.stringify(marked?.update));
    check('the existing vectorization status is NOT cleared',
        marked && !('vectorizationStatus' in marked.update) && !('chunkCount' in marked.update),
        JSON.stringify(marked?.update));

    // -----------------------------------------------------------------------
    console.log('\n2. Ownership is enforced before anything is queued');

    queued.length = 0;
    result = await drive({ params: { id: LECTURE }, user: { _id: STRANGER } });

    check('a stranger is refused', Boolean(result.error), 'the request succeeded');
    check('the refusal is a 403', result.error?.statusCode === 403, String(result.error?.statusCode));
    check('and NOTHING was queued', queued.length === 0, JSON.stringify(queued));

    queued.length = 0;
    result = await drive({ params: { id: 'no-such-lecture' }, user: { _id: OWNER } });
    check('an unknown lecture is a 404', result.error?.statusCode === 404, String(result.error?.statusCode));
    check('and nothing was queued for it', queued.length === 0, JSON.stringify(queued));

    // A lecture with no stored file cannot be re-extracted.
    Lecture.findById = async () => lectureDoc({ fileUrl: null });
    queued.length = 0;
    result = await drive({ params: { id: LECTURE }, user: { _id: OWNER } });
    check('a lecture with no stored file is refused', result.error?.statusCode === 400,
        String(result.error?.statusCode));
    check('and nothing was queued for it', queued.length === 0, JSON.stringify(queued));
    Lecture.findById = async (id) => (id === LECTURE ? lectureDoc() : null);

    // -----------------------------------------------------------------------
    console.log('\n3. The job re-indexes in overwrite mode');

    const job = (name) => ({
        id: 'job-1', name, data: { lectureId: LECTURE }, updateProgress: async () => {}
    });

    respondWith({ rawText: 'r', cleanText: 'c', vectorizationStatus: 'completed', chunkCount: 3 });
    let run = await call(() => worker.handleJob(job('reindex-lecture')));
    check('the re-index job completes', !run.error, String(run.error?.message));
    check('it calls the AI service', requests.length === 1, String(requests.length));
    check('on the lecture processing route',
        requests[0]?.url.endsWith('/api/v1/lecture/process'), requests[0]?.url);

    // The assertion this item exists for.
    check('it asks the store to REPLACE, not add',
        requests[0]?.data?.overwrite === true, JSON.stringify(requests[0]?.data));

    // Source metadata has to survive, or the re-indexed chunks land outside the
    // filters that scope retrieval to a user.
    check('the owner travels with it, so chunks stay user-scoped',
        String(requests[0]?.data?.userId) === OWNER, String(requests[0]?.data?.userId));
    check('the subject travels with it', requests[0]?.data?.subjectId === 'sub-1');
    check('the semester travels with it', requests[0]?.data?.semesterId === 'sem-1');
    check('the title travels with it', requests[0]?.data?.title === 'Gradient Descent');
    check('the stored file is the one re-read',
        requests[0]?.data?.fileUrl === 'http://gateway.test:5000/uploads/lecture_1.pdf',
        String(requests[0]?.data?.fileUrl));

    // -----------------------------------------------------------------------
    console.log('\n4. A normal upload is unaffected');

    respondWith({ rawText: 'r', cleanText: 'c', vectorizationStatus: 'completed', chunkCount: 3 });
    run = await call(() => worker.handleJob(job('process-lecture')));
    check('the ordinary job still completes', !run.error, String(run.error?.message));
    check('it does NOT overwrite',
        requests[0]?.data?.overwrite === false, JSON.stringify(requests[0]?.data));
    check('a first index adds rather than replacing, which is what dedupe expects',
        requests[0]?.data?.overwrite !== true);

    // -----------------------------------------------------------------------
    console.log('\n5. A failed re-index does not destroy the previous state');

    updates.length = 0;
    aiClient.defaults.adapter = async () => { throw new Error('AI service unavailable'); };
    run = await call(() => worker.handleJob(job('reindex-lecture')));
    check('the failure propagates so BullMQ can retry', Boolean(run.error), 'it succeeded');

    const failure = updates.find((u) => u.update?.status === 'failed');
    check('the lecture is marked failed', Boolean(failure), JSON.stringify(updates));
    check('but its extracted text is NOT wiped',
        failure && !('cleanText' in failure.update) && !('rawText' in failure.update),
        JSON.stringify(failure?.update));
    check('and its chunk count is NOT wiped',
        failure && !('chunkCount' in failure.update), JSON.stringify(failure?.update));
    // Nothing was sent, so nothing was purged: the old vectors are still there.
    check('no successful write reported a new vectorization status',
        !updates.some((u) => u.update?.vectorizationStatus === 'completed'),
        JSON.stringify(updates));

    // -----------------------------------------------------------------------
    console.log('\n6. The bulk rebuild queues the same jobs, and no others');

    const script = stripComments(read('scripts/reindex.mjs'));
    check('the rebuild script exists', script.length > 500, String(script.length));
    check('it queues the lecture re-index job type',
        script.includes("'reindex-lecture'"), 'it would not rebuild documents');
    check('it queues the video re-index job type',
        script.includes("'revectorize-transcript'"), 'it would not rebuild transcripts');
    check('it reuses the existing queues, adding none',
        script.includes('lectureQueue') && script.includes('videoQueue')
        && !script.includes('new Queue('), 'a new queue appeared');

    // The property that makes a rebuild safe to run against a live store.
    check('it never deletes the collection',
        !/delete_collection|deleteCollection|drop/i.test(script),
        'a rebuild that drops the collection loses everything if it fails part way');
    check('it supports a dry run', script.includes('--dry-run'));
    check('it can be scoped to one user', script.includes('--user'));
    check('it skips a lecture with no stored file',
        script.includes('fileUrl'), 'it would queue jobs that must fail');

    // -----------------------------------------------------------------------
    console.log('\n7. Video re-indexing still routes as it did');

    const videoWorker = stripComments(read('src/jobs/video.worker.js'));
    check('the video worker still routes its re-index job',
        videoWorker.includes("'revectorize-transcript'"), 'AI-4 broke the path it was extending');

    const lectureWorkerSource = stripComments(read('src/jobs/lecture.worker.js'));
    check('the lecture worker routes by job name',
        lectureWorkerSource.includes("'reindex-lecture'"));
    check('it reuses one queue rather than adding a second',
        (lectureWorkerSource.match(/new Worker\(/g) || []).length === 1,
        'a second worker appeared');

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
