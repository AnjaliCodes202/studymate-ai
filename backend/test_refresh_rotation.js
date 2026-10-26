/**
 * Verification suite for refresh token rotation (technical debt SEC-5).
 *
 * WHAT IT VALIDATES
 *   That a refresh token is single-use, and that presenting a retired one is
 *   treated as evidence of theft rather than as an ordinary bad request.
 *
 *   Before SEC-5, refreshing minted a new access token and left the refresh
 *   token untouched. A stolen one stayed valid for its full seven days, and
 *   because the thief and the owner presented the same credential, nothing in
 *   the system could tell them apart. Rotating alone would not have fixed that:
 *   if the thief refreshes first they receive a valid replacement, the owner is
 *   bounced to the login page, and the thief keeps rotating forever. Detecting
 *   the replay and revoking the whole family is what evicts them.
 *
 * HOW IT IS ASSERTED
 *   Against an in-memory stand-in for the Token collection, so rotation,
 *   retirement and revocation are observed as real state changes rather than as
 *   source text. Every assertion here would survive the comments being rewritten
 *   (see TEST-5).
 *
 *   The three states of a token record are distinct and each is checked:
 *     live      - present, usedAt unset
 *     retired   - present, usedAt set   -> replay of it revokes the family
 *     deleted   - absent               -> logged out, or expired
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   modules/auth/auth.service.js    -> refreshAccessToken, createTokens, logoutUser
 *   modules/auth/auth.model.js      -> the usedAt lifecycle marker
 *   modules/auth/auth.controller.js -> refresh, and the unchanged response shape
 *
 * WHEN TO RUN IT
 *   After any change to the auth service, the token schema, or the refresh
 *   handler. Needs no MongoDB: the Token and User models are stubbed.
 *
 *   Run from the backend directory:  node test_refresh_rotation.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-rotation';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-for-rotation';

import jwt from 'jsonwebtoken';

import { Token } from './src/modules/auth/auth.model.js';
import { User } from './src/modules/user/user.model.js';
import * as authService from './src/modules/auth/auth.service.js';
import { refresh } from './src/modules/auth/auth.controller.js';

const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const USER_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const USER_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';

// Stands in for the Token collection. Held in an array so the suite can look at
// what actually happened to each record rather than trusting a return value.
let store = [];
let nextId = 1;

const installStubs = () => {
    store = [];
    nextId = 1;

    Token.create = async (doc) => {
        const stored = { _id: `token-${nextId++}`, ...doc };
        store.push(stored);
        return stored;
    };
    Token.findOne = async ({ token }) => store.find(record => record.token === token) || null;
    Token.findByIdAndUpdate = async (id, update) => {
        const record = store.find(r => r._id === id);
        if (record) Object.assign(record, update);
        return record || null;
    };
    Token.findByIdAndDelete = async (id) => {
        const index = store.findIndex(r => r._id === id);
        return index === -1 ? null : store.splice(index, 1)[0];
    };
    Token.findOneAndDelete = async ({ token }) => {
        const index = store.findIndex(r => r.token === token);
        return index === -1 ? null : store.splice(index, 1)[0];
    };
    Token.deleteMany = async ({ userId }) => {
        const before = store.length;
        store = store.filter(r => String(r.userId) !== String(userId));
        return { deletedCount: before - store.length };
    };

    User.findById = async (id) => ({ _id: id, name: 'Test Student', email: 'student@example.com' });
};

const recordFor = (token) => store.find(r => r.token === token);
const tokensOf = (userId) => store.filter(r => String(r.userId) === String(userId));

// Runs refreshAccessToken and reports the outcome either way, so a thrown
// AppError becomes a value to assert on rather than an aborted run.
const attemptRefresh = async (token) => {
    try {
        return { result: await authService.refreshAccessToken(token), error: null };
    } catch (error) {
        return { result: null, error };
    }
};

// Drives the controller. Resolving from inside res.json rather than by awaiting
// is deliberate: catchAsync returns fn(...).catch(next) without returning the
// promise, so an awaited controller resolves before it has done anything.
const runRefreshController = (cookies) => new Promise((resolve) => {
    const cookiesSet = [];
    const res = {
        statusCode: null,
        cookie(name, value, options) { cookiesSet.push({ name, value, options }); return this; },
        status(code) { this.statusCode = code; return this; },
        json(body) { resolve({ status: this.statusCode, body, cookiesSet, error: null }); return this; }
    };
    refresh({ cookies }, res, (error) => resolve({ status: null, body: null, cookiesSet, error }));
});

const main = async () => {
    console.log('\n== A refresh rotates the token ==');
    installStubs();
    const issued = await authService.createTokens({ _id: USER_A });
    const first = await attemptRefresh(issued.refreshToken);

    check('refreshing still succeeds', Boolean(first.result),
        first.error ? first.error.message : 'no result');
    check('a replacement refresh token is returned', Boolean(first.result && first.result.refreshToken));
    check('the replacement differs from the token presented',
        first.result && first.result.refreshToken !== issued.refreshToken,
        'rotation produced the same string');
    check('an access token is still returned', Boolean(first.result && first.result.accessToken));
    check('the replacement is stored', Boolean(recordFor(first.result.refreshToken)));

    console.log('\n== The presented token is retired, not deleted ==');
    const original = recordFor(issued.refreshToken);
    check('the presented token still has a record', Boolean(original),
        'it was deleted, so a later replay could not be recognised');
    check('...and it is marked used', Boolean(original && original.usedAt));
    check('the replacement is not marked used',
        recordFor(first.result.refreshToken) && !recordFor(first.result.refreshToken).usedAt);
    check('the user now holds exactly two records, one retired and one live',
        tokensOf(USER_A).length === 2, String(tokensOf(USER_A).length));

    console.log('\n== Rotation chains, and revokes nothing on its own ==');
    const second = await attemptRefresh(first.result.refreshToken);
    check('the replacement can itself be refreshed', Boolean(second.result),
        second.error ? second.error.message : 'no result');
    check('...yielding a third, different token',
        second.result && second.result.refreshToken !== first.result.refreshToken);
    check('a normal rotation revokes nothing', tokensOf(USER_A).length === 3,
        String(tokensOf(USER_A).length));

    console.log('\n== Replaying a retired token revokes the whole family ==');
    installStubs();
    const victim = await authService.createTokens({ _id: USER_A });
    const bystander = await authService.createTokens({ _id: USER_B });
    const stolen = victim.refreshToken;

    const thief = await attemptRefresh(stolen);          // attacker gets there first
    check('the thief\'s first use succeeds, as it must', Boolean(thief.result));

    const owner = await attemptRefresh(stolen);          // owner replays the same token
    check('replaying the retired token is refused', Boolean(owner.error));
    check('...with 401', owner.error && owner.error.statusCode === 401,
        String(owner.error && owner.error.statusCode));
    check('...and a message naming reuse',
        owner.error && /reuse/i.test(owner.error.message), owner.error && owner.error.message);
    check('every refresh token for that user is revoked', tokensOf(USER_A).length === 0,
        `${tokensOf(USER_A).length} left`);
    check('...including the one the thief had just rotated to',
        !recordFor(thief.result.refreshToken),
        'the thief would have kept rotating');
    check('another user is untouched', tokensOf(USER_B).length === 1,
        String(tokensOf(USER_B).length));
    check('...and their token still works',
        Boolean((await attemptRefresh(bystander.refreshToken)).result));

    console.log('\n== Ordinary failures revoke nothing ==');
    installStubs();
    await authService.createTokens({ _id: USER_A });

    const missing = await attemptRefresh(undefined);
    check('a missing token is refused with 401',
        missing.error && missing.error.statusCode === 401);

    const unknown = await attemptRefresh(jwt.sign({ id: USER_A }, process.env.JWT_REFRESH_SECRET));
    check('an unknown token is refused with 401',
        unknown.error && unknown.error.statusCode === 401);
    check('...and revokes nothing', tokensOf(USER_A).length === 1,
        String(tokensOf(USER_A).length));

    store.push({
        _id: 'expired-1', userId: USER_A, token: 'expired-token',
        expiresAt: new Date(Date.now() - 1000)
    });
    const expired = await attemptRefresh('expired-token');
    check('an expired token is refused with 401',
        expired.error && expired.error.statusCode === 401);
    check('...the expired record is deleted', !recordFor('expired-token'));
    check('...and nothing else is revoked', tokensOf(USER_A).length === 1,
        String(tokensOf(USER_A).length));

    store.push({
        _id: 'forged-1', userId: USER_A,
        token: jwt.sign({ id: USER_A }, 'not-the-refresh-secret'),
        expiresAt: new Date(Date.now() + 60_000)
    });
    const forged = await attemptRefresh(store[store.length - 1].token);
    check('a token with a bad signature is refused with 401',
        forged.error && forged.error.statusCode === 401);
    check('...and revokes nothing', tokensOf(USER_A).length === 2,
        String(tokensOf(USER_A).length));

    console.log('\n== Logout is unchanged ==');
    installStubs();
    const sessionOne = await authService.createTokens({ _id: USER_A });
    const sessionTwo = await authService.createTokens({ _id: USER_A });

    await authService.logoutUser(USER_A, sessionOne.refreshToken);
    check('logout removes the presented token', !recordFor(sessionOne.refreshToken));
    check('logout leaves the user\'s other session alone',
        Boolean(recordFor(sessionTwo.refreshToken)),
        'logout revoked more than it was asked to');
    check('logout retires nothing', store.every(r => !r.usedAt),
        'a logged-out token would later look like a replay');
    check('the surviving session can still refresh',
        Boolean((await attemptRefresh(sessionTwo.refreshToken)).result));

    console.log('\n== The refresh endpoint\'s public API is unchanged ==');
    installStubs();
    const forController = await authService.createTokens({ _id: USER_A });
    const response = await runRefreshController({ refreshToken: forController.refreshToken });

    check('the endpoint still responds 200', response.status === 200,
        response.error ? response.error.message : String(response.status));
    // API-2 replaced this endpoint's `status: 'success'` with `success: true`;
    // the discriminator changed, the data payload did not.
    check('the body still reports success',
        response.body && response.body.success === true);
    check('the body still carries data.accessToken',
        Boolean(response.body && response.body.data && response.body.data.accessToken));
    check('the body still has exactly one data key',
        response.body && Object.keys(response.body.data).length === 1,
        JSON.stringify(response.body && response.body.data && Object.keys(response.body.data)));
    check('the refresh token is not put in the body',
        !JSON.stringify(response.body).includes(forController.refreshToken));

    const accessCookie = response.cookiesSet.find(c => c.name === 'accessToken');
    const refreshCookie = response.cookiesSet.find(c => c.name === 'refreshToken');
    check('an accessToken cookie is set', Boolean(accessCookie));
    check('a refreshToken cookie is now set too', Boolean(refreshCookie),
        'the client would keep replaying the retired token');
    check('the refresh cookie carries the rotated value, not the one presented',
        refreshCookie && refreshCookie.value !== forController.refreshToken);
    check('the refresh cookie is httpOnly',
        refreshCookie && refreshCookie.options.httpOnly === true);
    check('the refresh cookie keeps the 7 day lifetime',
        refreshCookie && refreshCookie.options.maxAge === 7 * 24 * 60 * 60 * 1000,
        String(refreshCookie && refreshCookie.options.maxAge));
    check('the access cookie keeps its 1 hour lifetime',
        accessCookie && accessCookie.options.maxAge === 60 * 60 * 1000);

    console.log('\n== Issued tokens are distinguishable ==');
    installStubs();
    // Signed back to back, so without a unique claim these would be identical
    // strings and rotation could not tell a replacement from what it replaced.
    const rapid = await Promise.all([
        authService.createTokens({ _id: USER_A }),
        authService.createTokens({ _id: USER_A }),
        authService.createTokens({ _id: USER_A })
    ]);
    const distinct = new Set(rapid.map(t => t.refreshToken));
    check('three tokens issued in the same tick are all different', distinct.size === 3,
        `${distinct.size} distinct`);
    check('each one was stored separately', tokensOf(USER_A).length === 3);

    console.log('\n== The stub itself is not passing vacuously ==');
    installStubs();
    check('the store starts empty', store.length === 0);
    const probe = await Token.create({ userId: USER_A, token: 'probe', expiresAt: new Date() });
    check('the store really retains what is written', recordFor('probe') !== undefined);
    await Token.findByIdAndUpdate(probe._id, { usedAt: new Date() });
    check('findByIdAndUpdate really mutates the record', Boolean(recordFor('probe').usedAt));
    await Token.deleteMany({ userId: USER_A });
    check('deleteMany really removes records', store.length === 0);

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
