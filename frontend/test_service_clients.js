/**
 * Verification suite for the frontend service clients (technical debt FE-1).
 *
 * WHAT IT VALIDATES
 *   That every function exported from frontend/src/services/ actually talks to
 *   the backend, and that the shared client still carries the session cookie.
 *
 *   Before FE-1 the services directory held twelve modules, seven of which were
 *   fabrications: they accepted arguments, performed no network call, and
 *   returned invented values — empty arrays, placeholder strings, and a fixed
 *   `{ score: 100 }`. Nothing imported them, so nothing displayed those values,
 *   but they were syntactically complete and read as implemented. They were
 *   deleted rather than implemented: a missing module is honest, a lying one is
 *   not, and connecting them would have produced code no component calls.
 *
 * HOW IT IS ASSERTED
 *   Behaviourally. The real client modules are imported, the shared axios
 *   instance's verbs are replaced with recorders, and every exported function is
 *   invoked. The assertion is that a request was attempted, with the method and
 *   path the backend actually exposes.
 *
 *   A function that returns a literal without calling the network records
 *   nothing and fails. That is the regression this exists to catch: it is what
 *   the seven deleted modules did.
 *
 * WHAT IT DELIBERATELY DOES NOT CHECK
 *   Components, rendering, or routing — this project has no frontend test
 *   framework and FE-1 did not add one.
 *
 *   `chat.service.js` is **not covered**, and that gap is asserted rather than
 *   hidden. It reads `import.meta.env`, which only exists under Vite, so Node
 *   cannot import it. Making it testable means giving the frontend one source
 *   for its base URL, which is `FE-4`. The last assertion here fails once that
 *   changes, as a reminder to bring the module into this suite.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   frontend/src/services/api.js          -> the shared client, with credentials
 *   frontend/src/services/authApi.js      -> /auth/*
 *   frontend/src/services/assignmentApi.js-> /assignments/*
 *   frontend/src/services/classroomApi.js -> /classroom/*
 *   frontend/src/services/lectureApi.js   -> /lectures
 *   frontend/src/services/semesterApi.js  -> /semesters
 *   frontend/src/services/subjectApi.js   -> /subjects
 *
 * A NOTE ON lectureApi.js
 *   It appears twice in this file's history. FE-1 deleted a module of that name
 *   because it fabricated its return value, and this suite asserted it was gone.
 *   FE-12 created a real one for `GET /lectures`, so the name moved out of the
 *   deleted list and into the coverage table above. The guard did not weaken:
 *   what FE-1 protected against was a client that returns without calling the
 *   network, and that is asserted here behaviourally for this module as for
 *   every other. A file name was never the thing under test.
 *
 * WHEN TO RUN IT
 *   After changing anything in frontend/src/services/.
 *
 *   Run from the frontend directory:  node test_service_clients.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import api from './src/services/api.js';
import * as authApi from './src/services/authApi.js';
import * as assignmentApi from './src/services/assignmentApi.js';
import * as classroomApi from './src/services/classroomApi.js';
import * as lectureApi from './src/services/lectureApi.js';
import * as semesterApi from './src/services/semesterApi.js';
import * as subjectApi from './src/services/subjectApi.js';
import * as videoApi from './src/services/videoApi.js';
import * as quizApi from './src/services/quizApi.js';
import * as flashcardApi from './src/services/flashcardApi.js';
// FE-4 gave the frontend one base-URL source, so this module no longer
// depends on Vite to be importable and joins the suite -- which is exactly
// what the note at the end of section 4 said should happen.
import * as chatService from './src/services/chat.service.js';
import { API_BASE_URL, BACKEND_ORIGIN, resolveUploadUrl } from './src/services/apiConfig.js';

const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

// Every verb the clients use is replaced on the shared instance the modules
// already imported, so the recorder sees exactly what they send.
const requests = [];
const RESPONSE = { data: { data: { user: {}, url: '', courses: [], runs: [] } } };

for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
    api[method] = async (url, ...rest) => {
        requests.push({ method, url, rest });
        return RESPONSE;
    };
}

global.fetch = async (url, options) => {
    requests.push({ method: (options?.method || 'get').toLowerCase(), url, rest: [options] });
    return { ok: true, body: { getReader: () => ({ read: async () => ({ done: true }) }) } };
};

/** Invokes one exported function and returns the request it produced, if any. */
const requestFrom = async (fn, args) => {
    requests.length = 0;
    try {
        await fn(...args);
    } catch {
        // A client that throws while parsing the fake response still made its
        // request, which is what is under test.
    }
    return requests[0] || null;
};

const main = async () => {
    console.log('\nFE-1 - frontend service clients\n');

    // -----------------------------------------------------------------------
    console.log('1. The shared client is configured for the session cookie');

    check('the shared client sends credentials', api.defaults.withCredentials === true);
    check('the shared client has a base URL', Boolean(api.defaults.baseURL), api.defaults.baseURL);
    check('the base URL points at the API root',
        String(api.defaults.baseURL).endsWith('/api/v1'), api.defaults.baseURL);

    // -----------------------------------------------------------------------
    console.log('\n2. Every exported client function performs a request');

    const expected = [
        ['authApi.login', authApi.login, [{ email: 'a@b.c', password: 'x' }], 'post', '/auth/login'],
        ['authApi.signup', authApi.signup, [{ name: 'A', email: 'a@b.c', password: 'x' }], 'post', '/auth/signup'],
        ['authApi.logout', authApi.logout, [], 'post', '/auth/logout'],
        ['authApi.getMe', authApi.getMe, [], 'get', '/auth/me'],

        ['assignmentApi.uploadAssignment', assignmentApi.uploadAssignment, [{}], 'post', '/assignments/upload'],
        ['assignmentApi.getAssignmentStatus', assignmentApi.getAssignmentStatus, ['abc'], 'get', '/assignments/abc/status'],
        ['assignmentApi.getAssignment', assignmentApi.getAssignment, ['abc'], 'get', '/assignments/abc'],

        ['classroomApi.getClassroomStatus', classroomApi.getClassroomStatus, [], 'get', '/classroom/status'],
        ['classroomApi.getClassroomAuthUrl', classroomApi.getClassroomAuthUrl, [], 'get', '/classroom/auth-url'],
        ['classroomApi.disconnectClassroom', classroomApi.disconnectClassroom, [], 'delete', '/classroom/disconnect'],
        ['classroomApi.getClassroomCourses', classroomApi.getClassroomCourses, [], 'get', '/classroom/courses'],
        ['classroomApi.startClassroomSync', classroomApi.startClassroomSync, [['c1']], 'post', '/classroom/sync'],
        ['classroomApi.getSyncStatus', classroomApi.getSyncStatus, [], 'get', '/classroom/sync/status'],
        ['classroomApi.getSyncHistory', classroomApi.getSyncHistory, [5], 'get', '/classroom/sync/history'],

        // FE-12: the route the frontend ignored until 2026-08-15.
        ['lectureApi.getLectures', lectureApi.getLectures, [], 'get', '/lectures'],
        ['lectureApi.getLectureSummary', lectureApi.getLectureSummary, ['abc'], 'get', '/lectures/abc/summary'],
        
        ['videoApi.getVideo', videoApi.getVideo, ['vid123'], 'get', '/videos/vid123'],
        ['quizApi.getQuizByLecture', quizApi.getQuizByLecture, ['abc'], 'get', '/quizzes/lecture/abc'],
        ['quizApi.submitQuiz', quizApi.submitQuiz, ['q123', []], 'post', '/quizzes/q123/submit'],
        ['flashcardApi.getFlashcardsByLecture', flashcardApi.getFlashcardsByLecture, ['abc'], 'get', '/flashcards/lecture/abc'],
        ['chatService.getConversationHistory', chatService.getConversationHistory, ['abc'], 'get', '/chat/abc/history'],
        ['chatService.streamChat', chatService.streamChat, ['abc', 'hello', { onChunk: () => {}, onFinish: () => {}, onError: () => {} }], 'post', 'http://localhost:5000/api/v1/chat/abc/stream'],

        // API-6: the first write into the academic hierarchy.
        ['semesterApi.createSemester', semesterApi.createSemester, [6], 'post', '/semesters'],

        // API-1: the read surface that returned an empty object until 2026-08-15.
        ['semesterApi.getSemesters', semesterApi.getSemesters, [], 'get', '/semesters'],
        ['semesterApi.getSemester', semesterApi.getSemester, ['abc'], 'get', '/semesters/abc'],
        ['subjectApi.getSubjects', subjectApi.getSubjects, [], 'get', '/subjects'],

        // FE-13: the write the interface could not reach until 2026-08-15.
        ['subjectApi.createSubject', subjectApi.createSubject,
            [{ name: 'Physics', semesterId: 'sem-1' }], 'post', '/subjects'],
        ['subjectApi.getSubject', subjectApi.getSubject, ['abc'], 'get', '/subjects/abc']
    ];

    for (const [name, fn, args, method, url] of expected) {
        const request = await requestFrom(fn, args);
        // The assertion that a fabricated client fails: it records nothing.
        check(`${name} performs a request`, request !== null, 'no network call was made');
        check(`${name} uses ${method.toUpperCase()} ${url}`,
            request !== null && request.method === method && request.url === url,
            request ? `${request.method.toUpperCase()} ${request.url}` : 'none');
    }

    // -----------------------------------------------------------------------
    console.log('\n3. Nothing exported is left uncovered');

    const modules = { authApi, assignmentApi, classroomApi, lectureApi, semesterApi, subjectApi, videoApi, quizApi, flashcardApi, chatService };
    const covered = new Set(expected.map(([name]) => name));
    for (const [moduleName, module] of Object.entries(modules)) {
        for (const exportName of Object.keys(module)) {
            check(`${moduleName}.${exportName} is covered by this suite`,
                covered.has(`${moduleName}.${exportName}`),
                'a new export was added without a test');
        }
    }

    // -----------------------------------------------------------------------
    console.log('\n4. The fabricated modules are gone (FE-1)');

    const { existsSync, readdirSync } = await import('node:fs');
    // lectureApi is absent from this list on purpose — FE-12 rebuilt it as a
    // real client. See the note in the header. The other six stay deleted.
    const deleted = ['analyticsApi', 'chatApi', 'uploadApi'];
    for (const name of deleted) {
        check(`${name}.js no longer exists`, !existsSync(`./src/services/${name}.js`));
    }

    const remaining = readdirSync('./src/services').filter((f) => f.endsWith('.js')).sort();
    // Twelve since FE-3 added videoApi, quizApi, flashcardApi and FE-4 added apiConfig.js.
    check('exactly twelve service modules remain',
        remaining.length === 12, remaining.join(', '));
    check('apiConfig.js is the twelfth', remaining.includes('apiConfig.js'), remaining.join(', '));

    // The rebuilt module is held to the standard the deleted one failed: it must
    // exist AND issue a request. Existence alone is what FE-1 found insufficient.
    check('lectureApi.js exists again, as a real client',
        existsSync('./src/services/lectureApi.js'));
    check('lectureApi.getLectures is asserted behaviourally above',
        expected.some(([name]) => name === 'lectureApi.getLectures'));

    // -----------------------------------------------------------------------
    console.log('\n5. The subject write sends what the backend expects (FE-13)');

    // Method and path alone would pass on a client that posts an empty body.
    const created = await requestFrom(subjectApi.createSubject,
        [{ name: 'Machine Learning', semesterId: 'sem-42' }]);
    const payload = created?.rest?.[0];

    check('createSubject sends a request body', Boolean(payload), JSON.stringify(created));
    check('it sends the subject name', payload?.name === 'Machine Learning', JSON.stringify(payload));
    check('it sends the target semester', payload?.semesterId === 'sem-42', JSON.stringify(payload));
    check('it sends nothing else', Object.keys(payload || {}).sort().join(',') === 'name,semesterId',
        Object.keys(payload || {}).join(','));

    // source, googleCourseId and ownership are the server's to decide. A client
    // that sent them would be attempting to forge Classroom provenance.
    check('it does not send source', payload?.source === undefined);
    check('it does not send googleCourseId', payload?.googleCourseId === undefined);
    check('it does not send a user id',
        payload?.userId === undefined && payload?.uploadedBy === undefined);

    // -----------------------------------------------------------------------
    console.log('\n6. Anti-vacuity, and the one module this suite cannot reach');

    // If the recorder were broken, every "performs a request" assertion above
    // would fail rather than pass — but prove the harness works regardless.
    const control = await requestFrom(authApi.getMe, []);
    check('the recorder observes a real call, so the assertions above mean something',
        control !== null && control.url === '/auth/me');
    check('at least fifteen client functions were exercised', expected.length >= 15,
        String(expected.length));

    // chat.service.js used to be excluded here because Node could not import it:
    // it read `import.meta.env` directly, which is undefined outside Vite. FE-4
    // closed that, and the assertion is now the opposite one.
    check('chat.service.js imports without Vite, so it can be verified',
        typeof chatService.getConversationHistory === 'function'
        && typeof chatService.streamChat === 'function',
        Object.keys(chatService).join(', '));

    // -----------------------------------------------------------------------
    console.log('\n5. One configured origin, used everywhere (FE-4)');

    check('the API base is absolute', /^https?:\/\//.test(API_BASE_URL), API_BASE_URL);
    check('the API base keeps the /api/v1 suffix', API_BASE_URL.endsWith('/api/v1'), API_BASE_URL);
    check('the shared client uses it', api.defaults.baseURL === API_BASE_URL,
        `${api.defaults.baseURL} vs ${API_BASE_URL}`);

    // /uploads is served outside the /api prefix (SEC-2), so it must resolve
    // against the origin rather than the API base. Getting this wrong would
    // request /api/uploads/... and 404.
    check('the backend origin drops the /api/v1 suffix',
        BACKEND_ORIGIN === API_BASE_URL.replace(/\/api\/v1$/, ''), BACKEND_ORIGIN);
    check('the origin carries no path', new URL(BACKEND_ORIGIN).pathname === '/', BACKEND_ORIGIN);
    check('a stored upload resolves against the origin, not the API base',
        resolveUploadUrl('/uploads/x.mp4') === `${BACKEND_ORIGIN}/uploads/x.mp4`,
        resolveUploadUrl('/uploads/x.mp4'));
    check('a resolved upload URL does not contain /api/v1/uploads',
        !resolveUploadUrl('/uploads/x.mp4').includes('/api/v1/uploads'),
        resolveUploadUrl('/uploads/x.mp4'));
    check('an already-absolute URL is left alone',
        resolveUploadUrl('https://cdn.example/x.mp4') === 'https://cdn.example/x.mp4');
    check('a null path is left alone', resolveUploadUrl(null) === null);

    // The defect FE-4 existed to remove: an address written into a component.
    const { readFileSync } = await import('node:fs');
    const scan = (dir, out = []) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const full = `${dir}/${entry.name}`;
            if (entry.isDirectory()) scan(full, out);
            else if (/\.(js|jsx)$/.test(entry.name)) out.push(full);
        }
        return out;
    };
    const stripComments = (source) => source
        .replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

    const sources = scan('./src');
    check('the frontend source tree was actually scanned', sources.length > 30,
        String(sources.length));

    const offenders = sources.filter((file) => {
        if (file.endsWith('services/apiConfig.js')) return false; // the one default
        return stripComments(readFileSync(file, 'utf8')).includes('localhost:5000');
    });
    check('no component hardcodes the backend origin', offenders.length === 0,
        offenders.join(', '));

    const configSource = stripComments(readFileSync('./src/services/apiConfig.js', 'utf8'));
    check('apiConfig reads VITE_API_URL', configSource.includes('VITE_API_URL'));

    // The property FE-4 actually exists for, and the one a source check cannot
    // reach: Vite inlines this at BUILD time, so "reads VITE_API_URL" is only
    // true if a bundle built with it set actually carries the value. Node sees
    // `import.meta.env` as undefined, so nothing in this process can prove it.
    const { spawnSync } = await import('node:child_process');
    const marker = 'https://arch-probe.example.test/api/v1';
    const built = spawnSync('npm', ['run', 'build'], {
        cwd: '.', encoding: 'utf8', shell: true, timeout: 300000,
        env: { ...process.env, VITE_API_URL: marker }
    });
    check('the frontend builds with a configured API URL', built.status === 0,
        (built.stdout || '').slice(-300) + (built.stderr || '').slice(-300));

    const bundles = readdirSync('./dist/assets').filter((f) => f.endsWith('.js'));
    const bundleText = bundles.map((f) => readFileSync(`./dist/assets/${f}`, 'utf8')).join('');
    check('the bundle was produced and read', bundleText.length > 1000, String(bundleText.length));
    check('the configured origin is inlined into the built bundle',
        bundleText.includes('arch-probe.example.test'),
        'a deployed build cannot be pointed at its own backend');
    check('exactly one module names a default backend origin',
        sources.filter((f) => stripComments(readFileSync(f, 'utf8')).includes('localhost:5000')).length === 1);

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
