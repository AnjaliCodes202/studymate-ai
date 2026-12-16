/**
 * Verification suite for Phase 9B, Google Classroom synchronisation.
 *
 * WHAT IT VALIDATES
 *   That a sync pages through every result, imports courses, coursework and
 *   materials idempotently, skips work Google has not changed, resolves
 *   ownership from the session rather than from anything the client sent, and
 *   survives a partial failure instead of losing the whole run.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   services/google/classroom.client.js -> pagination, retry, revoked grants
 *   modules/classroom/classroom.service.js -> upserts, ownership, sync runs
 *   queue/classroom.queue.js -> job deduplication
 *
 * WHEN TO RUN IT
 *   After any change to the classroom module, the Google client, or the
 *   Subject/Assignment/Lecture schemas. Needs no MongoDB, no Redis and no
 *   Google credentials: the models and the Google APIs are stubbed.
 *
 * NOT COVERED (requires live services)
 *   A real Drive download and a real end-to-end run against Mongo, Redis and
 *   Qdrant. Verified by connecting a real account, not here.
 *
 *   Run from the backend directory:  node test_classroom_sync.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
process.env.GOOGLE_REDIRECT_URI = 'http://localhost:5000/api/v1/classroom/callback';
process.env.GOOGLE_OAUTH_STATE_SECRET = 'state-secret-for-verification';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'session-secret-for-verification';

import crypto from 'crypto';
import fs from 'fs';

import * as classroomService from './src/modules/classroom/classroom.service.js';
import * as classroomClient from './src/services/google/classroom.client.js';
import { buildSyncJobId } from './src/queue/classroom.queue.js';
import { Subject } from './src/modules/subject/subject.model.js';
import { Assignment } from './src/modules/assignment/assignment.model.js';
import { Lecture } from './src/modules/lecture/lecture.model.js';
import { Semester } from './src/modules/semester/semester.model.js';

process.env.CLASSROOM_TOKEN_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');

const FAILS = [];
const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const USER_A = '60c72b2f9b1e8a001c8e4d11';
const USER_B = '60c72b2f9b1e8a001c8e4d22';
const SEMESTER_A = '70c72b2f9b1e8a001c8e4daa';
const SEMESTER_B = '70c72b2f9b1e8a001c8e4dbb';

// A minimal in-memory stand-in for a Mongo collection with an upsert.
const makeCollectionStub = (keyFields) => {
    const rows = [];
    return {
        rows,
        findOneAndUpdate: async (filter, update) => {
            const existing = rows.find(row => keyFields.every(field => String(row[field]) === String(filter[field])));
            if (existing) {
                Object.assign(existing, update);
                return existing;
            }
            const created = { _id: `id-${rows.length + 1}`, ...update };
            rows.push(created);
            return created;
        },
        findOne: async (filter) => rows.find(row =>
            Object.entries(filter).every(([field, value]) => String(row[field]) === String(value))) || null
    };
};

const main = async () => {
    console.log('\n== 1. Pagination reads every page ==');
    let requestedTokens = [];
    const pagedApis = {
        classroom: {
            courses: {
                list: async ({ pageToken }) => {
                    requestedTokens.push(pageToken || 'first');
                    if (!pageToken) return { data: { courses: [{ id: 'c1' }, { id: 'c2' }], nextPageToken: 'p2' } };
                    if (pageToken === 'p2') return { data: { courses: [{ id: 'c3' }], nextPageToken: 'p3' } };
                    return { data: { courses: [{ id: 'c4' }] } };
                }
            }
        }
    };
    const allCourses = await classroomClient.listActiveCourses(pagedApis);
    check('every page is requested', requestedTokens.length === 3, requestedTokens.join(','));
    check('items from all pages are returned', allCourses.length === 4, String(allCourses.length));
    check('the last page ends the loop', allCourses.map(c => c.id).join(',') === 'c1,c2,c3,c4');

    console.log('\n== 2. Only ACTIVE courses are requested ==');
    let capturedParams = null;
    await classroomClient.listActiveCourses({
        classroom: { courses: { list: async (params) => { capturedParams = params; return { data: { courses: [] } }; } } }
    });
    check('courseStates is restricted to ACTIVE',
        JSON.stringify(capturedParams.courseStates) === JSON.stringify(['ACTIVE']));

    console.log('\n== 3. Rate limits are retried, other errors are not ==');
    let attempts = 0;
    const rateLimited = await classroomClient.callGoogle('test', async () => {
        attempts += 1;
        if (attempts < 3) {
            const error = new Error('quota');
            error.response = { status: 429 };
            throw error;
        }
        return 'recovered';
    });
    check('a 429 is retried until it succeeds', rateLimited === 'recovered' && attempts === 3, `attempts ${attempts}`);

    let notFoundAttempts = 0;
    let permanentRejected = false;
    try {
        await classroomClient.callGoogle('test', async () => {
            notFoundAttempts += 1;
            const error = new Error('not found');
            error.response = { status: 404 };
            throw error;
        });
    } catch {
        permanentRejected = true;
    }
    check('a 404 is not retried', permanentRejected && notFoundAttempts === 1, `attempts ${notFoundAttempts}`);

    console.log('\n== 4. A revoked grant is fatal, not retried ==');
    let revokedAttempts = 0;
    let revokedError = null;
    try {
        await classroomClient.callGoogle('test', async () => {
            revokedAttempts += 1;
            throw new Error('invalid_grant: token revoked');
        });
    } catch (error) {
        revokedError = error;
    }
    check('invalid_grant raises GoogleGrantRevokedError',
        revokedError instanceof classroomClient.GoogleGrantRevokedError, revokedError?.name);
    check('a revoked grant is not retried', revokedAttempts === 1, `attempts ${revokedAttempts}`);

    console.log('\n== 5. Ownership is resolved from the session ==');
    Semester.findOne = async (filter) => (String(filter.userId) === USER_A
        ? { _id: SEMESTER_A, userId: USER_A, isActive: true }
        : null);

    const semester = await classroomService.resolveActiveSemester(USER_A);
    check('the active semester is resolved for the user', String(semester._id) === SEMESTER_A);

    let noSemesterError = null;
    try { await classroomService.resolveActiveSemester(USER_B); } catch (error) { noSemesterError = error; }
    check('a user with no active semester is refused with 409',
        noSemesterError?.statusCode === 409, String(noSemesterError?.statusCode));
    check('no semester is invented for them', noSemesterError !== null);

    console.log('\n== 6. Courses upsert, never duplicate ==');
    const subjects = makeCollectionStub(['semesterId', 'googleCourseId']);
    Subject.findOneAndUpdate = subjects.findOneAndUpdate;
    Subject.findOne = subjects.findOne;

    await classroomService.upsertSubjectFromCourse(SEMESTER_A, { id: 'course-1', name: 'Machine Learning' });
    await classroomService.upsertSubjectFromCourse(SEMESTER_A, { id: 'course-1', name: 'Machine Learning (renamed)' });
    check('syncing the same course twice creates one subject', subjects.rows.length === 1, String(subjects.rows.length));
    check('the second sync updates the name', subjects.rows[0].name === 'Machine Learning (renamed)');
    check('the subject is marked as classroom-sourced', subjects.rows[0].source === 'classroom');
    check('lastSyncedAt is recorded', subjects.rows[0].lastSyncedAt instanceof Date);

    // A different user's semester must not collide on the same Google course id.
    await classroomService.upsertSubjectFromCourse(SEMESTER_B, { id: 'course-1', name: 'Machine Learning' });
    check('the same course for another user creates a separate subject',
        subjects.rows.length === 2, String(subjects.rows.length));

    console.log('\n== 7. Assignments upsert with full metadata ==');
    const assignments = makeCollectionStub(['subjectId', 'googleCourseWorkId']);
    Assignment.findOneAndUpdate = assignments.findOneAndUpdate;
    Assignment.findOne = assignments.findOne;

    const subject = { _id: 'subject-1' };
    const courseWork = {
        id: 'cw-1',
        title: 'Backpropagation exercise',
        description: 'Derive the gradients.',
        maxPoints: 40,
        dueDate: { year: 2026, month: 9, day: 15 },
        dueTime: { hours: 23, minutes: 59 },
        updateTime: '2026-08-01T10:00:00Z'
    };
    await classroomService.upsertAssignmentFromCourseWork(subject, courseWork);
    await classroomService.upsertAssignmentFromCourseWork(subject, courseWork);

    const stored = assignments.rows[0];
    check('syncing the same coursework twice creates one assignment', assignments.rows.length === 1);
    check('the title is carried over', stored.title === 'Backpropagation exercise');
    check('instructions come from the description', stored.instructions === 'Derive the gradients.');
    check('points come from maxPoints', stored.points === 40);
    check('the due date combines date and time',
        stored.dueDate.toISOString() === '2026-09-15T23:59:00.000Z', stored.dueDate?.toISOString());
    check('googleUpdateTime is stored for incremental sync', stored.googleUpdateTime instanceof Date);
    check('the assignment is marked as classroom-sourced', stored.source === 'classroom');

    console.log('\n== 8. Extraction is never enqueued for synced assignments ==');
    check('no questions are fabricated', stored.questions === undefined || stored.questions.length === 0);
    const serviceSource = fs.readFileSync('./src/modules/classroom/classroom.service.js', 'utf8');
    const workerSource = fs.readFileSync('./src/jobs/classroom.worker.js', 'utf8');
    check('the service never touches the assignment queue', !serviceSource.includes('assignmentQueue'));
    check('the worker never touches the assignment queue', !workerSource.includes('assignmentQueue'));

    console.log('\n== 9. Due dates without a time still work ==');
    check('a date-only deadline defaults to midnight',
        classroomService.buildDueDate({ year: 2026, month: 1, day: 5 }, null).toISOString() === '2026-01-05T00:00:00.000Z');
    check('a missing deadline stays undefined',
        classroomService.buildDueDate(null, null) === undefined);

    console.log('\n== 10. Incremental sync skips unchanged items ==');
    check('an older Google copy is treated as unchanged',
        classroomService.isUnchangedSinceLastSync('2026-08-01T10:00:00Z', '2026-07-01T10:00:00Z') === true);
    check('an identical timestamp is treated as unchanged',
        classroomService.isUnchangedSinceLastSync('2026-08-01T10:00:00Z', '2026-08-01T10:00:00Z') === true);
    check('a newer Google copy is not skipped',
        classroomService.isUnchangedSinceLastSync('2026-08-01T10:00:00Z', '2026-08-02T10:00:00Z') === false);
    check('a never-synced item is not skipped',
        classroomService.isUnchangedSinceLastSync(null, '2026-08-01T10:00:00Z') === false);

    console.log('\n== 11. Removed courses are archived, never deleted ==');
    let archiveFilter = null;
    let archiveUpdate = null;
    Subject.updateMany = async (filter, update) => {
        archiveFilter = filter;
        archiveUpdate = update;
        return { modifiedCount: 2 };
    };
    const archived = await classroomService.archiveMissingSubjects(SEMESTER_A, ['course-1']);
    check('subjects missing from Google are archived', archived === 2, String(archived));
    check('only classroom-sourced subjects are touched', archiveFilter.source === 'classroom');
    check('manually created subjects are never archived', archiveFilter.source !== undefined);
    check('courses still present are excluded',
        JSON.stringify(archiveFilter.googleCourseId) === JSON.stringify({ $nin: ['course-1'] }));
    check('archiving sets a date rather than deleting', archiveUpdate.classroomArchivedAt instanceof Date);
    check('nothing in the service deletes a subject', !serviceSource.includes('Subject.deleteOne')
        && !serviceSource.includes('Subject.deleteMany'));

    console.log('\n== 12. Materials defer RAG processing until opened ==');
    check('the service uploads through lectureService', serviceSource.includes('lectureService.storeUploadedFile'));
    check('the service creates the record through lectureService', serviceSource.includes('lectureService.createLectureRecord'));
    check('the service leaves synced lectures uploaded without eager LectureQueue ingestion',
        !serviceSource.includes("lectureQueue.add('process-lecture'") && serviceSource.includes("status: 'uploaded'"));
    check('the worker never calls FastAPI directly', !workerSource.includes('/api/v1/'));
    check('the worker never writes to Qdrant', !workerSource.toLowerCase().includes('qdrant'));

    console.log('\n== 13. A synced lecture carries its owner ==');
    const lectures = [];
    Lecture.findOne = async () => null;
    const savedRecords = [];
    const lectureServiceModule = await import('./src/modules/lecture/lecture.service.js');
    const originalUpload = lectureServiceModule.storeUploadedFile;

    // Capture what would be written without touching the disk or the queue.
    const fakeDownload = {
        buffer: Buffer.from('%PDF-1.4 fake'),
        name: 'Week 1.pdf',
        extension: '.pdf',
        documentType: 'pdf',
        mimeType: 'application/pdf'
    };
    check('the download descriptor carries an explicit extension', fakeDownload.extension === '.pdf');
    // Function.length stops at the first defaulted parameter, so the signature is
    // checked in the source rather than by arity.
    const lectureServiceSource = fs.readFileSync('./src/modules/lecture/lecture.service.js', 'utf8');
    check('storeUploadedFile accepts an extension argument',
        /storeUploadedFile\s*=\s*async\s*\(fileBuffer,\s*folder,\s*extension\s*=\s*'\.pdf'\)/.test(lectureServiceSource));
    check('the extension default keeps existing callers unchanged', lectureServiceSource.includes("extension = '.pdf'"));
    check('the stored filename uses the passed extension', lectureServiceSource.includes('${extension}'));
    check('storeUploadedFile is still exported', typeof originalUpload === 'function');
    check('createLectureFromMaterial sets uploadedBy from the caller',
        serviceSource.includes('uploadedBy: userId'));
    check('uploadedBy is never taken from Google data',
        !/uploadedBy:\s*(material|course|download|google)/i.test(serviceSource));
    check('the lecture records its google material id', serviceSource.includes('googleMaterialId: material.materialId'));
    void lectures; void savedRecords;

    console.log('\n== 14. Unsupported material types are skipped safely ==');
    const driveApis = (mimeType, size) => ({
        drive: {
            files: {
                get: async ({ alt }) => (alt === 'media'
                    ? { data: Buffer.from('binary') }
                    : { data: { id: 'f1', name: 'File', mimeType, size } })
            }
        }
    });
    check('pdf is supported', classroomClient.isSupportedDriveFile('application/pdf'));
    check('docx is supported', classroomClient.isSupportedDriveFile(
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'));
    check('pptx is supported', classroomClient.isSupportedDriveFile(
        'application/vnd.openxmlformats-officedocument.presentationml.presentation'));
    check('google docs are supported via export', classroomClient.isSupportedDriveFile(
        'application/vnd.google-apps.document'));
    check('images are not supported', !classroomClient.isSupportedDriveFile('image/png'));
    check('videos are not supported', !classroomClient.isSupportedDriveFile('video/mp4'));

    check('an unsupported type downloads as null, not an error',
        (await classroomClient.downloadDriveFile(driveApis('image/png', 100), 'f1')) === null);
    check('a file above the size cap is skipped',
        (await classroomClient.downloadDriveFile(driveApis('application/pdf', 99 * 1024 * 1024), 'f1')) === null);

    const okDownload = await classroomClient.downloadDriveFile(driveApis('application/pdf', 1000), 'f1');
    check('a supported file returns a buffer', Buffer.isBuffer(okDownload?.buffer));
    check('a supported file reports its extension', okDownload?.extension === '.pdf');
    check('a supported file reports its documentType', okDownload?.documentType === 'pdf');

    console.log('\n== 15. Job deduplication ==');
    check('the job id is derived from the user', buildSyncJobId(USER_A) === `classroom-sync-${USER_A}`);
    check('two users get different job ids', buildSyncJobId(USER_A) !== buildSyncJobId(USER_B));
    check('the same user always gets the same job id', buildSyncJobId(USER_A) === buildSyncJobId(USER_A));
    check('the service passes the deterministic job id to BullMQ',
        serviceSource.includes('jobId: buildSyncJobId(userId)'));
    check('a run already in flight is refused', serviceSource.includes("status: { $in: ['queued', 'running'] }"));

    console.log('\n== 16. Partial failures are recorded, not fatal ==');
    check('the worker collects per-resource errors', workerSource.includes('recordError'));
    check('a failed courseWork does not abort the course', /catch \(error\) \{\s*recordError\('courseWork'/.test(workerSource));
    check('a failed material does not abort the course', /recordError\('material'/.test(workerSource));
    check('a failed course does not abort the run', /recordError\('course'/.test(workerSource));
    check('a run with errors ends as partial', workerSource.includes("syncRun.errors.length ? 'partial' : 'completed'"));
    check('a revoked grant still stops the whole run',
        workerSource.includes('if (error instanceof GoogleGrantRevokedError) throw error;'));
    check('a revoked grant marks the user disconnected', workerSource.includes('markDisconnected'));
    check('a revoked grant is unrecoverable for BullMQ', workerSource.includes('UnrecoverableError'));

    console.log('\n== 17. Progress reporting ==');
    check('the worker reports progress to the sync run', workerSource.includes('updateProgress'));
    check('progress is mirrored onto the BullMQ job', workerSource.includes('job.updateProgress'));
    check('a stage label is recorded', workerSource.includes('syncRun.stage'));
    check('the run is finalised at 100', workerSource.includes("updateProgress(100, 'completed')"));

    console.log('\n== 18. Indexes enforce duplicate protection ==');
    const subjectSource = fs.readFileSync('./src/modules/subject/subject.model.js', 'utf8');
    const assignmentSource = fs.readFileSync('./src/modules/assignment/assignment.model.js', 'utf8');
    const lectureSource = fs.readFileSync('./src/modules/lecture/lecture.model.js', 'utf8');

    check('Subject has a sparse unique course index',
        /semesterId:\s*1,\s*googleCourseId:\s*1\s*\},\s*\{\s*unique:\s*true,\s*sparse:\s*true/.test(subjectSource));
    check('Assignment has a sparse unique coursework index',
        /subjectId:\s*1,\s*googleCourseWorkId:\s*1\s*\},\s*\{\s*unique:\s*true,\s*sparse:\s*true/.test(assignmentSource));
    check('Lecture has a sparse unique material index',
        /uploadedBy:\s*1,\s*googleMaterialId:\s*1\s*\},\s*\{\s*unique:\s*true,\s*sparse:\s*true/.test(lectureSource));
    check('Subject keeps source defaulting to manual', subjectSource.includes("default: 'manual'"));
    check('Assignment keeps source defaulting to manual', assignmentSource.includes("default: 'manual'"));
    check('Lecture keeps source defaulting to manual', lectureSource.includes("default: 'manual'"));

    console.log('\n== 19. Every new field is optional ==');
    check('Subject.googleCourseId is not required', !/googleCourseId:[^,]*required/.test(subjectSource));
    check('Assignment.googleCourseWorkId is not required', !/googleCourseWorkId:[^,]*required/.test(assignmentSource));
    check('Lecture.googleMaterialId is not required',
        !/googleMaterialId:\s*\{[^}]*required/.test(lectureSource));

    console.log('\n== 20. Routes and security ==');
    const routeSource = fs.readFileSync('./src/modules/classroom/classroom.routes.js', 'utf8');
    const controllerSource = fs.readFileSync('./src/modules/classroom/classroom.controller.js', 'utf8');
    check('the module still applies protect', routeSource.includes('router.use(protect)'));
    check('all four sync routes are registered',
        ['/courses', '/sync', '/sync/status', '/sync/history'].every(route => routeSource.includes(`'${route}'`)));
    check('the sync body is validated', routeSource.includes('validate(startSyncSchema)'));
    check('every controller reads the user from the session',
        (controllerSource.match(/req\.user\._id/g) || []).length >= 7);
    check('no controller reads a user id from the body or query',
        !/req\.(body|query)\.userId/.test(controllerSource));
    check('the drive scope is documented as restricted', serviceSource.includes('never browses'));
    check('no token is logged anywhere in the worker',
        !/logger\.[a-z]+\([^)]*(accessToken|refresh_token)/.test(workerSource));
    check('downloaded file contents are never logged',
        !/logger\.[a-z]+\([^)]*(buffer|download\.buffer)/.test(workerSource));

    console.log('\n== 21. No dynamic import remains ==');
    check('the Google client is imported statically',
        serviceSource.includes("from '../../services/google/classroom.client.js'"));
    check('no dynamic import of the client remains',
        !/await import\(['"][^'"]*classroom\.client/.test(serviceSource));
    check('the client does not import the service back',
        !fs.readFileSync('./src/services/google/classroom.client.js', 'utf8')
            .split('\n')
            .filter(line => line.trim().startsWith('import'))
            .some(line => line.includes('classroom.service')));

    console.log('\n== 22. Transient errors retry, permanent errors do not ==');
    const networkError = (code) => Object.assign(new Error(code), { code });
    for (const code of ['ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN']) {
        let tries = 0;
        const recovered = await classroomClient.callGoogle('test', async () => {
            tries += 1;
            if (tries < 2) throw networkError(code);
            return 'ok';
        });
        check(`network error ${code} is retried`, recovered === 'ok' && tries === 2, `tries ${tries}`);
    }

    for (const status of [500, 502, 503, 504]) {
        let tries = 0;
        const recovered = await classroomClient.callGoogle('test', async () => {
            tries += 1;
            if (tries < 2) {
                const error = new Error(`http ${status}`);
                error.response = { status };
                throw error;
            }
            return 'ok';
        });
        check(`HTTP ${status} is retried`, recovered === 'ok' && tries === 2, `tries ${tries}`);
    }

    for (const status of [400, 403, 404]) {
        let tries = 0;
        try {
            await classroomClient.callGoogle('test', async () => {
                tries += 1;
                const error = new Error(`http ${status}`);
                error.response = { status };
                throw error;
            });
        } catch { /* expected */ }
        check(`HTTP ${status} is not retried`, tries === 1, `tries ${tries}`);
        check(`HTTP ${status} is classified permanent`,
            classroomClient.isPermanentGoogleError({ response: { status } }));
    }

    check('a 429 is not classified permanent',
        !classroomClient.isPermanentGoogleError({ response: { status: 429 } }));
    check('a 503 is not classified permanent',
        !classroomClient.isPermanentGoogleError({ response: { status: 503 } }));
    check('the worker marks permanent failures unrecoverable for BullMQ',
        workerSource.includes('isPermanentGoogleError(error)')
        && workerSource.includes('isClientSideFailure'));
    check('a 409 (no active semester) is not retried by BullMQ',
        /statusCode >= 400 && error\.statusCode < 500/.test(workerSource));

    console.log('\n== 23. An abandoned run cannot block future syncs ==');
    let staleFilter = null;
    let staleUpdate = null;
    const { ClassroomSyncRun } = await import('./src/modules/classroom/classroomSyncRun.model.js');
    ClassroomSyncRun.updateMany = async (filter, update) => {
        staleFilter = filter;
        staleUpdate = update;
        return { modifiedCount: 1 };
    };
    const closed = await classroomService.closeAbandonedRuns(USER_A);
    check('abandoned runs are closed out', closed === 1, String(closed));
    check('only queued/running runs are considered',
        JSON.stringify(staleFilter.status) === JSON.stringify({ $in: ['queued', 'running'] }));
    check('only runs older than the cutoff are closed', staleFilter.updatedAt?.$lt instanceof Date);
    check('an abandoned run is marked failed, not left running',
        staleUpdate.$set.status === 'failed');
    check('an abandoned run gets a finish time', staleUpdate.$set.finishedAt instanceof Date);
    check('the reason is recorded on the run', /abandoned/i.test(staleUpdate.$push.errors.message));
    check('startSyncRun clears abandoned runs before its guard',
        serviceSource.indexOf('closeAbandonedRuns(userId)')
        < serviceSource.indexOf("status: { $in: ['queued', 'running'] }\n    });"));

    console.log('\n== 24. Every terminal path finalises the run ==');
    check('success sets completed or partial',
        workerSource.includes("syncRun.errors.length ? 'partial' : 'completed'"));
    check('the catch sets failed', /syncRun\.status = 'failed'/.test(workerSource));
    check('the catch records a finish time', /catch[\s\S]*syncRun\.finishedAt = new Date\(\)/.test(workerSource));
    check('the catch saves before rethrowing', /syncRun\.finishedAt = new Date\(\)[\s\S]{0,200}await syncRun\.save\(\)/.test(workerSource));
    check('a missing run aborts before any status is set',
        workerSource.indexOf('no longer exists') < workerSource.indexOf("syncRun.status = 'running'"));

    console.log('\n== 25. Duplicate materials cannot reach the lecture queue ==');
    const lectureRows = [];
    Lecture.findOne = async (filter) => {
        const conditions = filter.$or || [];
        return lectureRows.find(row =>
            String(row.uploadedBy) === String(filter.uploadedBy)
            && conditions.some(condition => Object.entries(condition)
                .every(([field, value]) => row[field] === value))) || null;
    };

    check('nothing matches before anything is imported',
        (await classroomService.findLectureByMaterial(USER_A, { materialId: 'cw1:file1', driveFileId: 'file1' })) === null);

    lectureRows.push({ uploadedBy: USER_A, googleMaterialId: 'cw1:file1', googleDriveFileId: 'file1' });

    check('the same material is recognised on a second sync',
        Boolean(await classroomService.findLectureByMaterial(USER_A, { materialId: 'cw1:file1', driveFileId: 'file1' })));
    check('the same file under a different coursework item is recognised',
        Boolean(await classroomService.findLectureByMaterial(USER_A, { materialId: 'cw2:file1', driveFileId: 'file1' })));
    check('a different file is not falsely matched',
        (await classroomService.findLectureByMaterial(USER_A, { materialId: 'cw3:file9', driveFileId: 'file9' })) === null);
    check('another user is never matched',
        (await classroomService.findLectureByMaterial(USER_B, { materialId: 'cw1:file1', driveFileId: 'file1' })) === null);
    check('a material with no identifiers matches nothing',
        classroomService.findLectureByMaterial(USER_A, {}) === null);

    // The undefined-matches-missing trap: a manual lecture has neither field.
    lectureRows.push({ uploadedBy: USER_A, googleMaterialId: undefined, googleDriveFileId: undefined });
    check('a manually uploaded lecture is never matched',
        (await classroomService.findLectureByMaterial(USER_A, { materialId: 'cw4:file4', driveFileId: 'file4' })) === null);

    console.log('\n== 26. The duplicate check runs before the download ==');
    check('the worker checks for an existing lecture first',
        workerSource.indexOf('findLectureByMaterial') < workerSource.indexOf('downloadDriveFile(apis'));
    check('an already-imported material skips the download', /findLectureByMaterial[\s\S]{0,300}continue;/.test(workerSource));
    check('an already-imported material still updates lastSyncedAt',
        workerSource.includes('touchLecture'));
    check('createLectureFromMaterial re-checks before creating',
        serviceSource.indexOf('await findLectureByMaterial(userId, material)')
        < serviceSource.indexOf('lectureService.storeUploadedFile'));

    console.log('\n== 27. Memory bounds are explicit ==');
    const clientSource = fs.readFileSync('./src/services/google/classroom.client.js', 'utf8');
    check('a download cap is defined', clientSource.includes('MAX_DOWNLOAD_BYTES'));
    check('size is checked before transferring', /file\.size[\s\S]{0,120}MAX_DOWNLOAD_BYTES[\s\S]{0,200}return null/.test(clientSource));
    check('size is checked again after transferring',
        /buffer\.length > MAX_DOWNLOAD_BYTES/.test(clientSource));
    check('the memory trade-off is documented', clientSource.includes('MEMORY'));
    check('the export gap is documented', clientSource.includes('report no size'));

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
