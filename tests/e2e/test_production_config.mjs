/**
 * Verification suite for the production configuration branches (technical debt DEP-9).
 *
 * WHAT IT VALIDATES
 *   That the branches which only run when `NODE_ENV=production` actually run,
 *   and do what they were written to do. Until `DEP-5` there was nowhere to run
 *   them: the register recorded them as "never executed" and that was accurate.
 *
 *   Two branches exist, and both are live in the compose deployment:
 *
 *     auth.controller.js:6-7    secure + sameSite on every session cookie
 *     error.middleware.js:12    error detail suppressed outside development
 *
 *   Everything else here is configuration the deployment resolves differently
 *   from a local run -- service names instead of localhost, a built-in frontend
 *   API origin, a shared service token -- asserted against the RUNNING
 *   containers rather than against the files that configure them.
 *
 * HOW IT IS ASSERTED
 *   Behaviourally, and from outside. Cookie flags are read off a real
 *   `Set-Cookie`; error shape off a real error response; CORS off real
 *   preflight and simple requests; connectivity by making the containers use
 *   their own configured URLs and reporting what happened.
 *
 *   Nothing here asserts that a variable is *set*. A variable being set is not
 *   evidence that the branch it feeds was ever taken, which is the exact
 *   mistake `DEP-9` existed to prevent.
 *
 * WHAT IT DELIBERATELY DOES NOT COVER
 *   Real production. There is no TLS, no reverse proxy and no cloud
 *   environment here, so what this proves is "production-like under Docker".
 *   The gap that matters is recorded in DEPLOYMENT.md and in the register: the
 *   deployment issues `Secure` cookies over plain HTTP, which browsers accept
 *   from `localhost` and reject from any other host without TLS.
 *
 * REQUIREMENTS
 *   A running stack (`docker compose up -d`) and the docker CLI. Opt-in group;
 *   never part of a plain `node tests/run.mjs`.
 *
 *   Run with:  node tests/run.mjs --group e2e
 *   Exits 0 when everything passes, 1 otherwise.
 */

import { spawnSync } from 'node:child_process';

const BASE = (process.env.E2E_BASE_URL || 'http://localhost:5000').replace(/\/+$/, '');
const API = `${BASE}/api`;
const FRONTEND = process.env.E2E_FRONTEND_URL || 'http://localhost:8080';
const CONFIGURED_ORIGIN = process.env.FRONTEND_URL || 'http://localhost:8080';

class RateLimited extends Error {}

const FAILS = [];
const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const request = async (path, options = {}) => {
    const response = await fetch(`${API}${path}`, { redirect: 'manual', ...options });
    if (response.status === 429) {
        throw new RateLimited(`the gateway rate limit was reached at ${path}. This run verified nothing.`);
    }
    return response;
};

/**
 * Runs a command inside a container and returns trimmed stdout.
 *
 * `shell: false` matters here. With a shell the arguments are re-parsed, and a
 * `node -e` or `python -c` payload containing quotes arrives mangled -- the
 * first version of this suite reported six connectivity failures that were
 * entirely its own quoting.
 */
const inContainer = (service, args) => {
    const result = spawnSync('docker', ['compose', 'exec', '-T', service, ...args], {
        encoding: 'utf8', shell: false, timeout: 120000
    });
    return `${result.stdout || ''}`.trim();
};

const main = async () => {
    console.log(`\nDEP-9 - production configuration branches, exercised at ${BASE}\n`);

    // -----------------------------------------------------------------------
    console.log('1. The deployment really is running the production branch');

    const env = inContainer('api', ['printenv', 'NODE_ENV']);
    check('the API container runs with NODE_ENV=production', env === 'production', env || '(unset)');

    // -----------------------------------------------------------------------
    console.log('\n2. auth.controller.js — the production cookie branch');

    const signup = await request('/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            name: 'DEP9 Probe',
            email: `dep9-${RUN}@studymate.test`,
            password: 'E2e-passw0rd!'
        })
    });
    check('signup succeeds', signup.status === 201 || signup.status === 200, String(signup.status));

    const setCookies = signup.headers.getSetCookie?.() || [];
    check('session cookies are issued', setCookies.length >= 2, String(setCookies.length));

    const access = setCookies.find((c) => c.startsWith('accessToken=')) || '';
    const refresh = setCookies.find((c) => c.startsWith('refreshToken=')) || '';

    // The branch itself: these two flags are what `NODE_ENV === 'production'`
    // selects, and neither had ever been emitted before DEP-5.
    check('the access cookie is Secure', /;\s*Secure/i.test(access), access.split(';').slice(1).join(';'));
    check('the access cookie is SameSite=None', /SameSite=None/i.test(access),
        access.split(';').slice(1).join(';'));
    check('the refresh cookie is Secure', /;\s*Secure/i.test(refresh));
    check('the refresh cookie is SameSite=None', /SameSite=None/i.test(refresh));

    // Not part of the branch, but it would be a serious regression if the
    // production path lost it.
    check('both cookies remain HttpOnly',
        /HttpOnly/i.test(access) && /HttpOnly/i.test(refresh));

    // The development branch must be the one NOT taken.
    check('the development SameSite=Lax value is not used',
        !/SameSite=Lax/i.test(access), access);

    // -----------------------------------------------------------------------
    console.log('\n3. error.middleware.js — the production error branch');

    const unauthorised = await request('/auth/me');
    check('an error response is produced', unauthorised.status === 401, String(unauthorised.status));

    const body = await unauthorised.json().catch(() => ({}));
    check('it carries the API-2 envelope', body.success === false, JSON.stringify(body).slice(0, 100));
    check('it carries a message', typeof body.message === 'string' && body.message.length > 0);

    // The branch: development returns `stack` and the whole `error` object.
    check('no stack trace is exposed', !('stack' in body), Object.keys(body).join(', '));
    check('no error object is exposed', !('error' in body), Object.keys(body).join(', '));
    check('the body carries nothing but success and message',
        Object.keys(body).sort().join(',') === 'message,success', Object.keys(body).join(', '));

    // A 404 goes through the same handler and must be equally quiet.
    const missing = await request('/lectures/000000000000000000000000');
    const missingBody = await missing.json().catch(() => ({}));
    check('a not-found response is equally quiet',
        !('stack' in missingBody) && !('error' in missingBody),
        Object.keys(missingBody).join(', '));

    // -----------------------------------------------------------------------
    console.log('\n4. CORS resolves from configuration, not from the requester');

    const allowed = await request('/auth/me', { headers: { Origin: CONFIGURED_ORIGIN } });
    check('the configured origin is allowed',
        allowed.headers.get('access-control-allow-origin') === CONFIGURED_ORIGIN,
        String(allowed.headers.get('access-control-allow-origin')));
    check('credentials are permitted, which the cookie session requires',
        allowed.headers.get('access-control-allow-credentials') === 'true',
        String(allowed.headers.get('access-control-allow-credentials')));

    // The middleware answers with the CONFIGURED origin whatever was asked, so
    // a hostile origin receives a value that does not match itself and the
    // browser refuses the response. Asserting "no header" would be wrong; what
    // matters is that the attacker's origin is never echoed back.
    const hostile = await request('/auth/me', { headers: { Origin: 'http://evil.example' } });
    check('a hostile origin is never echoed back',
        hostile.headers.get('access-control-allow-origin') !== 'http://evil.example',
        String(hostile.headers.get('access-control-allow-origin')));
    check('it still answers with the configured origin instead',
        hostile.headers.get('access-control-allow-origin') === CONFIGURED_ORIGIN,
        String(hostile.headers.get('access-control-allow-origin')));

    const preflight = await request('/auth/login', {
        method: 'OPTIONS',
        headers: {
            Origin: CONFIGURED_ORIGIN,
            'Access-Control-Request-Method': 'POST',
            'Access-Control-Request-Headers': 'content-type'
        }
    });
    check('a preflight from the configured origin succeeds',
        preflight.status === 204 || preflight.status === 200, String(preflight.status));
    check('the preflight allows credentials',
        preflight.headers.get('access-control-allow-credentials') === 'true');

    // -----------------------------------------------------------------------
    console.log('\n5. Containers resolve each other by configuration, not localhost');

    for (const [service, variable, expectedHost] of [
        ['api', 'MONGO_URI', 'mongo'],
        ['api', 'REDIS_URL', 'redis'],
        ['api', 'AI_SERVICE_URL', 'ai-service'],
        ['api', 'GATEWAY_PUBLIC_URL', 'api'],
        ['worker', 'REDIS_URL', 'redis'],
        ['worker', 'AI_SERVICE_URL', 'ai-service'],
        ['ai-service', 'QDRANT_URL', 'qdrant'],
        ['ai-service', 'GATEWAY_BASE_URL', 'api']
    ]) {
        const value = inContainer(service, ['printenv', variable]);
        check(`${service}.${variable} resolves to the ${expectedHost} service`,
            value.includes(`//${expectedHost}:`), value || '(unset)');
        check(`${service}.${variable} is not localhost`,
            !/localhost|127\.0\.0\.1/.test(value), value || '(unset)');
    }

    // -----------------------------------------------------------------------
    console.log('\n6. Those configured URLs actually work, not just parse');

    const mongo = inContainer('api', ['node', '-e',
        `import('mongoose').then(async m=>{await m.default.connect(process.env.MONGO_URI);`
        + `console.log('state='+m.default.connection.readyState);process.exit(0)})`]);
    check('the API reaches Mongo at its configured URI', mongo.includes('state=1'), mongo);

    const redis = inContainer('worker', ['node', '-e',
        `import('ioredis').then(async M=>{const r=new M.default(process.env.REDIS_URL);`
        + `console.log(await r.ping());r.disconnect();process.exit(0)})`]);
    check('the worker reaches Redis at its configured URL', redis.includes('PONG'), redis);

    const qdrant = inContainer('ai-service', ['python', '-c',
        `import os,urllib.request;print('status='+str(urllib.request.urlopen(os.environ['QDRANT_URL']+'/collections',timeout=10).status))`]);
    check('the AI service reaches Qdrant at its configured URL', qdrant.includes('status=200'), qdrant);

    const aiFromApi = inContainer('api', ['node', '-e',
        `fetch(process.env.AI_SERVICE_URL+'/health').then(r=>r.text()).then(t=>console.log(t))`]);
    check('the API reaches the AI service at its configured URL',
        aiFromApi.includes('healthy'), aiFromApi);

    // -----------------------------------------------------------------------
    console.log('\n7. The shared service token is required and sufficient');

    const noToken = inContainer('api', ['node', '-e',
        `fetch(process.env.AI_SERVICE_URL+'/api/v1/quiz/generate',{method:'POST',`
        + `headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>console.log('status='+r.status))`]);
    check('an AI-service call without the token is refused', noToken.includes('status=401'), noToken);

    const withToken = inContainer('api', ['node', '-e',
        `fetch(process.env.AI_SERVICE_URL+'/api/v1/quiz/generate',{method:'POST',`
        + `headers:{'Content-Type':'application/json','Authorization':'Bearer '+process.env.AI_SERVICE_TOKEN},`
        + `body:'{}'}).then(r=>console.log('status='+r.status))`]);
    // 422 means the request passed authentication and failed body validation.
    check('the configured token is accepted', withToken.includes('status=422'), withToken);

    const gatewayToken = inContainer('api', ['printenv', 'AI_SERVICE_TOKEN']);
    const aiToken = inContainer('ai-service', ['printenv', 'GATEWAY_SERVICE_TOKEN']);
    check('both sides were configured with the same secret',
        gatewayToken.length > 0 && gatewayToken === aiToken,
        gatewayToken === aiToken ? 'match' : 'MISMATCH');

    // -----------------------------------------------------------------------
    console.log('\n8. The frontend was built against the configured API origin');

    const page = await fetch(FRONTEND).then((r) => r.text()).catch(() => '');
    check('the frontend is served', page.includes('<div id="root"'), page.slice(0, 80));

    const bundlePath = (page.match(/assets\/[^"]+\.js/) || [])[0];
    check('the built bundle is referenced', Boolean(bundlePath), String(bundlePath));

    if (bundlePath) {
        const bundle = await fetch(`${FRONTEND}/${bundlePath}`).then((r) => r.text()).catch(() => '');
        check('the bundle was retrieved', bundle.length > 1000, String(bundle.length));

        // FE-4: Vite inlines VITE_API_URL at build time, so the deployed bundle
        // is the only place the value can be confirmed.
        //
        // Asserting `bundle.includes(configured)` is NOT enough, and the
        // mutation proved it: apiConfig.js keeps `http://localhost:5000/api` as
        // its literal fallback, so that substring is present whatever the build
        // used. A bundle built against the wrong host contained BOTH origins and
        // still passed. What has to be true is that **every** API origin in the
        // bundle is the configured one.
        const origins = [...new Set(bundle.match(/https?:\/\/[a-zA-Z0-9.:-]+\/api/g) || [])];
        check('the bundle contains at least one API origin', origins.length > 0,
            'nothing that looks like an API origin was inlined');
        check('every API origin in the bundle is the configured one',
            origins.every((o) => o === `${BASE}/api`),
            `expected only ${BASE}/api, found: ${origins.join(', ')}`);

        // It must address the gateway by a name the BROWSER can resolve, never
        // by the compose service name.
        check('the bundle does not address the API by its container name',
            !bundle.includes('http://api:5000'),
            'the browser cannot resolve the compose service name');
    }

    return FAILS;
};

let exitCode = 1;
let rateLimited = null;
try {
    const fails = await main();
    exitCode = fails.length ? 1 : 0;
} catch (error) {
    if (error instanceof RateLimited) rateLimited = error;
    else {
        console.log(`  FAIL  the suite ran to completion  [${error.message}]`);
        FAILS.push('the suite ran to completion');
    }
}

console.log('\n' + '='.repeat(60));
if (rateLimited) {
    console.log(`RESULT: INCOMPLETE — ${rateLimited.message}`);
    console.log('        Wait for the window to clear, or `docker compose restart api`.');
    process.exit(1);
}
console.log(`RESULT: ${FAILS.length ? FAILS.length + ' FAILED: ' + FAILS.join(', ') : 'ALL PASSED'}`);
process.exit(exitCode);
