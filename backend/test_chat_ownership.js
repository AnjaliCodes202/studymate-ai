/**
 * Verification suite for chat ownership enforcement (technical debt SEC-9).
 *
 * WHAT IT VALIDATES
 *   That a conversation can only be opened, created or read against material the
 *   requester owns.
 *
 *   Before SEC-9 both chat routes applied `protect` and nothing else. Any signed-in
 *   user naming another student's lecture id got a conversation record created and
 *   returned for it. Retrieval stayed user-scoped — the AI service receives the
 *   requester as a filter and fails closed without one — so no lecture *content*
 *   leaked. What was unguarded was the conversation record itself, which is why
 *   this suite asserts on whether the conversation is ever reached, not on
 *   retrieval.
 *
 *   This is the one route family SEC-3 did not cover.
 *
 * HOW IT IS ASSERTED
 *   Behaviourally. The Lecture, Video and Conversation models are stubbed and the
 *   real handlers are invoked, so a refusal is observed as "no conversation was
 *   read or created" rather than as a string found in the source. Every assertion
 *   here would survive the comments being rewritten (see TEST-5).
 *
 *   The `:lectureId` slot is overloaded: video chat posts a *video* id into it
 *   (see AI-1), and the history route sends no body at all, so the id must resolve
 *   as either a lecture or a video. Both are covered, because resolving only as a
 *   lecture would fail closed on the rightful owner of a video.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   modules/chat/chat.controller.js -> getHistory, streamChat
 *   utils/ownership.js              -> isOwnedBy, resolveMaterialOwner
 *
 * WHEN TO RUN IT
 *   After any change to the chat module or to the ownership helper. Needs no
 *   MongoDB, no Redis and no AI service: every model is stubbed and no allowed
 *   path is driven far enough to require one.
 *
 *   Run from the backend directory:  node test_chat_ownership.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import { Lecture } from './src/modules/lecture/lecture.model.js';
import { Video } from './src/modules/video/video.model.js';
import Conversation from './src/modules/chat/chat.model.js';
import { getHistory, streamChat } from './src/modules/chat/chat.controller.js';
import { User } from './src/modules/user/user.model.js';
User.recordActivity = async () => {};

const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const USER_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const USER_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';

const LECTURE_A = 'lecture-owned-by-a';
const LECTURE_B = 'lecture-owned-by-b';
const VIDEO_A = 'video-owned-by-a';
const VIDEO_B = 'video-owned-by-b';
const LECTURE_ORPHAN = 'lecture-with-no-owner';
const UNKNOWN = 'no-such-record-anywhere';

// Awaitable and chainable via .select(), so one stub serves both call shapes.
const query = (doc) => ({
    select: () => Promise.resolve(doc),
    then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject)
});

// What the conversation layer did. This is the record SEC-9 leaves unguarded, so
// "was it touched" is the property every refusal assertion below rests on.
let conversationReads = 0;
let conversationCreates = 0;
let lastConversationQuery = null;

const installStubs = () => {
    conversationReads = 0;
    conversationCreates = 0;
    lastConversationQuery = null;

    const lectures = {
        [LECTURE_A]: { _id: LECTURE_A, uploadedBy: USER_A },
        [LECTURE_B]: { _id: LECTURE_B, uploadedBy: USER_B },
        // Predates the uploadedBy field. Resolvable as a record, not as an owner.
        [LECTURE_ORPHAN]: { _id: LECTURE_ORPHAN }
    };
    const videos = {
        [VIDEO_A]: { _id: VIDEO_A, uploadedBy: USER_A },
        [VIDEO_B]: { _id: VIDEO_B, uploadedBy: USER_B }
    };

    Lecture.findById = (id) => query(lectures[id] || null);
    Video.findById = (id) => query(videos[id] || null);

    Conversation.findOne = async (filter) => {
        conversationReads += 1;
        lastConversationQuery = filter;
        return {
            _id: 'conversation-1',
            lectureId: filter.lectureId,
            userId: filter.userId,
            messages: [],
            save: async () => {}
        };
    };
    Conversation.create = async (doc) => {
        conversationCreates += 1;
        lastConversationQuery = doc;
        return { _id: 'conversation-1', ...doc, save: async () => {} };
    };
};

// Resolves on whichever the handler reaches first: a JSON response or the stream
// being ended. Never rejects on an expected downstream failure.
const run = (handler, { params = {}, body = {}, userId = USER_A } = {}) =>
    new Promise((resolve, reject) => {
        const res = {
            statusCode: null,
            headersSent: false,
            status(code) { this.statusCode = code; return this; },
            json(payload) { resolve({ statusCode: this.statusCode, body: payload }); return this; },
            setHeader() { return this; },
            write() { return true; },
            end() { resolve({ statusCode: this.statusCode, body: null, error: null }); return this; }
        };
        const req = {
            params,
            body,
            user: { _id: userId },
            log: { error: () => {}, info: () => {}, warn: () => {} }
        };
        // BE-3 routed these handlers' known failures through `next(AppError)`
        // instead of writing the response themselves, so the harness has to
        // supply a `next` the way Express does. The refusals asserted below are
        // unchanged — 403 and 400 as before — they now arrive as an error rather
        // than as a body, which is what `statusOf`/`messageOf` normalize.
        const next = (error) => resolve({ statusCode: res.statusCode, body: null, error });
        Promise.resolve(handler(req, res, next)).catch(reject);
    });

/** The status a caller would see, whether written directly or raised. */
const statusOf = (result) => (result.error ? result.error.statusCode : result.statusCode);
/** The message a caller would see, from either delivery path. */
const messageOf = (result) => (result.error ? result.error.message : result.body?.message);

const FORBIDDEN = 403;

console.log('\nSEC-9 — chat ownership enforcement\n');

// ---------------------------------------------------------------------------
console.log('1. A caller cannot read another user\'s conversation');

installStubs();
let result = await run(getHistory, { params: { lectureId: LECTURE_B }, userId: USER_A });

check('history on another user\'s lecture is refused', statusOf(result) === FORBIDDEN, `status ${statusOf(result)}`);
check('the refusal does not return a conversation', !result.body?.data);
check('the refusal is raised as an operational error',
    result.error?.isOperational === true && result.error?.statusCode === FORBIDDEN);
check('no conversation was read for it', conversationReads === 0, `${conversationReads} reads`);
check('no conversation was created for it', conversationCreates === 0, `${conversationCreates} creates`);

installStubs();
result = await run(getHistory, { params: { lectureId: VIDEO_B }, userId: USER_A });
check('history on another user\'s video is refused', statusOf(result) === FORBIDDEN, `status ${statusOf(result)}`);
check('no conversation was created for another user\'s video', conversationCreates === 0);

// ---------------------------------------------------------------------------
console.log('\n2. A caller cannot open a stream on another user\'s material');

installStubs();
result = await run(streamChat, {
    params: { lectureId: LECTURE_B },
    body: { message: 'summarise this' },
    userId: USER_A
});

check('stream on another user\'s lecture is refused', statusOf(result) === FORBIDDEN, `status ${statusOf(result)}`);
check('no conversation was read for it', conversationReads === 0, `${conversationReads} reads`);
check('no conversation was created for it', conversationCreates === 0, `${conversationCreates} creates`);
check('the message was never appended', lastConversationQuery === null);

installStubs();
result = await run(streamChat, {
    params: { lectureId: VIDEO_B },
    body: { message: 'summarise this', videoId: VIDEO_B },
    userId: USER_A
});
check('stream on another user\'s video is refused', statusOf(result) === FORBIDDEN, `status ${statusOf(result)}`);
check('no conversation was opened for another user\'s video', conversationReads + conversationCreates === 0);

// ---------------------------------------------------------------------------
console.log('\n3. A caller reaches their own material');

installStubs();
result = await run(getHistory, { params: { lectureId: LECTURE_A }, userId: USER_A });

check('history on an owned lecture succeeds', statusOf(result) === 200, `status ${statusOf(result)}`);
check('the conversation is returned', !!result.body?.data);
check('the response reports success', result.body?.success === true);
check('the conversation layer was reached', conversationReads === 1, `${conversationReads} reads`);
check('the conversation is keyed to the requester', lastConversationQuery?.userId === USER_A);
check('the conversation is keyed to the lecture', lastConversationQuery?.lectureId === LECTURE_A);

installStubs();
result = await run(getHistory, { params: { lectureId: VIDEO_A }, userId: USER_A });
check('history on an owned video succeeds', statusOf(result) === 200, `status ${statusOf(result)}`);
check('the owner of a video is not locked out by the lecture lookup', conversationReads === 1);

// ---------------------------------------------------------------------------
console.log('\n4. An unknown id is refused rather than opened');

installStubs();
result = await run(getHistory, { params: { lectureId: UNKNOWN }, userId: USER_A });

check('history on an unknown id is refused', statusOf(result) === FORBIDDEN, `status ${statusOf(result)}`);
check('no conversation was created for an unknown id', conversationCreates === 0, `${conversationCreates} creates`);
check('no conversation was read for an unknown id', conversationReads === 0);

installStubs();
result = await run(streamChat, {
    params: { lectureId: UNKNOWN },
    body: { message: 'hello' },
    userId: USER_A
});
check('stream on an unknown id is refused', statusOf(result) === FORBIDDEN, `status ${statusOf(result)}`);
check('an unknown id is refused with the same status as an unowned one', statusOf(result) === FORBIDDEN);

// ---------------------------------------------------------------------------
console.log('\n5. An unresolvable owner fails closed');

installStubs();
result = await run(getHistory, { params: { lectureId: LECTURE_ORPHAN }, userId: USER_A });

check('a lecture with no uploadedBy is refused', statusOf(result) === FORBIDDEN, `status ${statusOf(result)}`);
check('a missing owner is not read as public', conversationCreates === 0, `${conversationCreates} creates`);

installStubs();
result = await run(streamChat, {
    params: { lectureId: LECTURE_ORPHAN },
    body: { message: 'hello' },
    userId: USER_A
});
check('a stream on an ownerless lecture is refused', statusOf(result) === FORBIDDEN, `status ${statusOf(result)}`);
check('no conversation was opened for an ownerless lecture', conversationReads + conversationCreates === 0);

// A record existing is not the same as a record being owned. Both users are
// refused, so the orphan is unreachable rather than reachable by whoever asks.
installStubs();
result = await run(getHistory, { params: { lectureId: LECTURE_ORPHAN }, userId: USER_B });
check('an ownerless lecture is refused to every caller', statusOf(result) === FORBIDDEN);

// ---------------------------------------------------------------------------
console.log('\n6. Existing behaviour is preserved');

installStubs();
result = await run(streamChat, { params: { lectureId: LECTURE_A }, body: {}, userId: USER_A });

check('a missing message on an owned lecture is still 400', statusOf(result) === 400, `status ${statusOf(result)}`);
// API-2 moved chat's JSON error text from `error` to `message`; the text and the
// 400 are unchanged. Before that, this string never reached the user — every
// frontend error path reads `response.data.message`.
check('the missing-message error is unchanged', messageOf(result) === 'Message is required');
check('no conversation is opened when the message is missing', conversationReads + conversationCreates === 0);

installStubs();
result = await run(getHistory, { params: { lectureId: LECTURE_A }, userId: USER_A });
check('the history response shape is unchanged', result.body?.success === true && 'data' in (result.body || {}));

// The owner of a lecture still gets past the guard and into the service, which is
// what would break if the check resolved only videos or refused on any miss.
installStubs();
result = await run(streamChat, {
    params: { lectureId: LECTURE_A },
    body: { message: 'explain chapter two' },
    userId: USER_A
});
check('an owned stream is not refused', statusOf(result) !== FORBIDDEN, `status ${statusOf(result)}`);
check('an owned stream reaches the conversation layer', conversationReads === 1, `${conversationReads} reads`);

installStubs();
result = await run(streamChat, {
    params: { lectureId: VIDEO_A },
    body: { message: 'explain this clip', videoId: VIDEO_A },
    userId: USER_A
});
check('an owned video stream is not refused', statusOf(result) !== FORBIDDEN, `status ${statusOf(result)}`);
check('an owned video stream reaches the conversation layer', conversationReads === 1, `${conversationReads} reads`);

// ---------------------------------------------------------------------------
console.log('\n7. Ownership comes from the session, not the request');

installStubs();
result = await run(streamChat, {
    params: { lectureId: LECTURE_B },
    // Everything a caller controls, pointed at material they do own.
    body: { message: 'hello', videoId: VIDEO_A, userId: USER_A, uploadedBy: USER_A },
    userId: USER_A
});

check('a body videoId cannot widen the scope', statusOf(result) === FORBIDDEN, `status ${statusOf(result)}`);
check('a body userId cannot widen the scope', conversationCreates === 0);
check('no conversation was opened from client-supplied ownership', conversationReads === 0);

// The same lecture, requested by the user who actually owns it, succeeds — so the
// refusal above is about the requester and not about the lecture being unreadable.
installStubs();
result = await run(getHistory, { params: { lectureId: LECTURE_B }, userId: USER_B });
check('the rightful owner of that same lecture is allowed', statusOf(result) === 200, `status ${statusOf(result)}`);
check('the rightful owner reaches the conversation layer', conversationReads === 1);

installStubs();
result = await run(getHistory, { params: { lectureId: LECTURE_A }, userId: USER_B });
check('ownership is not symmetric', statusOf(result) === FORBIDDEN, `status ${statusOf(result)}`);

// ---------------------------------------------------------------------------
console.log('\n8. The guard runs before any work');

installStubs();
await run(streamChat, {
    params: { lectureId: LECTURE_B },
    body: { message: 'x'.repeat(5000) },
    userId: USER_A
});
check('a large refused body still opens no conversation', conversationReads + conversationCreates === 0);

installStubs();
result = await run(streamChat, { params: { lectureId: LECTURE_B }, body: {}, userId: USER_A });
check('an unowned lecture is refused before the message is validated', statusOf(result) === FORBIDDEN, `status ${statusOf(result)}`);

// ---------------------------------------------------------------------------
console.log('');
if (FAILS.length) {
    console.log(`FAILED — ${FAILS.length} assertion(s):`);
    FAILS.forEach((f) => console.log(`  - ${f}`));
    process.exit(1);
}
console.log('All assertions passed.');
process.exit(0);
