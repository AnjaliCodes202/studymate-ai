/**
 * Verification suite for the Phase 9A Google Classroom OAuth connection.
 *
 * WHAT IT VALIDATES
 *   That the consent URL is built correctly, that the OAuth state parameter is
 *   signed and cannot be forged, replayed after expiry, or used against another
 *   user's session, that refresh tokens are encrypted before they reach Mongo and
 *   never leave through the API, and that disconnect clears both the connection
 *   and the flag on the user.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   classroom.service.js    -> state, encryption, consent URL, persistence
 *   classroom.controller.js -> callback guards, status, disconnect
 *   classroom.validator.js  -> callback query shape
 *
 * WHEN TO RUN IT
 *   After any change to the classroom module. Needs no MongoDB: the Mongoose
 *   models are stubbed. Needs no network: the two paths that reached Google are
 *   stubbed at the OAuth2Client prototype -- see the note below the imports.
 *
 *   This header used to claim that no path called Google. It did, twice, on
 *   every run, and that was the cause of an intermittent failure in the full
 *   runner. Verified on 2026-08-24 by recording every DNS lookup and TCP connect
 *   the suite makes: none leave this machine.
 *
 * NOT COVERED (requires live Google credentials)
 *   A *successful* authorization-code exchange and token refresh. Both are
 *   exercised here only through their failure path, which is the one the
 *   controller's guards are written against. A real grant is verified by
 *   connecting a real account, not here.
 *
 *   Run from the backend directory:  node test_classroom_oauth.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import crypto from 'crypto';
import jwt from 'jsonwebtoken';

import { protect } from './src/middlewares/auth.middleware.js';
import * as classroomService from './src/modules/classroom/classroom.service.js';
import * as classroomController from './src/modules/classroom/classroom.controller.js';
import { oauthCallbackSchema } from './src/modules/classroom/classroom.validator.js';
import { ClassroomConnection } from './src/modules/classroom/classroomConnection.model.js';
import { User } from './src/modules/user/user.model.js';
import { OAuth2Client } from 'google-auth-library';

// This suite made TWO live HTTPS requests to oauth2.googleapis.com on every
// run: the revoke inside `disconnect`, and the token exchange inside
// `handleCallback`. Both answered in about 130-350ms and both were swallowed
// by error handling, so nothing looked wrong. The header below claimed no path
// called Google. It was wrong twice, and the cost was a flake -- when either
// round trip outlasted `runController`'s 15s guard the suite died mid-run.
// Recorded and fixed on 2026-08-24.
//
// Stubbed on the prototype because `disconnect` builds its own client through a
// module-local `createOAuthClient()`, which no import can reach. This is the
// same resolved module the service uses.
const revokeCalls = [];
const tokenExchanges = [];

// The second live call, and the one that outlasted the first fix. Section 16
// sends a fake authorization code and relies on Google answering with an error
// over the real internet -- measured at 134-343ms, and unbounded when the
// network is slow. With the revoke stubbed the flake simply moved here.
OAuth2Client.prototype.getToken = async (code) => {
    tokenExchanges.push(code);
    // invalid_grant is what Google returns for a code it does not recognise,
    // which is the outcome section 16 is written against.
    throw Object.assign(new Error('invalid_grant'), { code: '400' });
};

OAuth2Client.prototype.revokeToken = async (token) => {
    revokeCalls.push(token);
    // What the real endpoint returns for a token it does not recognise. The
    // service treats a revoke failure as non-fatal, so this exercises that path
    // rather than the unrealistic success one.
    throw Object.assign(new Error('Request failed with status code 400'), { code: '400' });
};

// Call-time env reads mean setting these after the imports is fine.
process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
process.env.GOOGLE_REDIRECT_URI = 'http://localhost:5000/api/v1/classroom/callback';
process.env.GOOGLE_OAUTH_STATE_SECRET = 'state-secret-for-verification';
process.env.CLASSROOM_TOKEN_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'session-secret-for-verification';

const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const USER_A = '60c72b2f9b1e8a001c8e4d11';
const USER_B = '60c72b2f9b1e8a001c8e4d22';

/**
 * Runs a controller against a fake request and waits until it actually responds.
 *
 * Resolving on a fixed number of ticks is not enough: a controller may await
 * several asynchronous steps before answering, so the suite waits for the real
 * response rather than guessing how long it takes.
 */
const CONTROLLER_TIMEOUT_MS = 15000;

const runController = (handler, req) => new Promise((resolve) => {
    const res = { redirectedTo: null, statusCode: null, body: null };
    let settled = false;
    let timer = null;

    // Settling once, and clearing the timer. Previously the timer was never
    // cleared -- every completed call left a live 15s handle -- and it
    // `reject`ed rather than resolving, so a controller that did not answer took
    // the whole process down with an unhandled rejection. The runner then
    // reported `exited 1 without reporting a failure` and the remaining
    // assertions never ran. A hang is now one named failure among many.
    const settle = (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
    };

    const done = (error) => settle({ res, error, timedOut: false });

    res.redirect = (url) => { res.redirectedTo = url; done(null); };
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (payload) => { res.body = payload; done(null); };

    timer = setTimeout(() => {
        if (settled) return;
        check(`the controller answered within ${CONTROLLER_TIMEOUT_MS}ms`, false,
            'it never responded');
        settle({ res, error: new Error('controller never responded'), timedOut: true });
    }, CONTROLLER_TIMEOUT_MS);

    handler(req, res, done);
});

// Tolerates a missing redirect so a controller that never answered produces a
// named failure downstream instead of a TypeError that takes the process with
// it. That is exactly how the flake used to lose the assertions after it.
const reasonFrom = (url) => (url ? new URL(url).searchParams.get('reason') : null);
const resultFrom = (url) => new URL(url).searchParams.get('classroom');

const main = async () => {
    console.log('\n== 1. Consent URL generation ==');
    const consentUrl = classroomService.buildConsentUrl(USER_A);
    const parsed = new URL(consentUrl);

    check('points at Google', parsed.origin === 'https://accounts.google.com', parsed.origin);
    check('uses the configured client id',
        parsed.searchParams.get('client_id') === process.env.GOOGLE_CLIENT_ID);
    check('uses the configured redirect uri',
        parsed.searchParams.get('redirect_uri') === process.env.GOOGLE_REDIRECT_URI);
    check('requests offline access so a refresh token is returned',
        parsed.searchParams.get('access_type') === 'offline');
    check('forces the consent prompt', parsed.searchParams.get('prompt') === 'consent');
    check('carries a state parameter', Boolean(parsed.searchParams.get('state')));

    const requestedScopes = (parsed.searchParams.get('scope') || '').split(' ');
    const expectedScopes = [
        'https://www.googleapis.com/auth/classroom.courses.readonly',
        'https://www.googleapis.com/auth/classroom.coursework.me.readonly',
        'https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly',
        'https://www.googleapis.com/auth/drive.readonly',
        'https://www.googleapis.com/auth/userinfo.email'
    ];
    check('requests exactly the 5 required scopes (SEC-8)',
        requestedScopes.length === 5 && expectedScopes.every(s => requestedScopes.includes(s)));
    check('the over-broad announcements scope is completely absent',
        !requestedScopes.includes('https://www.googleapis.com/auth/classroom.announcements.readonly'));
    check('requests only read-only classroom scopes',
        classroomService.CLASSROOM_SCOPES
            .filter(s => s.includes('classroom'))
            .every(s => s.endsWith('.readonly')));

    console.log('\n== 2. State is signed, bound and verifiable ==');
    const stateForA = classroomService.createOAuthState(USER_A);
    check('a fresh state verifies back to its user',
        classroomService.verifyOAuthState(stateForA) === USER_A);
    check('two states are never identical (nonce present)',
        classroomService.createOAuthState(USER_A) !== classroomService.createOAuthState(USER_A));

    // A state signed with JWT_SECRET would be accepted as a login session by
    // auth.middleware.js, so the two secrets must stay separate.
    const decodedState = jwt.decode(stateForA);
    check('state carries userId, not the id claim protect() reads',
        decodedState.userId === USER_A && decodedState.id === undefined);
    let stateIsNotASession = false;
    try {
        jwt.verify(stateForA, process.env.JWT_SECRET);
    } catch {
        stateIsNotASession = true;
    }
    check('state does not verify against JWT_SECRET', stateIsNotASession);

    console.log('\n== 3. Invalid and expired states are rejected ==');
    const badStates = [
        ['garbage', 'not-a-real-state'],
        ['empty', ''],
        ['signed with the wrong secret', jwt.sign({ userId: USER_A }, 'wrong-secret')],
        ['expired', jwt.sign({ userId: USER_A }, process.env.GOOGLE_OAUTH_STATE_SECRET, { expiresIn: -10 })],
    ];
    for (const [label, badState] of badStates) {
        let rejected = false;
        let status = null;
        try {
            classroomService.verifyOAuthState(badState);
        } catch (err) {
            rejected = true;
            status = err.statusCode;
        }
        check(`rejected state: ${label}`, rejected && status === 400, `status ${status}`);
    }

    console.log('\n== 4. Missing configuration fails loudly ==');
    const savedClientId = process.env.GOOGLE_CLIENT_ID;
    const savedStateSecret = process.env.GOOGLE_OAUTH_STATE_SECRET;
    const savedKey = process.env.CLASSROOM_TOKEN_ENCRYPTION_KEY;

    delete process.env.GOOGLE_CLIENT_ID;
    let configError = null;
    try { classroomService.buildConsentUrl(USER_A); } catch (err) { configError = err; }
    check('missing GOOGLE_CLIENT_ID -> 500', configError?.statusCode === 500, String(configError?.message));
    check('the error names the missing variable',
        String(configError?.message).includes('GOOGLE_CLIENT_ID'));
    process.env.GOOGLE_CLIENT_ID = savedClientId;

    delete process.env.GOOGLE_OAUTH_STATE_SECRET;
    configError = null;
    try { classroomService.verifyOAuthState(stateForA); } catch (err) { configError = err; }
    check('a missing state secret is a 500, not a 400 rejection',
        configError?.statusCode === 500, String(configError?.statusCode));
    process.env.GOOGLE_OAUTH_STATE_SECRET = savedStateSecret;

    process.env.CLASSROOM_TOKEN_ENCRYPTION_KEY = 'tooshort';
    configError = null;
    try { classroomService.encryptToken('x'); } catch (err) { configError = err; }
    check('a wrong-length encryption key -> 500', configError?.statusCode === 500);
    process.env.CLASSROOM_TOKEN_ENCRYPTION_KEY = savedKey;

    console.log('\n== 5. Tokens are encrypted at rest ==');
    const secretToken = '1//0gRefreshTokenFromGoogle';
    const encrypted = classroomService.encryptToken(secretToken);
    check('ciphertext does not contain the plaintext', !encrypted.includes(secretToken));
    check('round-trips back to the original',
        classroomService.decryptToken(encrypted) === secretToken);
    check('encrypting twice gives different ciphertext (random IV)',
        classroomService.encryptToken(secretToken) !== classroomService.encryptToken(secretToken));

    // GCM authenticates the ciphertext, so a tampered value must not decrypt.
    const [iv, tag, body] = encrypted.split(':');
    const flipped = body.startsWith('a') ? 'b' + body.slice(1) : 'a' + body.slice(1);
    let tamperRejected = false;
    try { classroomService.decryptToken([iv, tag, flipped].join(':')); } catch { tamperRejected = true; }
    check('a tampered ciphertext is rejected', tamperRejected);
    let malformedRejected = false;
    try { classroomService.decryptToken('not-encrypted'); } catch { malformedRejected = true; }
    check('a malformed stored value is rejected', malformedRejected);

    console.log('\n== 6. Persistence stores ciphertext, never plaintext ==');
    const upserts = [];
    const userUpdates = [];
    ClassroomConnection.findOneAndUpdate = async (filter, update) => {
        upserts.push({ filter, update });
        return update;
    };
    User.findByIdAndUpdate = async (id, update) => {
        userUpdates.push({ id, update });
        return update;
    };

    await classroomService.saveConnection(
        USER_A,
        { refresh_token: secretToken, access_token: 'ya29.access', expiry_date: Date.now() + 3600_000 },
        { googleUserId: 'g-1', googleEmail: 'student@school.edu', scopes: classroomService.CLASSROOM_SCOPES }
    );

    const stored = upserts[0].update;
    check('the connection is keyed on userId', String(upserts[0].filter.userId) === USER_A);
    check('the refresh token is stored encrypted',
        stored.refreshTokenEncrypted && !stored.refreshTokenEncrypted.includes(secretToken));
    check('the access token is stored encrypted',
        stored.accessTokenEncrypted && !stored.accessTokenEncrypted.includes('ya29.access'));
    check('no plaintext token field is written',
        stored.refreshToken === undefined && stored.accessToken === undefined);
    check('the stored refresh token decrypts back',
        classroomService.decryptToken(stored.refreshTokenEncrypted) === secretToken);
    check('the google account email is recorded', stored.googleEmail === 'student@school.edu');

    console.log('\n== 7. A connection without a refresh token is refused ==');
    let noRefreshError = null;
    try {
        await classroomService.saveConnection(USER_A, { access_token: 'ya29.only' }, { googleEmail: 'x@y.z' });
    } catch (err) { noRefreshError = err; }
    check('missing refresh_token -> 400', noRefreshError?.statusCode === 400, String(noRefreshError?.statusCode));

    console.log('\n== 8. Connecting twice updates, never duplicates ==');
    upserts.length = 0;
    for (let i = 0; i < 2; i += 1) {
        await classroomService.saveConnection(
            USER_A,
            { refresh_token: `refresh-${i}`, access_token: `access-${i}`, expiry_date: Date.now() + 3600_000 },
            { googleUserId: 'g-1', googleEmail: 'student@school.edu', scopes: [] }
        );
    }
    check('both connects used an upsert', upserts.every(u => u.filter.userId && u.update.userId));
    check('both connects targeted the same user document',
        String(upserts[0].filter.userId) === String(upserts[1].filter.userId));
    check('the second connect stored the newer refresh token',
        classroomService.decryptToken(upserts[1].update.refreshTokenEncrypted) === 'refresh-1');
    check('scopes fall back to the declared set when Google returns none',
        upserts[1].update.scopes === classroomService.CLASSROOM_SCOPES);

    console.log('\n== 9. Status returns safe metadata only ==');
    ClassroomConnection.findOne = async () => null;
    let statusRun = await runController(classroomController.getStatus, { user: { _id: USER_A } });
    check('no connection -> connected:false', statusRun.res.body?.data?.connected === false);
    check('no connection is still a 200', statusRun.res.statusCode === 200);

    ClassroomConnection.findOne = async () => ({
        googleEmail: 'student@school.edu',
        connectedAt: new Date('2026-01-01'),
        scopes: classroomService.CLASSROOM_SCOPES,
        refreshTokenEncrypted: encrypted,
        accessTokenEncrypted: encrypted
    });
    statusRun = await runController(classroomController.getStatus, { user: { _id: USER_A } });
    const statusBody = JSON.stringify(statusRun.res.body);
    check('connected -> connected:true', statusRun.res.body?.data?.connected === true);
    check('the google email is exposed', statusRun.res.body?.data?.googleEmail === 'student@school.edu');
    check('no refresh token is exposed', !statusBody.includes('refreshToken'));
    check('no access token is exposed', !statusBody.includes('accessToken'));
    check('no ciphertext leaks either', !statusBody.includes(encrypted));

    console.log('\n== 10. The callback rejects every bad approach ==');
    const callbackCases = [
        ['consent declined', { error: 'access_denied', state: stateForA }, 'access_denied'],
        ['no code', { state: stateForA }, 'missing_code_or_state'],
        ['no state', { code: 'auth-code' }, 'missing_code_or_state'],
        ['garbage state', { code: 'auth-code', state: 'nonsense' }, 'invalid_state'],
        ['expired state', {
            code: 'auth-code',
            state: jwt.sign({ userId: USER_A }, process.env.GOOGLE_OAUTH_STATE_SECRET, { expiresIn: -10 })
        }, 'invalid_state'],
        ['state forged with JWT_SECRET', {
            code: 'auth-code', state: jwt.sign({ userId: USER_A }, process.env.JWT_SECRET)
        }, 'invalid_state'],
    ];

    for (const [label, query, expectedReason] of callbackCases) {
        const run = await runController(classroomController.handleCallback, { query, user: { _id: USER_A } });
        const url = run.res.redirectedTo;
        check(`callback rejected: ${label}`,
            Boolean(url) && resultFrom(url) === 'error' && reasonFrom(url) === expectedReason,
            url ? reasonFrom(url) : 'no redirect');
    }

    console.log('\n== 11. A state cannot be used against another user\'s session ==');
    const crossUser = await runController(
        classroomController.handleCallback,
        { query: { code: 'auth-code', state: classroomService.createOAuthState(USER_A) }, user: { _id: USER_B } }
    );
    check('userA\'s state on userB\'s session is refused',
        resultFrom(crossUser.res.redirectedTo) === 'error'
        && reasonFrom(crossUser.res.redirectedTo) === 'state_mismatch',
        reasonFrom(crossUser.res.redirectedTo || 'http://x/?reason=none'));
    check('every callback failure redirects to the app, never raw JSON',
        crossUser.res.redirectedTo.startsWith(process.env.FRONTEND_URL));

    console.log('\n== 12. Disconnect clears both sides ==');
    let deleted = null;
    userUpdates.length = 0;
    ClassroomConnection.findOne = () => ({
        select: async () => ({ userId: USER_A, refreshTokenEncrypted: encrypted })
    });
    ClassroomConnection.deleteOne = async (filter) => { deleted = filter; return { deletedCount: 1 }; };

    revokeCalls.length = 0;
    const disconnectRun = await runController(classroomController.disconnect, { user: { _id: USER_A } });
    check('disconnect returns 200', disconnectRun.res.statusCode === 200);
    // Previously unasserted: the suite made this call for real and checked
    // nothing about it. Disconnect must ask Google to drop the grant, and must
    // send the decrypted token rather than the ciphertext it holds.
    check('disconnect asks Google to revoke the grant', revokeCalls.length === 1,
        revokeCalls.length + ' calls');
    check('it sends the decrypted refresh token, not the stored ciphertext',
        revokeCalls[0] === secretToken, String(revokeCalls[0]).slice(0, 24));
    check('a failed revoke does not stop the disconnect',
        disconnectRun.res.body?.data?.connected === false);
    check('disconnect reports connected:false', disconnectRun.res.body?.data?.connected === false);
    check('the connection document is deleted', String(deleted?.userId) === USER_A);

    ClassroomConnection.findOne = () => ({ select: async () => null });
    const missingRun = await runController(classroomController.disconnect, { user: { _id: USER_A } });
    check('disconnecting when not connected -> 404', missingRun.error?.statusCode === 404,
        String(missingRun.error?.statusCode));

    console.log('\n== 13. Callback query validation ==');
    const shapeCases = [
        ['code + state', { code: 'c', state: 's' }, true],
        ['error + state', { error: 'access_denied', state: 's' }, true],
        ['empty query', {}, true],
        ['repeated code (array)', { code: ['a', 'b'], state: 's' }, false],
        ['empty string code', { code: '', state: 's' }, false],
    ];
    for (const [label, query, shouldPass] of shapeCases) {
        const result = oauthCallbackSchema.safeParse({ body: {}, query, params: {} });
        check(`query shape ${shouldPass ? 'accepted' : 'rejected'}: ${label}`, result.success === shouldPass);
    }

    console.log('\n== 14. Every classroom route requires a session ==');
    const routeSource = await import('fs').then(fs =>
        fs.readFileSync('./src/modules/classroom/classroom.routes.js', 'utf8'));
    check('the module applies protect', routeSource.includes('router.use(protect)'));
    check('the callback is not exempted from protect', !/callback[\s\S]*?exempt/i.test(routeSource));
    check('auth-url, callback, status and disconnect are all registered',
        ['auth-url', 'callback', 'status', 'disconnect'].every(r => routeSource.includes(r)));

    console.log('\n== 15. No secret is hardcoded in the module ==');
    const fs = await import('fs');
    const serviceSource = fs.readFileSync('./src/modules/classroom/classroom.service.js', 'utf8');
    check('client id comes from the environment', serviceSource.includes("readRequiredEnv('GOOGLE_CLIENT_ID')"));
    check('client secret comes from the environment', serviceSource.includes("readRequiredEnv('GOOGLE_CLIENT_SECRET')"));
    check('no googleusercontent client id is embedded', !serviceSource.includes('.apps.googleusercontent.com'));
    check('the state secret is not JWT_SECRET', !serviceSource.includes("readRequiredEnv('JWT_SECRET')"));

    console.log('\n== 16. The real session -> callback chain ==');
    // Runs the actual `protect` middleware over a cookie request, exactly as the
    // callback receives it after Google redirects the browser back, then feeds
    // the resulting req into the callback.
    User.findById = async (id) => ({ _id: id, id, name: 'Test', email: 't@school.edu' });

    const sessionCookie = jwt.sign({ id: USER_A }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const callbackReq = { cookies: { accessToken: sessionCookie }, headers: {}, query: {} };
    const protectError = await new Promise((resolve) => {
        protect(callbackReq, {}, (err) => resolve(err));
    });

    check('protect accepts the cookie the browser sends to /callback', !protectError,
        protectError?.message);
    check('protect populates req.user from that cookie',
        String(callbackReq.user?._id) === USER_A, String(callbackReq.user?._id));

    // Same request object, now carrying a state minted for that same user.
    callbackReq.query = { code: 'auth-code', state: classroomService.createOAuthState(USER_A) };
    tokenExchanges.length = 0;
    const chained = await runController(classroomController.handleCallback, callbackReq);
    check('the callback reached the token exchange', tokenExchanges.length === 1,
        tokenExchanges.length + ' exchanges');
    check('it exchanged the code it was given', tokenExchanges[0] === 'auth-code',
        String(tokenExchanges[0]));
    const chainedReason = reasonFrom(chained.res.redirectedTo);

    // The code is fake, so the Google exchange fails. What matters is that it got
    // *past* every session and state guard to reach the exchange at all.
    check('session and state guards both pass, reaching the token exchange',
        chainedReason === 'connect_failed', chainedReason);
    check('it did not fail on state validation', chainedReason !== 'invalid_state');
    check('it did not fail on session binding', chainedReason !== 'state_mismatch');

    console.log('\n== 17. The callback depends on the session cookie surviving Google\'s redirect ==');
    // Google returns the user by top-level GET navigation, which is cross-site.
    // A SameSite=Lax cookie is still sent on that navigation; a SameSite=Strict
    // cookie is not, and the callback would 401 for every user. This guards that.
    const authControllerSource = fs.readFileSync('./src/modules/auth/auth.controller.js', 'utf8');
    check('the session cookie is not SameSite=Strict', !/sameSite:\s*'strict'/i.test(authControllerSource));
    check('the session cookie sets an explicit sameSite', /sameSite:/.test(authControllerSource));
    check('production uses sameSite none (cross-site redirect back from Google)',
        /'none'/.test(authControllerSource));
    check('the callback route is registered as a GET (a redirect target, not a POST)',
        /router\.get\('\/callback'/.test(routeSource));

    console.log('\n== 18. Encryption implementation review ==');
    check('AES-256-GCM is the algorithm', serviceSource.includes("'aes-256-gcm'"));
    check('the IV is randomly generated per encryption',
        serviceSource.includes('crypto.randomBytes(12)'));
    check('the GCM authentication tag is stored', serviceSource.includes('cipher.getAuthTag()'));
    check('the authentication tag is checked on decrypt', serviceSource.includes('setAuthTag'));
    check('the key length is validated', serviceSource.includes('ENCRYPTION_KEY_BYTES'));

    // No log line may interpolate a token value.
    const logLines = serviceSource.split('\n').filter(line => line.includes('logger.'));
    check(`no log line contains a token value (${logLines.length} log lines checked)`,
        !logLines.some(line => /\$\{[^}]*(refresh_token|access_token|refreshTokenEncrypted|accessTokenEncrypted|decryptToken)/.test(line)),
        logLines.filter(l => /token/i.test(l)).join(' | '));
    check('decryptToken output is never passed to a logger',
        !/logger\.[a-z]+\([^)]*decryptToken/.test(serviceSource));

    const modelSource = fs.readFileSync('./src/modules/classroom/classroomConnection.model.js', 'utf8');
    check('the stored refresh token field is select:false',
        /refreshTokenEncrypted:[\s\S]*?select:\s*false/.test(modelSource));
    check('the stored access token field is select:false',
        /accessTokenEncrypted:[\s\S]*?select:\s*false/.test(modelSource));
    check('the model defines no plaintext token field',
        !/\brefreshToken:\s*\{/.test(modelSource) && !/\baccessToken:\s*\{/.test(modelSource));

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

// Reports rather than dying. `main()` was invoked bare, so anything it threw
// became an unhandled rejection: the process exited 1 with a raw stack, the
// runner said "exited 1 without reporting a failure", and every assertion after
// the throw was lost.
main().catch((error) => {
    console.log(`  FAIL  the suite ran to completion  [${error.message}]`);
    console.log('='.repeat(60));
    console.log(`RESULT: ${FAILS.length + 1} FAILED (suite threw): ${error.message}`);
    process.exit(1);
});
