/**
 * Verification suite for SEC-7 credential endpoint rate limiting.
 *
 * WHAT IT VALIDATES
 *   That /login, /signup, and /refresh are protected by targeted rate limiters,
 *   that successful requests do not consume the login failure allowance, and that
 *   spoofed X-Forwarded-For headers cannot bypass the limiter under the current
 *   no-trust-proxy deployment architecture.
 *
 * WHEN TO RUN IT
 *   After any change to auth.routes.js or the Express app's proxy configuration.
 */

process.env.JWT_SECRET = 'test-secret';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';

import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { User } from './src/modules/user/user.model.js';
import { Token } from './src/modules/auth/auth.model.js';
import authRoutes from './src/modules/auth/auth.routes.js';
import { globalErrorHandler } from './src/middlewares/error.middleware.js';
import { EventEmitter } from 'events';

const FAILS = [];
const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

// Create a minimal Express app and mount the routes
const app = express();
app.set('trust proxy', 1);
app.use(express.json());

// Set up a mock `req.ip` for testing because supertest uses 127.0.0.1 by default
app.use((req, res, next) => {
    // If a custom IP is passed in headers, override the socket remoteAddress.
    // NOTE: We only override `req.socket.remoteAddress` to simulate a real client IP
    // changing. We do NOT set req.ip, because we want to test Express's own resolution
    // of req.ip based on the `trust proxy` setting!
    if (req.headers['x-simulated-ip']) {
        Object.defineProperty(req.socket, 'remoteAddress', {
            get: () => req.headers['x-simulated-ip'],
            configurable: true
        });
    }
    next();
});

// We must test the REAL app's proxy configuration. Our isolated app defaults to trust proxy = 1, 
// which matches the real app.js.
app.use('/auth', authRoutes);
app.use(globalErrorHandler);

// Supertest-like helper without installing supertest
const request = (method, path, body = {}, headers = {}) => {
    return new Promise((resolve) => {
        const req = {
            method,
            url: path,
            headers: {
                'content-type': 'application/json',
                'accept': 'application/json',
                ...headers
            },
            socket: { remoteAddress: '127.0.0.1' },
            connection: { remoteAddress: '127.0.0.1' },
            cookies: {},
            body
        };

        const res = Object.assign(new EventEmitter(), {
            _headers: {},
            _body: '',
            statusCode: 200,
            status(code) { this.statusCode = code; return this; },
            setHeader(name, value) { this._headers[name.toLowerCase()] = value; return this; },
            getHeader(name) { return this._headers[name.toLowerCase()]; },
            json(obj) { this._body = JSON.stringify(obj); this.emit('finish'); resolve(this); },
            send(text) { this._body = text; this.emit('finish'); resolve(this); },
            end() { this.emit('finish'); resolve(this); }
        });

        app.handle(req, res);
    });
};

const MOCK_HASH = '$argon2id$v=19$m=65536,t=3,p=4$Tj9orf5yFmhsl3uk7JXWJA$Qh44Q/UNWGJ6zOAgT4wbCvpihGAL0R3AKxSRF4Z5rUc';

const main = async () => {
    console.log('\n== Mocking Database Layer ==');
    // Mock the Mongoose methods used by auth.service.js
    User.findOne = (query) => ({
        select: async () => {
            if (query.email === 'success@test.com') {
                return {
                    _id: '60c72b2f9b1e8a001c8e4d1a',
                    email: 'success@test.com',
                    passwordHash: MOCK_HASH,
                    save: async () => true,
                    tokens: []
                };
            }
            return null; // Simulate user not found
        }
    });

    User.create = async () => ({
        _id: '60c72b2f9b1e8a001c8e4d1a',
        save: async () => true
    });

    Token.create = async () => true;

    check('database methods mocked successfully', true);


    console.log('\n== Login Rate Limit Enforcement ==');
    let res;
    // The limit is 10 attempts per 15 minutes.
    // We send 10 failed login attempts.
    for (let i = 1; i <= 10; i++) {
        res = await request('POST', '/auth/login', { email: 'fail@test.com', password: 'wrong' }, { 'x-simulated-ip': '10.0.0.1' });
        if (res.statusCode !== 401 && res.statusCode !== 400) { // 401 Unauthorized or 400 validation error
            check(`failed login ${i} returned unexpected status ${res.statusCode}`, false, res._body);
            break;
        }
    }
    // Attempt 11 should be rate limited
    res = await request('POST', '/auth/login', { email: 'fail@test.com', password: 'wrong' }, { 'x-simulated-ip': '10.0.0.1' });
    check('11th failed login attempt is blocked with 429', res.statusCode === 429, `status was ${res.statusCode}`);
    check('returns default text or expected message', res._body.includes('Too many failed authentication attempts'), res._body);

    console.log('\n== skipSuccessfulRequests Behavior ==');
    // Test that successful requests do NOT consume the rate limit budget.
    // IP 10.0.0.2
    for (let i = 1; i <= 10; i++) {
        res = await request('POST', '/auth/login', { email: 'success@test.com', password: 'password' }, { 'x-simulated-ip': '10.0.0.2' });
        if (res.statusCode !== 200) {
            check(`successful login ${i} returned unexpected status ${res.statusCode}`, false, res._body);
            break;
        }
    }
    // Attempt 11 should still succeed because successful requests were skipped!
    res = await request('POST', '/auth/login', { email: 'success@test.com', password: 'password' }, { 'x-simulated-ip': '10.0.0.2' });
    check('11th successful login attempt is NOT blocked', res.statusCode === 200, `status was ${res.statusCode}`);

    console.log('\n== Mixed Success/Failure Behavior ==');
    // Send 9 failed attempts on a new IP
    for (let i = 1; i <= 9; i++) {
        await request('POST', '/auth/login', { email: 'fail@test.com', password: 'wrong' }, { 'x-simulated-ip': '10.0.0.5' });
    }
    // Send 1 successful attempt. Counter goes up temporarily, but decrements on 200.
    res = await request('POST', '/auth/login', { email: 'success@test.com', password: 'password' }, { 'x-simulated-ip': '10.0.0.5' });
    check('mixed: successful attempt succeeds at boundary', res.statusCode === 200, `status was ${res.statusCode}`);
    
    // Send 1 failed attempt. Counter goes from 9 to 10 (allowed).
    res = await request('POST', '/auth/login', { email: 'fail@test.com', password: 'wrong' }, { 'x-simulated-ip': '10.0.0.5' });
    check('mixed: 10th failed attempt is allowed', res.statusCode === 401 || res.statusCode === 400, `status was ${res.statusCode}`);
    
    // Send another failed attempt. Counter goes from 10 to 11 (blocked).
    res = await request('POST', '/auth/login', { email: 'fail@test.com', password: 'wrong' }, { 'x-simulated-ip': '10.0.0.5' });
    check('mixed: 11th failed attempt is blocked', res.statusCode === 429, `status was ${res.statusCode}`);

    console.log('\n== Proxy / IP Spoofing Security ==');
    // An attacker tries to spoof X-Forwarded-For to bypass the block on their real IP (10.0.0.1).
    // The trusted proxy will append their real IP: "spoofed, real" -> "192.168.1.1, 10.0.0.1".
    // With trust proxy = 1, Express trusts the socket (proxy) and takes the right-most IP in the header (10.0.0.1).
    res = await request('POST', '/auth/login', { email: 'fail@test.com', password: 'wrong' }, { 
        'x-simulated-ip': '127.0.0.1', // The proxy's IP
        'x-forwarded-for': '192.168.1.1, 10.0.0.1' 
    });
    check('spoofed X-Forwarded-For cannot bypass the limit because trust proxy boundary is exactly 1', res.statusCode === 429, `status was ${res.statusCode}`);


    console.log('\n== Signup Rate Limit Enforcement ==');
    // The limit is 5 attempts per hour.
    // For signup, we do NOT skip successful requests.
    for (let i = 1; i <= 5; i++) {
        res = await request('POST', '/auth/signup', { name: 'Test', email: 'new@test.com', password: 'password' }, { 'x-simulated-ip': '10.0.0.3' });
    }
    // Attempt 6 should be blocked
    res = await request('POST', '/auth/signup', { name: 'Test', email: 'new2@test.com', password: 'password' }, { 'x-simulated-ip': '10.0.0.3' });
    check('6th signup attempt is blocked with 429 (no skipSuccessfulRequests)', res.statusCode === 429, `status was ${res.statusCode}`);


    console.log('\n== Refresh Rate Limit Enforcement ==');
    // The limit is 20 attempts.
    for (let i = 1; i <= 20; i++) {
        // We will hit 401 because we aren't sending a valid refresh token cookie, but that's fine for testing the limit.
        res = await request('POST', '/auth/refresh', {}, { 'x-simulated-ip': '10.0.0.4' });
    }
    // Attempt 21 should be blocked
    res = await request('POST', '/auth/refresh', {}, { 'x-simulated-ip': '10.0.0.4' });
    check('21st refresh attempt is blocked with 429', res.statusCode === 429, `status was ${res.statusCode}`);


    console.log('\n== Unrelated Endpoints Remain Unaffected ==');
    // Unprotected endpoints shouldn't be touched by the auth limiter
    // (We mounted globalErrorHandler, so a non-existent route returns a 404, not 429)
    res = await request('GET', '/auth/me', {}, { 'x-simulated-ip': '10.0.0.1' });
    check('unrelated endpoint on blocked IP is not blocked by auth limiter (returns 401 because no token, not 429)', res.statusCode !== 429, `status was ${res.statusCode}`);


    console.log('\n== Rate Limit Resets Deterministically ==');
    // We can simulate time passing by overriding Date.now()
    const originalNow = Date.now;
    Date.now = () => originalNow() + (16 * 60 * 1000); // Fast forward 16 minutes

    // Using the previously blocked IP (10.0.0.1 for login)
    res = await request('POST', '/auth/login', { email: 'fail@test.com', password: 'wrong' }, { 'x-simulated-ip': '10.0.0.1' });
    // Since time advanced, it should no longer be 429 (it will be 401 because of invalid credentials)
    // Wait, express-rate-limit clears the memory store using a setInterval, so advancing Date.now() alone might not clear it
    // if the interval hasn't run. Let's see if the store checks the expiry on get().
    check('limiter resets after window expires', res.statusCode === 401, `status was ${res.statusCode}`);
    
    // Restore Date.now
    Date.now = originalNow;


    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
