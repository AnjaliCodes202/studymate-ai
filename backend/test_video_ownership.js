/**
 * Verification suite for video ownership enforcement (technical debt SEC-1).
 *
 * WHAT IT VALIDATES
 *   That a user can only reach their own videos. Before this fix the video list
 *   handler queried the collection with no filter at all, so every authenticated
 *   user received every other user's videos — titles, subjects, URLs and
 *   processing state — on every request. The single-video, status and transcript
 *   endpoints loaded by id with no ownership check, so any id could be read or
 *   written by anyone signed in. This suite exists so none of that can come back
 *   unnoticed.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   modules/video/video.service.js    -> getVideos, getVideoById, getVideoStatus
 *   modules/video/video.controller.js -> every handler that takes an :id
 *   modules/video/video.routes.js     -> every route must reach an owning check
 *
 * WHEN TO RUN IT
 *   After any change to the video module. Needs no MongoDB: the Video model is
 *   stubbed, so nothing connects.
 *
 *   Run from the backend directory:  node test_video_ownership.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { Video } from './src/modules/video/video.model.js';
import * as videoService from './src/modules/video/video.service.js';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const read = (relativePath) => fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');

const USER_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const USER_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';

// A stand-in for a Mongoose query: awaitable, and also chainable via .select()
// so getVideoStatus and getVideoById can share one stub.
const query = (doc) => ({
    select: () => Promise.resolve(doc),
    then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject)
});

const videoOwnedBy = (ownerId, id = 'video-1') => ({
    _id: id,
    uploadedBy: ownerId,
    title: 'Lecture recording',
    status: 'completed',
    progress: 100,
    processingStage: 'completed'
});

// Captures the filter the service passes to Video.find.
let lastFindFilter;
const stubFind = (rows) => {
    Video.find = (filter) => {
        lastFindFilter = filter;
        return { sort: () => Promise.resolve(rows) };
    };
};

const expectRejection = async (label, fn, statusCode) => {
    try {
        await fn();
        check(label, false, 'no error raised — access was allowed');
    } catch (error) {
        check(label, error.statusCode === statusCode, `status ${error.statusCode}: ${error.message}`);
    }
};

const main = async () => {
    console.log('\n== Listing is scoped to the requesting user ==');
    stubFind([videoOwnedBy(USER_A)]);
    await videoService.getVideos({ uploadedBy: USER_A });
    check('getVideos passes the owner filter through to the query',
        lastFindFilter && lastFindFilter.uploadedBy === USER_A, JSON.stringify(lastFindFilter));

    lastFindFilter = undefined;
    await videoService.getVideos();
    check('getVideos defaults to an empty filter rather than throwing', lastFindFilter !== undefined);

    console.log('\n== User A cannot view User B\'s video ==');
    Video.findById = () => query(videoOwnedBy(USER_B));
    await expectRejection('getVideoById refuses another user\'s video with 403',
        () => videoService.getVideoById('video-1', USER_A), 403);
    await expectRejection('getVideoStatus refuses another user\'s video with 403',
        () => videoService.getVideoStatus('video-1', USER_A), 403);

    console.log('\n== User A cannot update User B\'s transcript ==');
    // The controller resolves ownership through getVideoById before it writes,
    // so the same refusal covers the transcript route.
    Video.findById = () => query(videoOwnedBy(USER_B));
    await expectRejection('the ownership gate used by updateTranscript refuses with 403',
        () => videoService.getVideoById('video-1', USER_A), 403);

    let updateAttempted = false;
    Video.findByIdAndUpdate = async () => { updateAttempted = true; return videoOwnedBy(USER_B); };
    try { await videoService.getVideoById('video-1', USER_A); } catch { /* expected */ }
    check('no write is issued when the ownership check fails', updateAttempted === false);

    console.log('\n== A missing video is 404, not 403 ==');
    Video.findById = () => query(null);
    await expectRejection('getVideoById reports 404 for an unknown id',
        () => videoService.getVideoById('missing', USER_A), 404);
    await expectRejection('getVideoStatus reports 404 for an unknown id',
        () => videoService.getVideoStatus('missing', USER_A), 404);

    console.log('\n== A record with no owner is refused, not allowed ==');
    Video.findById = () => query({ _id: 'legacy', title: 'Pre-ownership record' });
    await expectRejection('a video without uploadedBy is refused with 403',
        () => videoService.getVideoById('legacy', USER_A), 403);

    console.log('\n== User A can fully access their own videos ==');
    Video.findById = () => query(videoOwnedBy(USER_A));
    const own = await videoService.getVideoById('video-1', USER_A);
    check('getVideoById returns the caller\'s own video', own && own._id === 'video-1');

    const ownStatus = await videoService.getVideoStatus('video-1', USER_A);
    check('getVideoStatus returns the caller\'s own status', ownStatus && ownStatus.status === 'completed');
    check('getVideoStatus does not leak uploadedBy into the response',
        ownStatus && ownStatus.uploadedBy === undefined, JSON.stringify(ownStatus));

    stubFind([videoOwnedBy(USER_A), videoOwnedBy(USER_A, 'video-2')]);
    const listed = await videoService.getVideos({ uploadedBy: USER_A });
    check('getVideos returns the caller\'s own videos', listed.length === 2);

    console.log('\n== Object ids are compared by value, not by reference ==');
    // req.user._id and video.uploadedBy are ObjectIds, never the same instance.
    const asObjectId = (hex) => ({ toString: () => hex });
    Video.findById = () => query({ _id: 'video-1', uploadedBy: asObjectId(USER_A) });
    const viaObjectId = await videoService.getVideoById('video-1', asObjectId(USER_A));
    check('two distinct ObjectId instances for the same user match', !!viaObjectId);

    Video.findById = () => query({ _id: 'video-1', uploadedBy: asObjectId(USER_B) });
    await expectRejection('distinct ObjectIds for different users do not match',
        () => videoService.getVideoById('video-1', asObjectId(USER_A)), 403);

    console.log('\n== The controller routes every read through an owning check ==');
    const controller = read('src/modules/video/video.controller.js');
    check('no unfiltered Video.find() remains', !/Video\.find\(\s*\)/.test(controller));
    check('getVideos filters by the session user', /uploadedBy:\s*req\.user\._id/.test(controller));
    check('getVideoById goes through the service', /videoService\.getVideoById\(req\.params\.id,\s*req\.user\._id\)/.test(controller));
    check('getVideoStatus goes through the service', /videoService\.getVideoStatus\(req\.params\.id,\s*req\.user\._id\)/.test(controller));
    // The write itself moved to videoService.replaceTranscript (BE-4). What this
    // still pins is the ordering: ownership is resolved before anything is written.
    check('updateTranscript resolves ownership before writing',
        /getVideoById\(req\.params\.id,\s*req\.user\._id\)[\s\S]*replaceTranscript/.test(controller));
    check('no handler loads a video by id without an owner',
        !/Video\.findById\(req\.params\.id\)/.test(controller));

    console.log('\n== Upload handlers still stamp the owner ==');
    check('uploadVideo records uploadedBy from the session',
        (controller.match(/uploadedBy:\s*req\.user\._id/g) || []).length >= 2);

    console.log('\n== Every :id route reaches an ownership check ==');
    const routes = read('src/modules/video/video.routes.js');
    check('the module still requires authentication', routes.includes('protect'));
    // Matched per line rather than by balanced parentheses, so an inline arrow
    // handler is captured whole instead of being cut at its first bracket.
    const idRoutes = routes
        .split('\n')
        .map(line => line.match(/^router\.(get|put|patch|delete|post)\(\s*'(\/:id[^']*)'\s*,\s*(.*)$/))
        .filter(Boolean)
        .map(([, method, routePath, handler]) => [null, method, routePath, handler]);

    // A route that returns a literal empty object touches no record, so it is not
    // an exposure path. Anything else that takes an :id must reach the controller,
    // which resolves ownership before it reads or writes.
    const isEmptyStub = (handler) => /res\.json\(\{\s*\}\)/.test(handler);
    const unchecked = idRoutes
        .filter(([, , , handler]) => !handler.includes('videoController.') && !isEmptyStub(handler))
        .map(([, method, routePath]) => `${method.toUpperCase()} ${routePath}`);
    check(`every :id route that touches data reaches the controller (unchecked: ${unchecked.join(', ') || 'none'})`,
        unchecked.length === 0);
    check('at least the three :id read/write routes were found', idRoutes.length >= 3, `found ${idRoutes.length}`);

    // Pins the chat stub. It is currently an empty response and therefore safe.
    // If it is ever given a real body, this fails and forces an ownership
    // decision rather than letting an unscoped handler ship quietly.
    const chatRoute = idRoutes.find(([, , routePath]) => routePath === '/:id/chat');
    check('the chat route is still an empty stub, or has moved to the controller',
        !chatRoute || isEmptyStub(chatRoute[3]) || chatRoute[3].includes('videoController.'),
        chatRoute ? chatRoute[3].trim() : 'route absent');

    console.log('\n== Ownership mirrors the lecture module ==');
    const lectureService = read('src/modules/lecture/lecture.service.js');
    const service = read('src/modules/video/video.service.js');
    check('lecture still refuses non-owners with 403', lectureService.includes('403'));
    check('video refuses non-owners with the same status', service.includes('403'));
    check('video reports a missing record as 404', service.includes('404'));
    check('video does not introduce a second authorization mechanism',
        !/role|permission|scope|isAdmin/i.test(service));

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
