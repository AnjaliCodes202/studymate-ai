/**
 * Verification suite for video chat scoping (technical debt AI-1, plumbing half).
 *
 * WHAT IT VALIDATES
 *   That video chat names its scope explicitly. Video transcript chunks are indexed
 *   with lecture_id set to the video's own id, because chat scopes a conversation by
 *   whatever id sits in its route and the video sidebar puts a video id there. That
 *   works, but it means the only way to ask for video content was to call it a
 *   lecture. The AI service now accepts a canonical videoId filter; this suite
 *   proves the application actually sends it, and that lecture chat is untouched.
 *
 *   lectureId is still sent alongside videoId, never instead of it: that is what
 *   already-indexed chunks match on, so nothing has to be re-indexed.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   modules/chat/chat.controller.js -> streamChat reads videoId from the body
 *   modules/chat/chat.service.js    -> handleChatStream forwards it, optionally
 *   the payload contract with ai-service POST /api/v1/chat/stream
 *
 * WHEN TO RUN IT
 *   After any change to the chat module or the video chat sidebar. Needs no
 *   MongoDB and no AI service: the Conversation model and the axios adapter are
 *   both stubbed.
 *
 *   Run from the backend directory:  node test_chat_video_scope.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { EventEmitter } from 'events';

import aiClient from './src/services/ai/ai.client.js';

// SEC-10: the shared client now presents the gateway's service token on every
// request and refuses to call the AI service without one. A test-only value is
// set here so this suite depends on no developer's .env.
process.env.AI_SERVICE_TOKEN = 'test-service-token-' + Math.random().toString(16).slice(2);

import { Lecture } from './src/modules/lecture/lecture.model.js';
import { Video } from './src/modules/video/video.model.js';
import Conversation from './src/modules/chat/chat.model.js';
import * as chatService from './src/modules/chat/chat.service.js';
import { streamChat } from './src/modules/chat/chat.controller.js';
import { User } from './src/modules/user/user.model.js';
User.recordActivity = async () => {};

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const read = (relativePath) => fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');

const USER = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const LECTURE_ID = 'lecture-1';
const VIDEO_ID = 'video-1';

let sent = [];   // payloads posted to the AI service

// Stands in for the Mongoose document. Only what handleChatStream touches.
const conversation = () => ({
    _id: 'conversation-1',
    messages: [],
    save: async () => {}
});

// Awaitable and chainable via .select(), matching how ownership.js queries.
const query = (doc) => ({
    select: () => Promise.resolve(doc),
    then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject)
});

const installStubs = () => {
    sent = [];
    Conversation.findOne = async () => conversation();
    Conversation.create = async () => conversation();

    // SEC-9: streamChat resolves the route id's owner before opening a
    // conversation, so both models must answer here or every request is refused
    // before it reaches the AI service. Both ids belong to USER; scoping, not
    // ownership, is what this suite is about — see test_chat_ownership.js.
    Lecture.findById = (id) => query(id === LECTURE_ID ? { _id: id, uploadedBy: USER } : null);
    Video.findById = (id) => query(id === VIDEO_ID ? { _id: id, uploadedBy: USER } : null);

    // Intercepts at the adapter so the real call path still runs.
    //
    // BE-2 moved chat's transport from bare axios onto the shared AI client, so
    // the interception moved with it. Stubbing `axios` here would now capture
    // nothing and the request would leave the process — which is exactly how
    // this suite failed when BE-2 landed, and why it is repointed rather than
    // relaxed. Every assertion below is unchanged.
    aiClient.defaults.adapter = async (config) => {
        const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
        sent.push({ url: config.url, body });

        const stream = new EventEmitter();
        // Emitted once the caller has attached its listeners.
        setImmediate(() => {
            stream.emit('data', Buffer.from('data: {"type":"token","content":"hi"}\n\n'));
            stream.emit('end');
        });
        return { data: stream, status: 200, statusText: 'OK', headers: {}, config };
    };
};

// Resolves when the service has finished writing the SSE response.
const runStream = (body) => new Promise((resolve, reject) => {
    const res = {
        headers: {},
        written: [],
        setHeader(key, value) { this.headers[key] = value; },
        write(chunk) { this.written.push(chunk.toString()); },
        end() { resolve(this); },
        status() { return this; },
        json(payload) { reject(new Error(`unexpected json response: ${JSON.stringify(payload)}`)); }
    };
    const req = { params: { lectureId: body.routeId }, body, user: { _id: USER }, log: { error: () => {} } };
    streamChat(req, res).catch(reject);
});

const filtersOf = (index = 0) => sent[index]?.body?.filters || {};

const main = async () => {
    console.log('\n== Video chat now sends videoId ==');
    installStubs();
    await runStream({ routeId: VIDEO_ID, message: 'what was said at 3:20?', videoId: VIDEO_ID });

    check('the AI service was called once', sent.length === 1, `${sent.length} calls`);
    check('the request reaches the chat stream route',
        sent[0] && /\/api\/v1\/chat\/stream$/.test(sent[0].url), sent[0]?.url);
    check('videoId is forwarded', filtersOf().videoId === VIDEO_ID, JSON.stringify(filtersOf()));
    check('lectureId is still sent alongside it, not replaced',
        filtersOf().lectureId === VIDEO_ID, JSON.stringify(filtersOf()));
    check('the request stays user-scoped', filtersOf().userId === USER);
    check('the session is still keyed on the conversation',
        sent[0] && sent[0].body.sessionId === 'conversation-1');

    console.log('\n== Lecture chat is unchanged ==');
    installStubs();
    await runStream({ routeId: LECTURE_ID, message: 'summarise chapter 2' });

    check('lecture chat sends exactly the filters it always did',
        JSON.stringify(filtersOf()) === JSON.stringify({ userId: USER, lectureId: LECTURE_ID }),
        JSON.stringify(filtersOf()));
    check('no videoId key is added for lecture chat', !('videoId' in filtersOf()));
    check('lecture chat still streams a response', sent.length === 1);

    console.log('\n== A legacy request without videoId still works ==');
    installStubs();
    // An older frontend build posts only { message }; the id lives in the route.
    await runStream({ routeId: VIDEO_ID, message: 'still works?' });
    check('the call still succeeds', sent.length === 1);
    check('it falls back to lecture scope, exactly as before',
        JSON.stringify(filtersOf()) === JSON.stringify({ userId: USER, lectureId: VIDEO_ID }),
        JSON.stringify(filtersOf()));
    check('an absent videoId is omitted, not sent as null',
        !('videoId' in filtersOf()), JSON.stringify(filtersOf()));

    console.log('\n== An empty videoId is treated as absent ==');
    for (const [label, value] of [['empty string', ''], ['null', null], ['undefined', undefined]]) {
        installStubs();
        await runStream({ routeId: VIDEO_ID, message: 'q', videoId: value });
        check(`videoId as ${label} is omitted`, !('videoId' in filtersOf()), JSON.stringify(filtersOf()));
    }

    console.log('\n== Ids are sent as strings ==');
    installStubs();
    const asObjectId = (hex) => ({ toString: () => hex });
    await chatService.handleChatStream(
        asObjectId(VIDEO_ID), asObjectId(USER), 'q',
        { setHeader() {}, write() {}, end() {}, },
        asObjectId(VIDEO_ID)
    );
    await new Promise(resolve => setImmediate(resolve));
    check('an ObjectId videoId is stringified',
        filtersOf().videoId === VIDEO_ID, JSON.stringify(filtersOf()));
    check('an ObjectId lectureId is stringified', filtersOf().lectureId === VIDEO_ID);

    console.log('\n== The public API did not change ==');
    const routes = read('src/modules/chat/chat.routes.js');
    const controller = read('src/modules/chat/chat.controller.js');
    const service = read('src/modules/chat/chat.service.js');

    check('the stream route still takes :lectureId', /'\/:lectureId\/stream'/.test(routes));
    const routeDefs = routes.match(/^router\.(get|post|put|patch|delete)\(/gm) || [];
    check('no new chat route was added', routeDefs.length === 2, `${routeDefs.length}: ${routeDefs.join(' ')}`);
    check('the chat module still requires authentication', /router\.use\(protect\)/.test(routes));
    check('handleChatStream keeps its original argument order',
        /handleChatStream = async \(lectureId, userId, messageContent, res, videoId = null\)/.test(service));
    check('videoId is optional, so a four-argument caller still works',
        /videoId = null/.test(service));
    check('the controller reads videoId from the body, not a new route param',
        /const \{ message, videoId \} = req\.body/.test(controller));

    console.log('\n== lecture_id support was not removed ==');
    check('the payload still always carries lectureId',
        /lectureId: lectureId\.toString\(\)/.test(service));
    check('videoId is added conditionally, never swapped in',
        /if \(videoId\)[\s\S]{0,80}filters\.videoId/.test(service));

    console.log('\n== The video sidebar sends the id it already had ==');
    const sidebar = read('../frontend/src/features/video/components/VideoChatSidebar.jsx');
    const lectureChatClient = read('../frontend/src/services/chat.service.js');
    
    check('the sidebar posts videoId in the body', /\{ videoId \}/.test(sidebar) || /videoId: videoId/.test(sidebar));
    check('the sidebar still posts to the existing route',
        /\$\{API_URL\}\/chat\/\$\{lectureId\}\/stream/.test(lectureChatClient));
    check('the sidebar takes its origin from configuration',
        /from '.*apiConfig\.js'/.test(lectureChatClient), 'the origin is hardcoded again');

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
