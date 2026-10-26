/**
 * Verification suite for password hash exposure (technical debt SEC-4).
 *
 * WHAT IT VALIDATES
 *   That the Argon2 password hash does not travel through the application.
 *
 *   Before SEC-4 the passwordHash field carried no `select: false`, so every
 *   query returned it. That mattered most in `protect`, which loads the full
 *   user on every authenticated request and assigned the result to req.user —
 *   so the credential sat on the request object for the whole lifetime of every
 *   authenticated call in the system. Nothing serialised it, because both auth
 *   responses enumerate their fields, but the hash was one careless handler away
 *   from a response body.
 *
 *   The fix is the rule the Google tokens already follow in
 *   classroomConnection.model.js: excluded by default, opted into explicitly by
 *   the one caller that needs it.
 *
 * HOW IT IS ASSERTED
 *   By behaviour, not by searching the source for "select: false" — a comment
 *   naming the field would satisfy that (see TEST-5). The stub for User.findOne
 *   withholds the hash unless the caller passes '+passwordHash', exactly as
 *   Mongoose does against a real database. So loginUser only succeeds if it
 *   genuinely opts in, and the schema assertion reads the compiled schema rather
 *   than the file.
 *
 *   Note that `select: false` is a query projection. User.create() still returns
 *   the hash on the in-memory document it hands back, which is why signup is not
 *   asserted here — nothing queries for it.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   modules/user/user.model.js      -> the passwordHash projection rule
 *   modules/auth/auth.service.js    -> loginUser, the only caller that opts in
 *   middlewares/auth.middleware.js  -> protect, which must not opt in
 *   modules/auth/auth.controller.js -> login and getMe response bodies
 *
 * WHEN TO RUN IT
 *   After any change to the user schema, the auth service, the auth middleware,
 *   or the auth controller. Needs no MongoDB: every model call is stubbed.
 *
 *   Run from the backend directory:  node test_password_exposure.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-password-exposure';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-for-password-exposure';

import argon2 from 'argon2';
import jwt from 'jsonwebtoken';

import { User } from './src/modules/user/user.model.js';
import { Token } from './src/modules/auth/auth.model.js';
import { ClassroomConnection } from './src/modules/classroom/classroomConnection.model.js';
import * as authService from './src/modules/auth/auth.service.js';
import { login, getMe } from './src/modules/auth/auth.controller.js';
import { protect } from './src/middlewares/auth.middleware.js';

const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const USER_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const PASSWORD = 'correct-horse-battery-staple';

let PASSWORD_HASH;           // a real Argon2 hash, so verification is genuine
let selectArguments = [];    // every projection the code under test asked for

// Stands in for a Mongoose query. The hash is withheld unless the caller opts in
// with '+passwordHash', which is what `select: false` does against a real
// database. Awaiting the query directly gives the default projection.
const userQuery = (fullUser) => {
    const projected = { ...fullUser };
    delete projected.passwordHash;

    return {
        select(fields) {
            selectArguments.push(String(fields));
            return Promise.resolve(String(fields).includes('+passwordHash') ? fullUser : projected);
        },
        then(resolve, reject) {
            return Promise.resolve(projected).then(resolve, reject);
        }
    };
};

const installStubs = ({ userExists = true } = {}) => {
    selectArguments = [];
    const fullUser = {
        _id: USER_ID,
        name: 'Test Student',
        email: 'student@example.com',
        avatar: null,
        streak: 0,
        classroomConnected: false,
        passwordHash: PASSWORD_HASH
    };

    User.findOne = () => userQuery(userExists ? fullUser : null);
    User.findById = () => userQuery(userExists ? fullUser : null);
    Token.create = async (doc) => doc;
    Token.findOne = async () => null;
    // Auth controller getMe checks ClassroomConnection. 
    // We stub it so getMe doesn't invoke real Mongoose methods which fail in this isolated runner.
    ClassroomConnection.findOne = async () => null;
};

// Drives a controller without an Express response, resolving on whichever comes
// first: a JSON body or next(err).
//
// Resolving from inside res.json rather than by awaiting the handler is not a
// style choice. catchAsync returns `fn(...).catch(next)` without returning the
// promise, so awaiting a controller resolves immediately and reports nothing.
const runController = (handler, req) => new Promise((resolve) => {
    const res = {
        statusCode: null,
        cookie() { return this; },
        status(code) { this.statusCode = code; return this; },
        json(payload) { resolve({ status: this.statusCode, body: payload, error: null }); return this; }
    };
    handler(req, res, (error) => resolve({ status: error ? error.statusCode : null, body: null, error }));
});

const main = async () => {
    PASSWORD_HASH = await argon2.hash(PASSWORD);

    console.log('\n== The schema excludes the hash by default ==');
    // Read off the compiled schema, not the file: this is what Mongoose will
    // actually apply to a query.
    const passwordPath = User.schema.path('passwordHash');
    check('passwordHash is still a defined path', Boolean(passwordPath));
    check('passwordHash is marked select: false',
        passwordPath && passwordPath.options.select === false,
        String(passwordPath && passwordPath.options.select));
    check('passwordHash is still required', passwordPath && passwordPath.isRequired === true);

    // The credential-bearing fields in the codebase must agree with each other.
    const connectionModel = await import('./src/modules/classroom/classroomConnection.model.js');
    const connectionSchema = connectionModel.ClassroomConnection.schema;
    for (const field of ['refreshTokenEncrypted', 'accessTokenEncrypted']) {
        const p = connectionSchema.path(field);
        check(`${field} is still select: false too`, p && p.options.select === false);
    }

    console.log('\n== Login opts in, and only login ==');
    installStubs();
    // Guarded: without the opt-in the stub withholds the hash, and argon2 throws
    // `pchstr must be a non-empty string` on undefined. Catching it turns that
    // into a reported failure instead of killing the suite mid-run.
    let loggedIn = null;
    let loginFailure = null;
    try {
        loggedIn = await authService.loginUser('student@example.com', PASSWORD);
    } catch (error) {
        loginFailure = error;
    }
    check('loginUser still authenticates a correct password', Boolean(loggedIn),
        loginFailure ? `${loginFailure.constructor.name}: ${loginFailure.message}` : 'no user returned');
    check('loginUser asked for +passwordHash',
        selectArguments.some(fields => fields.includes('+passwordHash')),
        selectArguments.join(' | ') || 'no projection requested');
    check('loginUser made exactly one query', selectArguments.length === 1,
        `${selectArguments.length} projections requested`);

    console.log('\n== A wrong password is still 401, not 500 ==');
    installStubs();
    let wrongPasswordError = null;
    try {
        await authService.loginUser('student@example.com', 'not-the-password');
    } catch (error) {
        wrongPasswordError = error;
    }
    check('a wrong password is rejected', Boolean(wrongPasswordError));
    check('...with 401', wrongPasswordError && wrongPasswordError.statusCode === 401,
        String(wrongPasswordError && wrongPasswordError.statusCode));
    check('...and not a TypeError from an undefined hash',
        wrongPasswordError && wrongPasswordError.constructor.name !== 'TypeError',
        wrongPasswordError && wrongPasswordError.constructor.name);

    console.log('\n== protect does not put the hash on req.user ==');
    installStubs();
    const req = {
        cookies: { accessToken: jwt.sign({ id: USER_ID }, process.env.JWT_SECRET) },
        headers: {}
    };
    const protectError = await new Promise((resolve) => protect(req, {}, resolve));
    check('protect still authenticates a valid token', !protectError && Boolean(req.user),
        protectError ? protectError.message : 'no user attached');
    check('req.user carries no passwordHash',
        req.user && req.user.passwordHash === undefined,
        'the credential rides every authenticated request');
    check('protect never opts in to the hash',
        !selectArguments.some(fields => fields.includes('+passwordHash')),
        selectArguments.join(' | '));

    console.log('\n== No response body carries the hash ==');
    installStubs();
    const loginResult = await runController(login, {
        body: { email: 'student@example.com', password: PASSWORD },
        cookies: {}
    });
    check('login still succeeds', loginResult.status === 200, String(loginResult.status));
    const loginBody = JSON.stringify(loginResult.body || {});
    check('the login response contains no passwordHash key', !loginBody.includes('passwordHash'));
    check('the login response contains no hash value', !loginBody.includes(PASSWORD_HASH));

    installStubs();
    const meResult = await runController(getMe, {
        user: { _id: USER_ID, name: 'Test Student', email: 'student@example.com', passwordHash: PASSWORD_HASH }
    });
    check('getMe still succeeds', meResult.status === 200, String(meResult.status));
    const meBody = JSON.stringify(meResult.body || {});
    // getMe reads straight off req.user, so it is the handler most likely to
    // leak if someone ever replaces the field list with the object itself.
    check('the getMe response contains no passwordHash key', !meBody.includes('passwordHash'));
    check('the getMe response contains no hash value', !meBody.includes(PASSWORD_HASH));

    console.log('\n== The stub itself is not passing vacuously ==');
    // If the stub handed out the hash unconditionally, every assertion above
    // would pass whether or not the code opted in.
    const proof = await userQuery({ _id: USER_ID, passwordHash: PASSWORD_HASH });
    check('the default projection really does withhold the hash',
        proof.passwordHash === undefined);
    const optedIn = await userQuery({ _id: USER_ID, passwordHash: PASSWORD_HASH })
        .select('+passwordHash');
    check('opting in really does return the hash', optedIn.passwordHash === PASSWORD_HASH);

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
