/**
 * Verification suite for authenticated access to uploaded files
 * (technical debt SEC-2).
 *
 * WHAT IT VALIDATES
 *   That uploaded files are no longer public. The static uploads route used to
 *   be the FIRST middleware in app.js, mounted ahead of helmet, cookieParser,
 *   the rate limiter and every authentication check. Every lecture document,
 *   imported Classroom material, assignment and video was readable by anyone
 *   who had or could guess the URL. Filenames carry a random component, which
 *   is obscurity, not access control.
 *
 *   The route now authenticates two kinds of caller and refuses everything else:
 *
 *       A student     session cookie or bearer header -> must own the file
 *       AI service    X-Service-Token header          -> trusted internal caller
 *
 *   Uploaded files carry no owner of their own. They are resolved back to the
 *   record that stored them:
 *
 *       Lecture     cloudinaryPublicId -> uploadedBy
 *       Video       url                -> uploadedBy
 *       Assignment  cloudinaryPublicId -> subject -> semester -> userId
 *
 *   A file with no record behind it has no owner and is refused, so the
 *   traversal is exercised directly here.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   src/app.js                        -> middleware ordering
 *   src/routes/uploads.routes.js      -> authenticateUploadRequest, serveUpload
 *   src/utils/uploadOwnership.js      -> resolveUploadOwner
 *   ai-service/app/loaders/pdf_loader.py -> the one document fetch point
 *
 * WHEN TO RUN IT
 *   After any change to the request pipeline, the uploads route, the ownership
 *   helpers, or the way uploaded files are recorded. Needs no MongoDB, no Redis
 *   and no AI service: every model is stubbed and no file is read from disk.
 *
 *   Run from the backend directory:  node test_upload_access.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { fileURLToPath } from 'url';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-upload-access';
process.env.AI_SERVICE_TOKEN = 'test-service-token-0123456789';

import { Lecture } from './src/modules/lecture/lecture.model.js';
import { Video } from './src/modules/video/video.model.js';
import { Assignment } from './src/modules/assignment/assignment.model.js';
import { Subject } from './src/modules/subject/subject.model.js';
import { Semester } from './src/modules/semester/semester.model.js';
import { User } from './src/modules/user/user.model.js';

import { resolveUploadOwner } from './src/utils/uploadOwnership.js';
import { authenticateUploadRequest, serveUpload } from './src/routes/uploads.routes.js';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const read = (relativePath) => fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');

// TEST-5: a source assertion must not be satisfiable by the prose around the
// code. Comments are removed before any file is scanned below.
const stripComments = (source) => source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const USER_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const USER_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';

const LECTURE_FILE = 'lecture_1717000000000_123456789.pdf';
const ASSIGNMENT_FILE = 'lecture_1717000000001_987654321.pdf';
const VIDEO_FILE = 'recording_1717000000002.mp4';

// Awaitable and chainable via .select(), so one stub serves both call shapes.
const query = (doc) => ({
    select: () => Promise.resolve(doc),
    then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject)
});

// Wires the whole graph so that every stored file resolves to `ownerId`.
const installStubs = (ownerId) => {
    Lecture.findOne = ({ cloudinaryPublicId }) =>
        query(ownerId && cloudinaryPublicId === LECTURE_FILE
            ? { _id: 'lecture-1', uploadedBy: ownerId } : null);

    Video.findOne = ({ url }) =>
        query(ownerId && url === `/uploads/${VIDEO_FILE}`
            ? { _id: 'video-1', uploadedBy: ownerId } : null);

    Assignment.findOne = ({ cloudinaryPublicId }) =>
        query(ownerId && cloudinaryPublicId === ASSIGNMENT_FILE
            ? { _id: 'assignment-1', subjectId: 'subject-1' } : null);

    Subject.findById = () => query(ownerId ? { _id: 'subject-1', semesterId: 'semester-1' } : null);
    Semester.findById = () => query(ownerId ? { _id: 'semester-1', userId: ownerId } : null);

    User.findById = async (id) => ({ _id: id });
};

const sessionCookieFor = (userId) => jwt.sign({ id: userId }, process.env.JWT_SECRET);

// Drives the two middlewares in sequence exactly as the router mounts them, and
// resolves on whichever comes first: a sent file, a JSON response, or next(err).
const request = ({ filename, cookie = null, serviceToken = null } = {}) =>
    new Promise((resolve, reject) => {
        const headers = {};
        if (serviceToken) headers['x-service-token'] = serviceToken;

        const req = {
            params: { filename },
            cookies: cookie ? { accessToken: cookie } : {},
            headers: {},
            get(name) { return headers[name.toLowerCase()]; }
        };

        const res = {
            statusCode: null,
            headersSent: false,
            status(code) { this.statusCode = code; return this; },
            json(payload) { resolve({ status: this.statusCode, sentFile: null, error: null, body: payload }); return this; },
            sendFile(filePath) {
                this.headersSent = true;
                resolve({ status: 200, sentFile: filePath, error: null, body: null });
            }
        };

        const done = (error) => resolve({ status: error ? error.statusCode : res.statusCode, sentFile: null, error, body: null });

        Promise.resolve(
            authenticateUploadRequest(req, res, (err) => {
                if (err) return done(err);
                return Promise.resolve(serveUpload(req, res, done)).catch(reject);
            })
        ).catch(reject);
    });

// Both tokens must be present, not just ordered. A bare indexOf comparison
// passes when the guard is absent entirely, because -1 sorts before everything.
const appearsBefore = (source, first, second) => {
    const a = source.indexOf(first);
    const b = source.indexOf(second);
    return a !== -1 && b !== -1 && a < b;
};

const main = async () => {
    console.log('\n== Public access is rejected ==');
    installStubs(USER_A);

    const anonymous = await request({ filename: LECTURE_FILE });
    check('an unauthenticated request for a lecture file is refused with 401',
        anonymous.status === 401, `status ${anonymous.status}`);
    check('no file is sent to an unauthenticated caller', anonymous.sentFile === null);

    const anonymousVideo = await request({ filename: VIDEO_FILE });
    check('an unauthenticated request for a video file is refused', anonymousVideo.status === 401,
        `status ${anonymousVideo.status}`);

    const anonymousAssignment = await request({ filename: ASSIGNMENT_FILE });
    check('an unauthenticated request for an assignment file is refused',
        anonymousAssignment.status === 401, `status ${anonymousAssignment.status}`);

    console.log('\n== Owners reach their own uploads ==');
    const ownLecture = await request({ filename: LECTURE_FILE, cookie: sessionCookieFor(USER_A) });
    check('the owner receives their own lecture document', ownLecture.status === 200,
        `status ${ownLecture.status}`);
    check('the file served is the one requested',
        ownLecture.sentFile !== null && path.basename(ownLecture.sentFile) === LECTURE_FILE,
        String(ownLecture.sentFile));
    check('the file is served from the backend uploads directory',
        ownLecture.sentFile !== null && path.dirname(ownLecture.sentFile).endsWith(path.join('backend', 'uploads')),
        String(ownLecture.sentFile));

    const ownVideo = await request({ filename: VIDEO_FILE, cookie: sessionCookieFor(USER_A) });
    check('the owner receives their own video file', ownVideo.status === 200, `status ${ownVideo.status}`);

    const ownAssignment = await request({ filename: ASSIGNMENT_FILE, cookie: sessionCookieFor(USER_A) });
    check('the owner receives their own assignment through the subject traversal',
        ownAssignment.status === 200, `status ${ownAssignment.status}`);

    console.log('\n== Another authenticated user cannot reach them ==');
    const otherLecture = await request({ filename: LECTURE_FILE, cookie: sessionCookieFor(USER_B) });
    check('a non-owner is refused a lecture document with 403', otherLecture.status === 403,
        `status ${otherLecture.status}`);
    check('no file is sent to a non-owner', otherLecture.sentFile === null);

    const otherVideo = await request({ filename: VIDEO_FILE, cookie: sessionCookieFor(USER_B) });
    check('a non-owner is refused a video file with 403', otherVideo.status === 403,
        `status ${otherVideo.status}`);

    const otherAssignment = await request({ filename: ASSIGNMENT_FILE, cookie: sessionCookieFor(USER_B) });
    check('a non-owner is refused an assignment file with 403', otherAssignment.status === 403,
        `status ${otherAssignment.status}`);

    console.log('\n== The AI service can still fetch documents ==');
    const service = await request({ filename: LECTURE_FILE, serviceToken: process.env.AI_SERVICE_TOKEN });
    check('a valid service token fetches a lecture document', service.status === 200,
        `status ${service.status}`);
    check('the service receives the requested file',
        service.sentFile !== null && path.basename(service.sentFile) === LECTURE_FILE);

    const serviceAssignment = await request({
        filename: ASSIGNMENT_FILE, serviceToken: process.env.AI_SERVICE_TOKEN
    });
    check('a valid service token fetches an assignment document', serviceAssignment.status === 200,
        `status ${serviceAssignment.status}`);

    const wrongToken = await request({ filename: LECTURE_FILE, serviceToken: 'not-the-token-0123456789' });
    check('a wrong service token is refused with 401', wrongToken.status === 401,
        `status ${wrongToken.status}`);
    check('no file is sent for a wrong service token', wrongToken.sentFile === null);

    const shortToken = await request({ filename: LECTURE_FILE, serviceToken: 'short' });
    check('a service token of the wrong length is refused, not compared', shortToken.status === 401,
        `status ${shortToken.status}`);

    console.log('\n== The service token is compared in constant time ==');
    // Asserted by behaviour, not by searching the route source for the string
    // "timingSafeEqual". That search passed with the real call deleted, because
    // the comment above tokenMatches names the function too (TEST-5). Spying on
    // crypto proves the comparison actually goes through it.
    const realTimingSafeEqual = crypto.timingSafeEqual;
    let constantTimeComparisons = 0;
    crypto.timingSafeEqual = (a, b) => {
        constantTimeComparisons++;
        return realTimingSafeEqual(a, b);
    };
    const spiedService = await request({
        filename: LECTURE_FILE, serviceToken: process.env.AI_SERVICE_TOKEN
    });
    crypto.timingSafeEqual = realTimingSafeEqual;

    check('comparing a service token goes through crypto.timingSafeEqual',
        constantTimeComparisons === 1,
        `${constantTimeComparisons} calls — a plain === or Buffer.equals leaks timing`);
    check('the observed request still succeeded', spiedService.status === 200,
        `status ${spiedService.status}`);

    console.log('\n== An unset service token closes the path, it does not open it ==');
    const configured = process.env.AI_SERVICE_TOKEN;
    delete process.env.AI_SERVICE_TOKEN;
    const unconfigured = await request({ filename: LECTURE_FILE, serviceToken: 'anything' });
    check('with AI_SERVICE_TOKEN unset the service path is refused', unconfigured.status === 401,
        `status ${unconfigured.status}`);
    const unconfiguredEmpty = await request({ filename: LECTURE_FILE, serviceToken: '' });
    check('an empty presented token falls through to session auth, not to access',
        unconfiguredEmpty.status === 401, `status ${unconfiguredEmpty.status}`);
    process.env.AI_SERVICE_TOKEN = configured;

    console.log('\n== Unresolvable files fail closed ==');
    const unknown = await request({ filename: 'not_a_real_file.pdf', cookie: sessionCookieFor(USER_A) });
    check('a file with no record behind it is refused with 404', unknown.status === 404,
        `status ${unknown.status}`);
    check('an orphaned file is not served', unknown.sentFile === null);

    const unknownToService = await request({
        filename: 'not_a_real_file.pdf', serviceToken: process.env.AI_SERVICE_TOKEN
    });
    check('the service caller is also refused a file with no record', unknownToService.status === 404,
        `status ${unknownToService.status}`);

    installStubs(USER_A);
    Semester.findById = () => query(null);   // subject orphaned from its semester
    const orphanedAssignment = await request({ filename: ASSIGNMENT_FILE, cookie: sessionCookieFor(USER_A) });
    check('an assignment file whose semester is gone is refused', orphanedAssignment.status === 404,
        `status ${orphanedAssignment.status}`);

    installStubs(USER_A);
    Lecture.findOne = () => query({ _id: 'legacy' });   // record predating uploadedBy
    const noOwner = await request({ filename: LECTURE_FILE, cookie: sessionCookieFor(USER_A) });
    check('a lecture record with no uploadedBy is refused, not served', noOwner.status === 404,
        `status ${noOwner.status}`);

    console.log('\n== Path traversal is rejected ==');
    installStubs(USER_A);
    for (const attempt of ['../.env', '../../backend/.env', 'sub/dir/file.pdf', '..']) {
        const traversal = await request({ filename: attempt, cookie: sessionCookieFor(USER_A) });
        check(`"${attempt}" is refused`, traversal.status === 404 && traversal.sentFile === null,
            `status ${traversal.status} sent ${traversal.sentFile}`);
    }

    console.log('\n== Ownership resolution covers all three record types ==');
    installStubs(USER_A);
    check('a lecture file resolves to its uploader',
        String(await resolveUploadOwner(LECTURE_FILE)) === USER_A);
    check('a video file resolves to its uploader',
        String(await resolveUploadOwner(VIDEO_FILE)) === USER_A);
    check('an assignment file resolves through subject and semester',
        String(await resolveUploadOwner(ASSIGNMENT_FILE)) === USER_A);
    check('an unknown filename resolves to nothing',
        await resolveUploadOwner('nothing.pdf') === null);
    check('an empty filename resolves to nothing', await resolveUploadOwner('') === null);
    check('a missing argument resolves to nothing', await resolveUploadOwner() === null);

    console.log('\n== Regression: uploads must not become public again ==');
    const appSource = read('src/app.js');

    check('app.js no longer mounts express.static on /uploads',
        !/express\.static/.test(appSource),
        'the public static mount is back');
    check('app.js mounts the authenticated uploads router',
        /app\.use\('\/uploads',\s*uploadsRoutes\)/.test(appSource));
    check('the uploads route is mounted below cookieParser so the session guard can read the cookie',
        appearsBefore(appSource, 'cookieParser()', "app.use('/uploads'"),
        'the session guard would never see an access token');
    check('the uploads route is mounted below helmet',
        appearsBefore(appSource, 'helmet()', "app.use('/uploads'"));

    const routeSource = read('src/routes/uploads.routes.js');
    check('the uploads route authenticates before serving',
        appearsBefore(routeSource, 'authenticateUploadRequest', 'serveUpload'));
    check('the route resolves an owner before sending a file',
        appearsBefore(routeSource, 'resolveUploadOwner', 'res.sendFile'),
        'a file would be sent without an ownership check');
    check('the route compares ownership with the shared helper',
        routeSource.includes('isOwnedBy'), 'a second authorization concept appeared');
    // Constant-time comparison is asserted by behaviour further up, not here.
    check('the route strips path traversal before touching disk',
        appearsBefore(routeSource, 'path.basename', 'res.sendFile'));

    const helperSource = read('src/utils/uploadOwnership.js').replace(/\/\/.*$/gm, '');
    check('the upload helper introduces no second authorization concept',
        !/\b(role|permission|isAdmin|grant)\b/i.test(helperSource), 'an RBAC concept appeared');
    check('the upload helper is not middleware',
        !/\breq\b|\bres\b|\bnext\b/.test(helperSource), 'it took a request/response signature');
    check('the upload helper reuses the existing subject traversal',
        helperSource.includes('resolveSubjectOwner'), 'ownership resolution was duplicated');

    console.log('\n== Ingestion still reaches its files ==');
    // Lectures, assignments AND video are all fetched over HTTP by the AI
    // service, which is why the service token exists. Video was the exception
    // until `ARCH-3` closed: it was read from the filesystem by absolute path
    // and never crossed this route at all.
    // AI-3 moved the download out of pdf_loader.py into loaders/formats.py, so
    // that the PDF and Office loaders share one fetch and this header cannot
    // drift between them. The assertions are unchanged; only the file that owns
    // the code moved.
    const loaderSource = fs.readFileSync(
        path.join(projectRoot, '../ai-service/app/loaders/formats.py'), 'utf8');
    check('the AI service sends the service token when fetching a document',
        /X-Service-Token/.test(loaderSource), 'document fetches would be refused with 401');
    check('the token is read from settings, not hardcoded',
        /llm_settings\.GATEWAY_SERVICE_TOKEN/.test(loaderSource));
    check('the header is attached before the request is made',
        appearsBefore(loaderSource, 'X-Service-Token', 'requests.get('));

    // ARCH-3 reversed this assertion. It used to require the opposite -- that the
    // worker resolved an absolute path and contained no `http://` -- which is
    // what pinned the shared-filesystem contract. Comments are stripped first so
    // the prose above describing the old behaviour cannot satisfy or break it.
    const videoWorkerSource = stripComments(read('src/jobs/video.worker.js'));
    check('video ingestion sends a gateway URL rather than a filesystem path',
        videoWorkerSource.includes('uploadUrlFor'), 'video ingestion changed transport');
    check('the video worker no longer builds a path from the process working directory',
        !videoWorkerSource.includes('process.cwd()'), 'the absolute-path construction is back');
    check('the video worker no longer resolves an absolute upload path',
        !/path\.join\([^)]*uploads/.test(videoWorkerSource));
    check('video now reaches the AI service the same way documents do',
        videoWorkerSource.includes('/uploads/'), 'the stored-url guard is gone');

    const lectureWorkerSource = read('src/jobs/lecture.worker.js');
    check('lecture ingestion still passes fileUrl to the AI service',
        lectureWorkerSource.includes('lecture.fileUrl'));
    const assignmentWorkerSource = read('src/jobs/assignment.worker.js');
    check('assignment ingestion still passes fileUrl to the AI service',
        assignmentWorkerSource.includes('assignment.fileUrl'));

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
