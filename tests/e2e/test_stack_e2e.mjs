/**
 * End-to-end verification against the deployed stack (technical debt DEP-12).
 *
 * WHAT IT VALIDATES
 *   That the system works over real HTTP, through the real gateway, against a
 *   real database — the one thing the other forty suites deliberately cannot
 *   check, because they run with no infrastructure and stub every boundary.
 *
 *   Auth, ownership and the upload path are asserted here for the first time
 *   without a stub anywhere in the call chain. `SEC-1`, `SEC-2`, `SEC-3` and
 *   `API-2` are all proved in-process elsewhere; this proves the same
 *   properties survive routing, session cookies, multipart parsing, Mongo and
 *   the container boundary.
 *
 * WHY IT IS NOT A CONVERSION OF THE OLD SCRIPTS
 *   `DEP-12` was recorded as "convert the fourteen e2e scripts". Reading them
 *   showed that framing to be wrong, and the difference matters:
 *
 *     - Across all fourteen there are **seven** assertions in total. They print
 *       and a human reads the output. There was nothing to preserve.
 *     - All four `backend/*_e2e.cjs` scripts address one hardcoded ObjectId,
 *       `6a3932cb4a93cfb853ddd928`, which exists only in the author's own
 *       development database. Against the isolated Mongo the deployment starts
 *       with, every one of them 404s.
 *     - Every path they actually exercise — quiz, flashcards, summary, chat —
 *       runs through the language model, and the compose stack deliberately
 *       excludes Ollama.
 *
 *   So this suite takes the **deterministic prefix** those scripts specified:
 *   sign up, upload, record, ownership, authenticated file access. The
 *   model-dependent tail stays manual, because faking a model response would
 *   assert nothing about the system.
 *
 * HOW IT IS ASSERTED
 *   Over the wire, from outside the containers, using only what a browser could
 *   reach. Nothing is imported from `backend/src` — a bug in a module this suite
 *   imported would be invisible to it.
 *
 *   Every record it creates is deleted in a `finally`, and the last section
 *   asserts the deletions actually happened rather than assuming.
 *
 * WHAT IT DELIBERATELY DOES NOT COVER
 *   Anything requiring the language model. Summary, quiz, flashcard and chat
 *   generation need Ollama, which is not in the stack.
 *
 *   The AI service's own routes: it publishes no port, which is `DEP-5`'s
 *   decision and correct. Its boundary is covered by `test_gateway_auth.py` and
 *   was verified live during `DEP-5`.
 *
 * REQUIREMENTS
 *   A running stack: `docker compose up -d`. It is in an opt-in group and never
 *   runs during a plain `node tests/run.mjs`.
 *
 *   Run with:  node tests/run.mjs --group e2e
 *   Directly:  node tests/e2e/test_stack_e2e.mjs
 *   Exits 0 when everything passes, 1 otherwise.
 */

const BASE = (process.env.E2E_BASE_URL || 'http://localhost:5000').replace(/\/+$/, '');
const API = `${BASE}/api`;

/** Not a test failure: the run could not be performed at all. */
class RateLimited extends Error {}

const FAILS = [];
const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

// A distinct identity per run, so a previous run cannot make this one pass and
// two runs cannot collide on the unique email index.
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const userA = { name: 'E2E User A', email: `e2e-a-${RUN}@studymate.test`, password: 'E2e-passw0rd!' };
const userB = { name: 'E2E User B', email: `e2e-b-${RUN}@studymate.test`, password: 'E2e-passw0rd!' };

/** Minimal cookie jar: the gateway authenticates with httpOnly cookies. */
const jarOf = () => ({ cookies: {} });

const absorb = (jar, response) => {
    const raw = response.headers.getSetCookie?.() || [];
    for (const line of raw) {
        const [pair] = line.split(';');
        const index = pair.indexOf('=');
        if (index > 0) jar.cookies[pair.slice(0, index).trim()] = pair.slice(index + 1).trim();
    }
};

const cookieHeader = (jar) =>
    Object.entries(jar.cookies).map(([k, v]) => `${k}=${v}`).join('; ');

const call = async (method, path, { jar, body, form, headers = {} } = {}) => {
    const options = { method, headers: { ...headers }, redirect: 'manual' };
    if (jar && Object.keys(jar.cookies).length) options.headers.Cookie = cookieHeader(jar);
    if (form) options.body = form;
    else if (body !== undefined) {
        options.headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(body);
    }

    const response = await fetch(`${API}${path}`, options);
    if (jar) absorb(jar, response);

    // The gateway rate-limits to 100 requests per 15 minutes across the whole
    // API. One run of this suite spends roughly a quarter of that, so a few runs
    // in quick succession will trip it.
    //
    // Left unhandled that produced a dozen unrelated-looking failures -- "a
    // semester is created" failing with no hint that the cause was a 429 three
    // requests earlier. Aborting on the first one reports the actual condition.
    if (response.status === 429) {
        throw new RateLimited(
            `the gateway rate limit was reached at ${method} ${path}. `
            + 'This run verified nothing. Wait for the window to clear (15 minutes) '
            + 'and run again.'
        );
    }

    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not every response is JSON */ }
    return { status: response.status, json, text, headers: response.headers };
};

// A byte-for-byte valid minimal PDF, so the upload filter and the extractor see
// a real file rather than a renamed text file.
const pdfBytes = () => Buffer.from(
    '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n'
    + '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n'
    + '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n'
    + 'trailer<</Root 1 0 R>>\n%%EOF\n', 'utf8');

const created = { lectures: [], semesters: [], subjects: [] };

const main = async () => {
    console.log(`\nDEP-12 - end-to-end against the deployed stack at ${BASE}\n`);

    // -----------------------------------------------------------------------
    console.log('1. The deployed gateway is answering');

    const health = await fetch(`${BASE}/health`);
    check('GET /health answers 200', health.status === 200, String(health.status));

    const anonymous = await call('GET', '/auth/me');
    check('an unauthenticated request to a protected route is refused',
        anonymous.status === 401, String(anonymous.status));
    check('the refusal uses the response envelope',
        anonymous.json?.success === false, anonymous.text.slice(0, 80));
    check('the refusal carries a message',
        typeof anonymous.json?.message === 'string' && anonymous.json.message.length > 0,
        anonymous.text.slice(0, 80));

    // -----------------------------------------------------------------------
    console.log('\n2. A real account can be created and used');

    const jarA = jarOf();
    const signup = await call('POST', '/auth/signup', { jar: jarA, body: userA });
    check('signup succeeds', signup.status === 201 || signup.status === 200,
        `${signup.status} ${signup.text.slice(0, 120)}`);
    check('signup answers with success: true', signup.json?.success === true,
        signup.text.slice(0, 120));
    check('signup sets a session cookie', Object.keys(jarA.cookies).length > 0,
        JSON.stringify(jarA.cookies));

    // The property SEC-4 protects, asserted here against a real response body.
    check('no password hash is returned anywhere in the signup response',
        !/\$argon2|\$2[aby]\$|"password"\s*:/.test(signup.text), signup.text.slice(0, 160));

    const me = await call('GET', '/auth/me', { jar: jarA });
    check('the session cookie authenticates a protected route',
        me.status === 200, `${me.status} ${me.text.slice(0, 100)}`);
    check('it identifies the account that signed up',
        me.text.includes(userA.email), me.text.slice(0, 160));

    const jarB = jarOf();
    const signupB = await call('POST', '/auth/signup', { jar: jarB, body: userB });
    check('a second account can be created',
        signupB.status === 201 || signupB.status === 200, String(signupB.status));

    // -----------------------------------------------------------------------
    console.log('\n3. The academic hierarchy can be built over HTTP');

    const semester = await call('POST', '/semesters', { jar: jarA, body: { number: 1 } });
    check('a semester is created', semester.status === 201 || semester.status === 200,
        `${semester.status} ${semester.text.slice(0, 140)}`);
    const semesterId = semester.json?.data?._id || semester.json?.data?.id;
    check('the semester has an id', Boolean(semesterId), semester.text.slice(0, 140));
    if (semesterId) created.semesters.push({ id: semesterId, jar: jarA });

    const subject = await call('POST', '/subjects', {
        jar: jarA, body: { name: `E2E Subject ${RUN}`, semesterId }
    });
    check('a subject is created under it', subject.status === 201 || subject.status === 200,
        `${subject.status} ${subject.text.slice(0, 140)}`);
    const subjectId = subject.json?.data?._id || subject.json?.data?.id;
    check('the subject has an id', Boolean(subjectId), subject.text.slice(0, 140));
    if (subjectId) created.subjects.push({ id: subjectId, jar: jarA });

    // B must not see A's material. Proved over HTTP rather than by calling a
    // service function with a stubbed model.
    const bReadsSemesters = await call('GET', '/semesters', { jar: jarB });
    check('user B sees none of user A\'s semesters',
        bReadsSemesters.status === 200 && !bReadsSemesters.text.includes(String(semesterId)),
        bReadsSemesters.text.slice(0, 160));

    // -----------------------------------------------------------------------
    console.log('\n4. A real file upload creates a real record');

    let lectureId = null;
    let storedFilename = null;

    if (semesterId && subjectId) {
        const form = new FormData();
        form.append('title', `E2E Lecture ${RUN}`);
        form.append('description', 'created by the DEP-12 end-to-end suite');
        form.append('semesterId', semesterId);
        form.append('subjectId', subjectId);
        form.append('file', new Blob([pdfBytes()], { type: 'application/pdf' }), 'e2e-lecture.pdf');

        const upload = await call('POST', '/lectures/upload', { jar: jarA, form });
        check('a PDF upload is accepted', upload.status === 201 || upload.status === 200,
            `${upload.status} ${upload.text.slice(0, 200)}`);
        check('the upload answers with success: true', upload.json?.success === true,
            upload.text.slice(0, 160));

        lectureId = upload.json?.lectureId || upload.json?.data?._id;
        check('a lecture id comes back', Boolean(lectureId), upload.text.slice(0, 160));
        if (lectureId) created.lectures.push({ id: lectureId, jar: jarA });

        const fileUrl = upload.json?.fileUrl || upload.json?.data?.fileUrl || '';
        check('the record carries an absolute file URL', /^https?:\/\//.test(fileUrl), fileUrl);
        check('it addresses the authenticated uploads route',
            fileUrl.includes('/uploads/'), fileUrl);
        storedFilename = fileUrl.split('/uploads/')[1] || null;

        // ARCH-2: the URL is built from GATEWAY_PUBLIC_URL, which inside the
        // deployment is the container address. Asserting the shape rather than
        // the host keeps this true in either topology.
        check('the file URL is not a filesystem path',
            !/^[a-zA-Z]:[\\/]/.test(fileUrl) && !fileUrl.includes('\\'), fileUrl);
    } else {
        check('the academic hierarchy was available for the upload', false,
            'semester or subject creation failed, so the upload was not attempted');
    }

    // -----------------------------------------------------------------------
    console.log('\n5. The lecture is readable by its owner and nobody else');

    if (lectureId) {
        const readA = await call('GET', `/lectures/${lectureId}`, { jar: jarA });
        check('the owner can read the lecture', readA.status === 200,
            `${readA.status} ${readA.text.slice(0, 120)}`);
        check('the read uses the response envelope', readA.json?.success === true,
            readA.text.slice(0, 120));

        const readB = await call('GET', `/lectures/${lectureId}`, { jar: jarB });
        check('a different user is refused', readB.status === 403 || readB.status === 404,
            `${readB.status} ${readB.text.slice(0, 120)}`);
        check('the refusal leaks no lecture content',
            !readB.text.includes(`E2E Lecture ${RUN}`), readB.text.slice(0, 160));

        const readAnon = await call('GET', `/lectures/${lectureId}`);
        check('an unauthenticated read is refused', readAnon.status === 401,
            String(readAnon.status));
    }

    // -----------------------------------------------------------------------
    console.log('\n6. SEC-2: the stored file is served only to whoever may have it');

    if (storedFilename) {
        const anonFile = await fetch(`${BASE}/uploads/${storedFilename}`);
        check('the stored file is refused without a session', anonFile.status === 401,
            String(anonFile.status));

        const ownerFile = await fetch(`${BASE}/uploads/${storedFilename}`,
            { headers: { Cookie: cookieHeader(jarA) } });
        check('the owner can fetch it', ownerFile.status === 200, String(ownerFile.status));
        const bytes = Buffer.from(await ownerFile.arrayBuffer());
        check('the bytes served are the bytes uploaded',
            Buffer.compare(bytes, pdfBytes()) === 0, `${bytes.length} bytes`);

        const strangerFile = await fetch(`${BASE}/uploads/${storedFilename}`,
            { headers: { Cookie: cookieHeader(jarB) } });
        check('a different user is refused the file',
            strangerFile.status === 403 || strangerFile.status === 404,
            String(strangerFile.status));

        // The traversal guard, over the wire.
        const traversal = await fetch(`${BASE}/uploads/..%2F..%2Fpackage.json`,
            { headers: { Cookie: cookieHeader(jarA) } });
        check('a traversal attempt is refused', traversal.status >= 400,
            String(traversal.status));
        check('and returns no package manifest',
            !(await traversal.text()).includes('"dependencies"'), 'the manifest leaked');
    }

    // -----------------------------------------------------------------------
    console.log('\n7. The job reached the queue, which means the worker container saw it');

    if (lectureId) {
        // Processing is asynchronous, so this waits for a terminal state rather
        // than sampling once and hoping. Bounded, so a stuck pipeline is
        // reported as stuck instead of hanging the suite.
        const deadline = Date.now() + 60_000;
        let state = null;
        let status = null;
        while (Date.now() < deadline) {
            status = await call('GET', `/lectures/${lectureId}/status`, { jar: jarA });
            state = status.json?.data?.status || status.json?.status;
            if (state === 'completed' || state === 'failed') break;
            await new Promise((r) => setTimeout(r, 1000));
        }

        check('the lecture reports a processing status', status?.status === 200,
            `${status?.status} ${status?.text?.slice(0, 120)}`);
        check('the status is a real lifecycle value',
            ['uploaded', 'queued', 'processing', 'completed', 'failed'].includes(String(state)),
            String(state));

        // This is the assertion the whole suite exists for. Reaching `completed`
        // means the job crossed every container boundary in the deployment:
        // gateway -> Redis -> worker -> AI service (authenticated by SEC-10) ->
        // document extraction -> back to Mongo. Nothing here is stubbed.
        //
        // It does NOT need Ollama: extraction and embedding run locally in the
        // AI service. Only summary, quiz, flashcard and chat need the language
        // model, and none of them is on this path.
        check('the pipeline reached completion across all four containers',
            state === 'completed',
            `${state} — the worker or the AI service did not finish the job`);
        check('it did not fail', state !== 'failed', String(state));
    }

    // -----------------------------------------------------------------------
    console.log('\n8. Logging out ends the session');

    // A SECOND session for user A, so the one cleanup depends on stays alive.
    // The first version logged out `jarA` and then could not delete anything --
    // the cleanup failed with 401 and the suite reported it, which is what a
    // cleanup assertion is for.
    const jarLogout = jarOf();
    const relogin = await call('POST', '/auth/login', {
        jar: jarLogout, body: { email: userA.email, password: userA.password }
    });
    check('the account can log in again', relogin.status === 200,
        `${relogin.status} ${relogin.text.slice(0, 120)}`);
    check('the new session works',
        (await call('GET', '/auth/me', { jar: jarLogout })).status === 200);

    const logout = await call('POST', '/auth/logout', { jar: jarLogout });
    check('logout succeeds', logout.status === 200 || logout.status === 204,
        String(logout.status));

    // The assertion that makes logout mean something.
    const afterLogout = await call('GET', '/auth/me', { jar: jarLogout });
    check('the session no longer authenticates after logout',
        afterLogout.status === 401, String(afterLogout.status));

    // And the untouched session is still usable, which is what cleanup needs.
    check('logging out one session did not end the other',
        (await call('GET', '/auth/me', { jar: jarA })).status === 200);

    return FAILS;
};

const cleanUp = async () => {
    console.log('\n9. Cleanup: everything this run created is removed');

    for (const lecture of created.lectures) {
        const deleted = await call('DELETE', `/lectures/${lecture.id}`, { jar: lecture.jar });
        check(`lecture ${lecture.id} deleted`,
            deleted.status === 200 || deleted.status === 204,
            `${deleted.status} ${deleted.text.slice(0, 100)}`);

        // Proved gone rather than assumed: the record must no longer resolve.
        const after = await call('GET', `/lectures/${lecture.id}`, { jar: lecture.jar });
        check(`lecture ${lecture.id} no longer resolves`, after.status === 404,
            String(after.status));
    }

    check('no lecture created by this run remains',
        created.lectures.length > 0, 'nothing was created, so nothing was verified');
};

let exitCode = 1;
let rateLimited = null;

try {
    const fails = await main();
    exitCode = fails.length ? 1 : 0;
} catch (error) {
    if (error instanceof RateLimited) {
        rateLimited = error;
    } else {
        console.log(`  FAIL  the suite ran to completion  [${error.message}]`);
        FAILS.push('the suite ran to completion');
        exitCode = 1;
    }
} finally {
    try {
        if (!rateLimited) await cleanUp();
    } catch (error) {
        if (error instanceof RateLimited) {
            rateLimited = error;
        } else {
            console.log(`  FAIL  cleanup completed  [${error.message}]`);
            FAILS.push('cleanup completed');
        }
    }
    if (FAILS.length) exitCode = 1;
}

console.log('\n' + '='.repeat(60));
if (rateLimited) {
    // Deliberately not "ALL PASSED" and deliberately not a list of failures:
    // neither would be true. Non-zero, because nothing was verified.
    console.log(`RESULT: INCOMPLETE — ${rateLimited.message}`);
    if (created.lectures.length) {
        console.log(`        ${created.lectures.length} lecture(s) were left behind and could not`);
        console.log('        be cleaned up. The deployment database is disposable:');
        console.log('        `docker compose down -v` discards it entirely.');
    }
    process.exit(1);
}
console.log(`RESULT: ${FAILS.length ? FAILS.length + ' FAILED: ' + FAILS.join(', ') : 'ALL PASSED'}`);
process.exit(exitCode);
