/**
 * Verification suite for the Phase 8D authentication layer.
 *
 * WHAT IT VALIDATES
 *   That `protect` actually enforces authentication, that it rejects every way a
 *   request can fail to prove who it is, and that two different tokens resolve to
 *   two different users. Before Phase 8D the middleware contained an MVP bypass
 *   that assigned one hardcoded user to every request, which silently defeated
 *   the user-scoped retrieval built in Phase 8B and 8C. This suite exists so that
 *   bypass cannot come back unnoticed.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   middlewares/auth.middleware.js  -> protect
 *   modules/chat/chat.controller.js -> identity source for chat + conversations
 *   route modules                   -> every module must apply `protect`
 *
 * WHEN TO RUN IT
 *   After any change to the auth middleware, the chat controller, or a routes
 *   file. Needs no MongoDB: `User.findById` is stubbed, so nothing connects.
 *
 *   Run from the backend directory:  node test_auth.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-verification';

import jwt from 'jsonwebtoken';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { protect } from './src/middlewares/auth.middleware.js';
import { User } from './src/modules/user/user.model.js';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const read = (relativePath) => fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');

// Runs `protect` against a fake request and reports what happened.
const runProtect = (req) => new Promise((resolve) => {
    const res = {};
    protect(req, res, (err) => resolve({ error: err, user: req.user }));
});

const signToken = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '1h' });

const main = async () => {
    console.log('\n== The MVP bypass is gone ==');
    const middlewareSource = read('src/middlewares/auth.middleware.js');
    check('no "MVP BYPASS" marker remains', !middlewareSource.includes('MVP BYPASS'));
    check('no hardcoded user id remains', !middlewareSource.includes('60c72b2f9b1e8a001c8e4d1a'));
    check('no early return before token verification', !/return next\(\);[\s\S]*let token/.test(middlewareSource));
    check('the token is still verified', middlewareSource.includes('jwt.verify'));

    console.log('\n== Unauthenticated requests are rejected ==');
    const rejections = [
        ['no cookies and no headers', { cookies: {}, headers: {} }],
        ['empty auth header', { cookies: {}, headers: { authorization: '' } }],
        ['malformed auth header', { cookies: {}, headers: { authorization: 'Bearer' } }],
        ['garbage token', { cookies: {}, headers: { authorization: 'Bearer not-a-real-token' } }],
        ['token signed with the wrong secret', {
            cookies: {}, headers: { authorization: `Bearer ${jwt.sign({ id: 'u1' }, 'wrong-secret')}` }
        }],
        ['expired token', {
            cookies: { accessToken: jwt.sign({ id: 'u1' }, process.env.JWT_SECRET, { expiresIn: -10 }) },
            headers: {}
        }],
    ];

    User.findById = async () => ({ _id: 'u1', name: 'Should Not Be Reached' });
    for (const [label, req] of rejections) {
        const { error, user } = await runProtect(req);
        check(`rejected: ${label}`, !!error && error.statusCode === 401, error ? `status ${error.statusCode}` : 'no error raised');
        check(`  ...and req.user is never set for: ${label}`, user === undefined);
    }

    console.log('\n== A token for a deleted user is rejected ==');
    User.findById = async () => null;
    const deleted = await runProtect({ cookies: { accessToken: signToken('gone') }, headers: {} });
    check('valid token but user no longer exists -> 401', !!deleted.error && deleted.error.statusCode === 401);

    console.log('\n== Valid sessions are accepted ==');
    User.findById = async (id) => ({ _id: id, id, name: `User ${id}`, email: `${id}@test.edu` });

    const viaCookie = await runProtect({ cookies: { accessToken: signToken('userA') }, headers: {} });
    check('cookie session is accepted', !viaCookie.error, viaCookie.error?.message);
    check('req.user is populated from the token', viaCookie.user?._id === 'userA', String(viaCookie.user?._id));

    const viaHeader = await runProtect({ cookies: {}, headers: { authorization: `Bearer ${signToken('userB')}` } });
    check('bearer header is accepted', !viaHeader.error, viaHeader.error?.message);
    check('req.user is populated from the header', viaHeader.user?._id === 'userB', String(viaHeader.user?._id));

    console.log('\n== Two users are two different identities ==');
    const a = await runProtect({ cookies: { accessToken: signToken('alice') }, headers: {} });
    const b = await runProtect({ cookies: { accessToken: signToken('bob') }, headers: {} });
    check('different tokens resolve to different users', a.user._id !== b.user._id, `${a.user._id} vs ${b.user._id}`);
    check('neither resolves to the old hardcoded id',
        a.user._id !== '60c72b2f9b1e8a001c8e4d1a' && b.user._id !== '60c72b2f9b1e8a001c8e4d1a');
    check('a client cannot choose its own identity',
        (await runProtect({ cookies: { accessToken: signToken('alice') }, headers: { 'x-user-id': 'bob' } })).user._id === 'alice');

    console.log('\n== Identity comes only from the session ==');
    const chatController = read('src/modules/chat/chat.controller.js');
    check('chat controller reads req.user._id', (chatController.match(/req\.user\._id/g) || []).length === 3);
    check('chat controller has no x-user-id fallback', !chatController.includes('x-user-id'));
    check('chat controller has no hardcoded user id', !chatController.includes('60c72b2f9b1e8a001c8e4d1a'));

    const chatService = read('src/modules/chat/chat.service.js');
    check('conversation lookup is keyed by userId', chatService.includes('Conversation.findOne({ lectureId, userId })'));
    check('userId is sent to the AI service as a retrieval filter', /userId:\s*userId\.toString\(\)/.test(chatService));

    console.log('\n== Every route module requires authentication ==');
    const moduleDir = path.join(projectRoot, 'src/modules');
    const unprotected = [];
    for (const moduleName of fs.readdirSync(moduleDir)) {
        const routeFile = path.join(moduleDir, moduleName, `${moduleName}.routes.js`);
        if (fs.existsSync(routeFile) && !fs.readFileSync(routeFile, 'utf8').includes('protect')) {
            unprotected.push(moduleName);
        }
    }
    check(`no route module is left unprotected (found: ${unprotected.join(', ') || 'none'})`, unprotected.length === 0);

    console.log('\n== No mock identity anywhere in the codebase ==');
    const scanned = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            if (entry.name === 'node_modules') continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith('.js')) scanned.push(full);
        }
    };
    walk(path.join(projectRoot, 'src'));
    const withMockId = scanned.filter(f => fs.readFileSync(f, 'utf8').includes('60c72b2f9b1e8a001c8e4d1a'));
    const withMockHeader = scanned.filter(f => fs.readFileSync(f, 'utf8').includes('x-user-id'));
    check(`no file contains the hardcoded user id (scanned ${scanned.length})`, withMockId.length === 0, withMockId.join(', '));
    check('no file reads an x-user-id header', withMockHeader.length === 0, withMockHeader.join(', '));

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
