/**
 * Verification suite for transcript integrity (technical debt BE-4, plus the
 * consistency and atomicity requirements attached to it).
 *
 * WHAT IT VALIDATES
 *   That editing a transcript actually changes the transcript. The previous
 *   implementation called Video.findByIdAndUpdate({ transcript }), and the Video
 *   schema has no transcript field — Mongoose strips unknown paths from an update
 *   in its default strict mode, so the write was discarded and the route answered
 *   200 with the record unchanged. The transcript lives in TranscriptSegment, one
 *   document per segment. This suite exists so the write can never drift back to
 *   the video document, and so a failed replacement cannot leave the collection
 *   holding half of one transcript and half of another.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   modules/video/video.service.js    -> replaceTranscript, getTranscript
 *   modules/video/video.validator.js  -> validateTranscriptPayload
 *   modules/video/video.controller.js -> updateTranscript response shape
 *   modules/video/video.model.js      -> must not grow a transcript field
 *
 * WHEN TO RUN IT
 *   After any change to the video module. Needs no MongoDB: the models are
 *   stubbed with an in-memory collection, so nothing connects.
 *
 *   Run from the backend directory:  node test_transcript_integrity.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { Video } from './src/modules/video/video.model.js';
import { TranscriptSegment } from './src/modules/video/transcriptSegment.model.js';
import * as videoService from './src/modules/video/video.service.js';
import { validateTranscriptPayload } from './src/modules/video/video.validator.js';
import { updateTranscript } from './src/modules/video/video.controller.js';
import { videoQueue } from './src/queue/video.queue.js';

// The handler queues a re-index after a successful replacement (AI-4). Stubbed so
// this suite still needs no Redis; the queueing itself is verified in
// test_transcript_reindex.js.
videoQueue.add = async () => ({ id: 'stub-job' });

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const read = (relativePath) => fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');

const USER_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const USER_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const VIDEO_ID = 'video-1';

const segment = (start, end, text) => ({ start, end, text });

// ---------------------------------------------------------------------------
// In-memory stand-ins for the two collections.
// ---------------------------------------------------------------------------

let store = [];             // TranscriptSegment documents
let videoUpdates = [];      // { id, update } passed to Video.findByIdAndUpdate
let insertCalls = [];       // every batch handed to insertMany
let failNextInsert = false; // makes exactly one insert throw
let failEveryInsert = false;

const installCollectionStubs = () => {
    store = [];
    videoUpdates = [];
    insertCalls = [];
    failNextInsert = false;
    failEveryInsert = false;

    TranscriptSegment.find = (filter) => ({
        sort: () => ({
            lean: async () => store
                .filter(row => String(row.videoId) === String(filter.videoId))
                .sort((a, b) => a.start - b.start)
                .map(row => ({ ...row }))
        })
    });

    TranscriptSegment.deleteMany = async (filter) => {
        const before = store.length;
        store = store.filter(row => String(row.videoId) !== String(filter.videoId));
        return { deletedCount: before - store.length };
    };

    TranscriptSegment.insertMany = async (docs) => {
        insertCalls.push(docs);
        if (failEveryInsert || failNextInsert) {
            failNextInsert = false;
            throw new Error('simulated insert failure');
        }
        store = store.concat(docs.map(doc => ({ ...doc })));
        return docs;
    };

    Video.findByIdAndUpdate = async (id, update) => {
        videoUpdates.push({ id, update });
        return { _id: id, ...update };
    };
};

const seed = (rows) => {
    store = rows.map((row, index) => ({ _id: `seg-${index}`, videoId: VIDEO_ID, ...row }));
};

// A stand-in for a Mongoose query: awaitable and chainable via .select().
const query = (doc) => ({
    select: () => Promise.resolve(doc),
    then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject)
});

const videoOwnedBy = (ownerId) => {
    const doc = {
        _id: VIDEO_ID,
        uploadedBy: ownerId,
        title: 'Lecture recording',
        status: 'completed',
        transcriptIndexStale: false
    };
    doc.toObject = () => ({ ...doc, toObject: undefined });
    return doc;
};

// Runs a catchAsync-wrapped handler and resolves on whichever comes first: the
// response, or an error handed to next().
const runHandler = (handler, body, userId = USER_A) => new Promise((resolve) => {
    const res = {
        statusCode: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { resolve({ statusCode: this.statusCode, body: payload, error: null }); return this; }
    };
    const next = (error) => resolve({ statusCode: res.statusCode, body: null, error });
    const req = { params: { id: VIDEO_ID }, user: { _id: userId }, body };
    handler(req, res, next);
});

const texts = () => store
    .slice()
    .sort((a, b) => a.start - b.start)
    .map(row => row.text);

const main = async () => {
    console.log('\n== The transcript is replaced in its own collection ==');
    installCollectionStubs();
    seed([segment(0, 5, 'original one'), segment(5, 10, 'original two')]);

    const replaced = await videoService.replaceTranscript(VIDEO_ID, [
        segment(0, 5, 'corrected one'),
        segment(5, 10, 'corrected two'),
        segment(10, 15, 'added three')
    ]);

    check('replaceTranscript returns the stored segments', replaced.length === 3, `got ${replaced.length}`);
    check('the corrected text is what is stored',
        texts().join('|') === 'corrected one|corrected two|added three', texts().join('|'));
    check('segments come back ordered by start time',
        replaced.every((row, i) => i === 0 || replaced[i - 1].start <= row.start));
    check('every stored segment carries its videoId',
        store.every(row => String(row.videoId) === VIDEO_ID));
    check('no transcript is written onto the video document',
        videoUpdates.every(({ update }) => update.transcript === undefined),
        JSON.stringify(videoUpdates.map(u => u.update)));

    console.log('\n== Retrieval after an update returns the new transcript ==');
    const afterUpdate = await videoService.getTranscript(VIDEO_ID);
    check('getTranscript reads back exactly what was written',
        afterUpdate.map(row => row.text).join('|') === 'corrected one|corrected two|added three',
        afterUpdate.map(row => row.text).join('|'));
    check('the superseded segments are gone', !texts().some(text => text.startsWith('original')));

    console.log('\n== Stale vector detection ==');
    const staleFlag = videoUpdates.find(({ update }) => update.transcriptIndexStale === true);
    check('a transcript edit marks the video as needing re-vectorization', !!staleFlag,
        JSON.stringify(videoUpdates));
    check('the flag is set against the edited video', staleFlag && String(staleFlag.id) === VIDEO_ID);
    // Invalidation must stay cheap: the request marks the video and returns. The
    // service is checked for the machinery that would make it expensive rather
    // than for the words, which appear in the comments explaining the choice.
    const serviceSource = read('src/modules/video/video.service.js');
    check('the service does not reach the AI service inside the request',
        !/videoAiService|axios|fetch\(/.test(serviceSource));
    check('the service does not enqueue work inside the request',
        !/videoQueue|\.add\(/.test(serviceSource));

    console.log('\n== An empty transcript clears the stored segments ==');
    installCollectionStubs();
    seed([segment(0, 5, 'to be cleared')]);
    const cleared = await videoService.replaceTranscript(VIDEO_ID, []);
    check('an empty array removes every segment', store.length === 0, `${store.length} left`);
    check('an empty replacement returns an empty transcript', cleared.length === 0);
    check('no empty insert batch is issued', insertCalls.length === 0);

    console.log('\n== Segments belonging to other videos are untouched ==');
    installCollectionStubs();
    store = [
        { _id: 'a', videoId: VIDEO_ID, start: 0, end: 5, text: 'mine' },
        { _id: 'b', videoId: 'video-2', start: 0, end: 5, text: 'someone else\'s' }
    ];
    await videoService.replaceTranscript(VIDEO_ID, [segment(0, 5, 'replaced')]);
    check('another video\'s segments survive the replacement',
        store.some(row => row.videoId === 'video-2' && row.text === 'someone else\'s'));

    console.log('\n== Atomicity: a failed replacement restores the previous transcript ==');
    installCollectionStubs();
    seed([segment(0, 5, 'original one'), segment(5, 10, 'original two')]);
    failNextInsert = true;

    let raised = null;
    try {
        await videoService.replaceTranscript(VIDEO_ID, [segment(0, 5, 'never lands')]);
    } catch (error) {
        raised = error;
    }

    check('the failure is propagated to the caller', raised !== null && /simulated/.test(raised.message),
        raised ? raised.message : 'no error raised');
    check('the previous transcript is put back',
        texts().join('|') === 'original one|original two', texts().join('|'));
    check('no partially replaced transcript remains',
        !texts().some(text => text === 'never lands'));
    check('the restored segments keep their original ids',
        store.every(row => String(row._id).startsWith('seg-')), JSON.stringify(store.map(r => r._id)));
    check('a failed replacement does not mark the video stale',
        !videoUpdates.some(({ update }) => update.transcriptIndexStale === true));

    console.log('\n== Atomicity: a failed restore still surfaces the original failure ==');
    installCollectionStubs();
    seed([segment(0, 5, 'original one')]);
    failEveryInsert = true;

    let secondRaise = null;
    try {
        await videoService.replaceTranscript(VIDEO_ID, [segment(0, 5, 'never lands')]);
    } catch (error) {
        secondRaise = error;
    }
    check('the original failure reaches the caller, not the restore failure',
        secondRaise !== null && /simulated/.test(secondRaise.message),
        secondRaise ? secondRaise.message : 'no error raised');

    console.log('\n== Validation rejects malformed payloads ==');
    const rejects = (label, payload) =>
        check(label, validateTranscriptPayload(payload) !== null,
            `accepted: ${JSON.stringify(payload)}`);

    rejects('a non-array payload', { start: 0, end: 1, text: 'x' });
    rejects('a string payload', 'not a transcript');
    rejects('a null payload', null);
    rejects('an undefined payload', undefined);
    rejects('a segment that is not an object', ['just text']);
    rejects('a segment with missing text', [{ start: 0, end: 5 }]);
    rejects('a segment with empty text', [segment(0, 5, '')]);
    rejects('a segment with whitespace-only text', [segment(0, 5, '   ')]);
    rejects('a segment with non-string text', [segment(0, 5, 42)]);
    rejects('a segment with a missing start', [{ end: 5, text: 'x' }]);
    rejects('a segment with a missing end', [{ start: 0, text: 'x' }]);
    rejects('a segment with a non-numeric timestamp', [segment('0', 5, 'x')]);
    rejects('a segment with NaN timestamps', [segment(NaN, 5, 'x')]);
    rejects('a segment with Infinity timestamps', [segment(0, Infinity, 'x')]);
    rejects('a segment with negative timestamps', [segment(-1, 5, 'x')]);
    rejects('a segment that starts after it ends', [segment(10, 5, 'x')]);
    rejects('one bad segment among good ones',
        [segment(0, 5, 'fine'), segment(5, 4, 'backwards')]);

    check('a valid transcript is accepted',
        validateTranscriptPayload([segment(0, 5, 'fine'), segment(5, 10, 'also fine')]) === null);
    check('an empty transcript is accepted as an explicit clear',
        validateTranscriptPayload([]) === null);
    check('a zero-length segment is accepted', validateTranscriptPayload([segment(3, 3, 'blip')]) === null);

    console.log('\n== The route answers 400 rather than deleting anything ==');
    installCollectionStubs();
    seed([segment(0, 5, 'must survive')]);
    Video.findById = () => query(videoOwnedBy(USER_A));

    const badPayload = await runHandler(updateTranscript, { transcript: 'not an array' });
    check('a malformed payload is refused with 400',
        badPayload.error && badPayload.error.statusCode === 400,
        badPayload.error ? `status ${badPayload.error.statusCode}` : 'no error raised');
    check('the stored transcript is untouched by a rejected request',
        texts().join('|') === 'must survive', texts().join('|'));

    const badSegment = await runHandler(updateTranscript, { transcript: [segment(9, 2, 'backwards')] });
    check('a malformed segment is refused with 400',
        badSegment.error && badSegment.error.statusCode === 400,
        badSegment.error ? `status ${badSegment.error.statusCode}` : 'no error raised');
    check('a rejected segment deletes nothing', texts().join('|') === 'must survive');

    console.log('\n== Ownership still gates the write ==');
    installCollectionStubs();
    seed([segment(0, 5, 'user B\'s transcript')]);
    Video.findById = () => query(videoOwnedBy(USER_B));

    const foreign = await runHandler(updateTranscript, { transcript: [segment(0, 5, 'hijacked')] }, USER_A);
    check('another user\'s transcript cannot be replaced', foreign.error && foreign.error.statusCode === 403,
        foreign.error ? `status ${foreign.error.statusCode}` : 'no error raised');
    check('no segment is written when ownership fails', texts().join('|') === 'user B\'s transcript');
    check('no stale flag is set when ownership fails', videoUpdates.length === 0);

    console.log('\n== A successful request answers with the GET shape ==');
    installCollectionStubs();
    seed([segment(0, 5, 'before')]);
    Video.findById = () => query(videoOwnedBy(USER_A));

    const ok = await runHandler(updateTranscript, { transcript: [segment(0, 5, 'after')] });
    check('a valid replacement answers 200', ok.statusCode === 200, `status ${ok.statusCode}`);
    check('the response is marked successful', ok.body && ok.body.success === true);
    check('the response carries the video document', ok.body && ok.body.data && ok.body.data._id === VIDEO_ID);
    check('the transcript is attached to the video, matching GET /:id',
        ok.body && Array.isArray(ok.body.data.transcript) && ok.body.data.transcript.length === 1);
    check('the response returns the corrected text',
        ok.body && ok.body.data.transcript[0].text === 'after',
        ok.body ? JSON.stringify(ok.body.data.transcript) : 'no body');
    check('the response reports the stale index', ok.body && ok.body.data.transcriptIndexStale === true);

    console.log('\n== Regression: the discarded write must not come back ==');
    const controller = read('src/modules/video/video.controller.js');
    const model = read('src/modules/video/video.model.js');
    const service = read('src/modules/video/video.service.js');

    check('updateTranscript no longer writes transcript onto the video',
        !/findByIdAndUpdate\([^)]*\{\s*[\s\S]{0,80}?\btranscript\b\s*[,}]/.test(controller));
    check('the controller writes through the service',
        /videoService\.replaceTranscript\(/.test(controller));
    check('the controller no longer calls Video.findByIdAndUpdate in updateTranscript',
        !/export const updateTranscript[\s\S]*?Video\.findByIdAndUpdate/.test(controller));
    check('the video schema still has no transcript field',
        !/^\s*transcript\s*:/m.test(model), 'a transcript path was added to videoSchema');
    check('the schema does carry the stale-index flag',
        /transcriptIndexStale\s*:/.test(model));
    check('the replacement targets the segment collection',
        /TranscriptSegment\.deleteMany/.test(service) && /TranscriptSegment\.insertMany/.test(service));
    check('the service restores the previous segments on failure',
        /catch[\s\S]{0,120}restoreTranscript/.test(service));

    console.log('\n== Layering: the controller stays thin ==');
    const handlerBody = controller.match(/export const updateTranscript[\s\S]*?\n\}\);/)[0];
    check('the handler holds no database calls',
        !/TranscriptSegment\.|Video\.(find|create|delete|update)/.test(handlerBody),
        handlerBody.match(/TranscriptSegment\.|Video\.\w+/g)?.join(', ') || '');
    check('the handler validates before resolving ownership',
        handlerBody.indexOf('validateTranscriptPayload') < handlerBody.indexOf('getVideoById'));
    check('the handler resolves ownership before replacing',
        handlerBody.indexOf('getVideoById') < handlerBody.indexOf('replaceTranscript'));

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
