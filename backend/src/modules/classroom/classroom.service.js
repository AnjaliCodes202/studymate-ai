import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';

import AppError from '../../utils/AppError.js';
import logger from '../../utils/logger.js';
import { User } from '../user/user.model.js';
import { Semester } from '../semester/semester.model.js';
import { Subject } from '../subject/subject.model.js';
import { Assignment } from '../assignment/assignment.model.js';
import { Lecture } from '../lecture/lecture.model.js';
import * as lectureService from '../lecture/lecture.service.js';
import { classroomQueue, buildSyncJobId } from '../../queue/classroom.queue.js';
import { createGoogleApis, listActiveCourses } from '../../services/google/classroom.client.js';
import { ClassroomConnection } from './classroomConnection.model.js';
import { ClassroomSyncRun } from './classroomSyncRun.model.js';

/**
 * Google Classroom OAuth (Phase 9A).
 *
 * This module owns the Google grant and nothing else. It is not a second login
 * system: StudyMate identity still comes from the session cookie that
 * auth.middleware.js validates. A Google grant only adds read access to the
 * user's Classroom data.
 */

// Read-only throughout. StudyMate imports from Classroom and never writes back,
// so no scope here can modify a course.
//
// drive.readonly is required to download the files attached to coursework;
// Classroom itself only hands out Drive file ids, not their contents. Google
// grants that scope over the whole Drive, so StudyMate deliberately restricts
// itself to files reached through a Classroom material and never browses or
// searches Drive. See classroom.client.js.
export const CLASSROOM_SCOPES = [
    'https://www.googleapis.com/auth/classroom.courses.readonly',
    'https://www.googleapis.com/auth/classroom.coursework.me.readonly',
    'https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly',
    'https://www.googleapis.com/auth/drive.readonly',
    'https://www.googleapis.com/auth/userinfo.email'
];

// Long enough to finish a consent screen, short enough that a leaked link dies.
const STATE_LIFETIME_SECONDS = 600;

const ENCRYPTION_ALGORITHM = 'aes-256-gcm';
const ENCRYPTION_KEY_BYTES = 32;

const readRequiredEnv = (name) => {
    const value = process.env[name];
    if (!value) {
        throw new AppError(`Google Classroom is not configured: ${name} is missing.`, 500);
    }
    return value;
};

// ---------------------------------------------------------------------------
// Token encryption
// ---------------------------------------------------------------------------
// A refresh token is a long-lived credential for someone's Google account, so it
// is never written to Mongo in plain text. AES-256-GCM is used rather than plain
// AES because it authenticates the ciphertext: a tampered value fails to decrypt
// instead of silently producing garbage.

const getEncryptionKey = () => {
    const key = Buffer.from(readRequiredEnv('CLASSROOM_TOKEN_ENCRYPTION_KEY'), 'hex');
    if (key.length !== ENCRYPTION_KEY_BYTES) {
        throw new AppError(
            `CLASSROOM_TOKEN_ENCRYPTION_KEY must be ${ENCRYPTION_KEY_BYTES} bytes as hex ` +
            `(${ENCRYPTION_KEY_BYTES * 2} characters).`,
            500
        );
    }
    return key;
};

export const encryptToken = (plainText) => {
    const initialisationVector = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(ENCRYPTION_ALGORITHM, getEncryptionKey(), initialisationVector);
    const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);

    return [
        initialisationVector.toString('hex'),
        cipher.getAuthTag().toString('hex'),
        encrypted.toString('hex')
    ].join(':');
};

export const decryptToken = (storedValue) => {
    const [initialisationVectorHex, authTagHex, encryptedHex] = String(storedValue).split(':');
    if (!initialisationVectorHex || !authTagHex || !encryptedHex) {
        throw new AppError('Stored Google credentials are unreadable. Please reconnect Google Classroom.', 500);
    }

    const decipher = crypto.createDecipheriv(
        ENCRYPTION_ALGORITHM,
        getEncryptionKey(),
        Buffer.from(initialisationVectorHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));

    try {
        return Buffer.concat([
            decipher.update(Buffer.from(encryptedHex, 'hex')),
            decipher.final()
        ]).toString('utf8');
    } catch (error) {
        throw new AppError('Stored Google credentials are unreadable. Please reconnect Google Classroom.', 500);
    }
};

// ---------------------------------------------------------------------------
// OAuth state
// ---------------------------------------------------------------------------
// The state parameter is a short-lived JWT carrying the id of the user who began
// the flow. It is signed with its own secret, never JWT_SECRET: a token signed
// with JWT_SECRET is accepted by auth.middleware.js as a session, so reusing that
// secret here would turn an OAuth state value into a usable login token.

export const createOAuthState = (userId) => {
    const secret = readRequiredEnv('GOOGLE_OAUTH_STATE_SECRET');
    return jwt.sign(
        { userId: userId.toString(), nonce: crypto.randomBytes(16).toString('hex') },
        secret,
        { expiresIn: STATE_LIFETIME_SECONDS }
    );
};

export const verifyOAuthState = (state) => {
    // Read the secret outside the try: a missing secret is a server
    // misconfiguration (500), not an invalid state from the caller (400).
    const secret = readRequiredEnv('GOOGLE_OAUTH_STATE_SECRET');
    try {
        return jwt.verify(state, secret).userId;
    } catch (error) {
        throw new AppError('The Google sign-in link is invalid or has expired. Please try again.', 400);
    }
};

// ---------------------------------------------------------------------------
// Google OAuth flow
// ---------------------------------------------------------------------------

export const createOAuthClient = () => new OAuth2Client(
    readRequiredEnv('GOOGLE_CLIENT_ID'),
    readRequiredEnv('GOOGLE_CLIENT_SECRET'),
    readRequiredEnv('GOOGLE_REDIRECT_URI')
);

export const buildConsentUrl = (userId) => {
    const client = createOAuthClient();
    return client.generateAuthUrl({
        // Google only returns a refresh token when access_type is offline, and
        // only re-issues one when the user is prompted again. Without both, a
        // reconnect would leave us unable to refresh access later.
        access_type: 'offline',
        prompt: 'consent',
        scope: CLASSROOM_SCOPES,
        state: createOAuthState(userId)
    });
};

export const exchangeCodeForTokens = async (code) => {
    const client = createOAuthClient();
    try {
        const { tokens } = await client.getToken(code);
        return tokens;
    } catch (error) {
        logger.warn(`Google rejected an authorization code exchange: ${error.message}`);
        throw new AppError('Google rejected the sign-in attempt. Please try connecting again.', 502);
    }
};

export const fetchGoogleAccount = async (accessToken) => {
    const client = createOAuthClient();
    try {
        const info = await client.getTokenInfo(accessToken);
        return { googleUserId: info.sub, googleEmail: info.email, scopes: info.scopes };
    } catch (error) {
        logger.warn(`Could not read Google token info: ${error.message}`);
        throw new AppError('Could not read the Google account details. Please try connecting again.', 502);
    }
};

// ---------------------------------------------------------------------------
// Connection persistence
// ---------------------------------------------------------------------------

export const saveConnection = async (userId, tokens, account) => {
    if (!tokens.refresh_token) {
        // Happens when the user previously granted access and Google decided not
        // to re-issue a refresh token. Without one we cannot sync later, so this
        // is reported rather than stored as a half-working connection.
        throw new AppError(
            'Google did not return a refresh token. Remove StudyMate from your Google account permissions and connect again.',
            400
        );
    }

    // Upsert keyed on userId, so connecting twice updates the existing grant
    // instead of creating a second one.
    await ClassroomConnection.findOneAndUpdate(
        { userId },
        {
            userId,
            googleUserId: account.googleUserId,
            googleEmail: account.googleEmail,
            refreshTokenEncrypted: encryptToken(tokens.refresh_token),
            accessTokenEncrypted: tokens.access_token ? encryptToken(tokens.access_token) : undefined,
            accessTokenExpiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : undefined,
            scopes: account.scopes && account.scopes.length ? account.scopes : CLASSROOM_SCOPES,
            connectedAt: new Date()
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );
};

/**
 * Safe connection metadata for the API. Returns no tokens of any kind.
 */
export const getConnectionStatus = async (userId) => {
    const connection = await ClassroomConnection.findOne({ userId });
    if (!connection) {
        return { connected: false };
    }

    return {
        connected: true,
        googleEmail: connection.googleEmail,
        connectedAt: connection.connectedAt,
        scopes: connection.scopes
    };
};

export const disconnect = async (userId) => {
    const connection = await ClassroomConnection.findOne({ userId }).select('+refreshTokenEncrypted');
    if (!connection) {
        throw new AppError('Google Classroom is not connected.', 404);
    }

    // Ask Google to drop the grant, but treat failure as non-fatal. If Google is
    // unreachable the user must still be able to disconnect on our side,
    // otherwise a Google outage would trap them in a connected state.
    try {
        await createOAuthClient().revokeToken(decryptToken(connection.refreshTokenEncrypted));
    } catch (error) {
        logger.warn(`Could not revoke Google grant for user ${userId}: ${error.message}`);
    }

    await ClassroomConnection.deleteOne({ userId });
};

/**
 * Returns a usable access token, refreshing it when it has expired.
 *
 * This exists so the sync worker and other integrations can obtain a token
 * without reaching into the stored credentials directly.
 */
export const getAccessToken = async (userId) => {
    const connection = await ClassroomConnection.findOne({ userId })
        .select('+refreshTokenEncrypted +accessTokenEncrypted');
    if (!connection) {
        throw new AppError('Google Classroom is not connected.', 409);
    }

    // Refresh a minute early, so a token cannot expire midway through a request.
    const oneMinuteFromNow = Date.now() + 60 * 1000;
    const currentTokenIsStillValid = connection.accessTokenEncrypted
        && connection.accessTokenExpiresAt
        && connection.accessTokenExpiresAt.getTime() > oneMinuteFromNow;

    if (currentTokenIsStillValid) {
        return decryptToken(connection.accessTokenEncrypted);
    }

    const client = createOAuthClient();
    client.setCredentials({ refresh_token: decryptToken(connection.refreshTokenEncrypted) });

    let credentials;
    try {
        ({ credentials } = await client.refreshAccessToken());
    } catch (error) {
        logger.warn(`Could not refresh Google access token for user ${userId}: ${error.message}`);
        throw new AppError('Google Classroom access has expired. Please reconnect.', 401);
    }

    connection.accessTokenEncrypted = encryptToken(credentials.access_token);
    connection.accessTokenExpiresAt = credentials.expiry_date ? new Date(credentials.expiry_date) : undefined;
    await connection.save();

    return credentials.access_token;
};

export const markDisconnected = async (userId) => {
    await ClassroomConnection.deleteOne({ userId });
};

// ---------------------------------------------------------------------------
// Sync: ownership
// ---------------------------------------------------------------------------

/**
 * Decides which semester imported courses belong to.
 *
 * Google Classroom has no semester concept, and `Subject` has no `userId` of its
 * own — ownership runs Subject -> Semester -> User. The active semester is the
 * only server-side signal for where a course belongs, and resolving it here is
 * what keeps ownership off the client.
 *
 * A user with no active semester is refused rather than having one invented for
 * them, so a sync never silently creates academic structure.
 */
export const resolveActiveSemester = async (userId) => {
    const semester = await Semester.findOne({ userId, isActive: true });
    if (!semester) {
        throw new AppError(
            'Create an active semester before importing Google Classroom courses.',
            409
        );
    }
    return semester;
};

// ---------------------------------------------------------------------------
// Sync: upserts
// ---------------------------------------------------------------------------
// Every write below is an upsert keyed on the Google id. Combined with the
// sparse unique indexes on the models, running a sync twice updates rather than
// duplicates, and two concurrent syncs cannot race a duplicate into existence.

export const upsertSubjectFromCourse = async (semesterId, course) => {
    return Subject.findOneAndUpdate(
        { semesterId, googleCourseId: course.id },
        {
            semesterId,
            googleCourseId: course.id,
            name: course.name || 'Untitled course',
            source: 'classroom',
            lastSyncedAt: new Date(),
            // Clear any previous archive mark: the course is back in the list.
            classroomArchivedAt: null
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );
};

/**
 * Marks imported subjects that Google no longer returns.
 *
 * Nothing is deleted. A course removed from Classroom may still have lectures,
 * Qdrant vectors and chat history behind it, so the record is archived and left
 * in place.
 */
export const archiveMissingSubjects = async (semesterId, seenCourseIds) => {
    const result = await Subject.updateMany(
        {
            semesterId,
            source: 'classroom',
            googleCourseId: { $nin: seenCourseIds },
            classroomArchivedAt: null
        },
        { classroomArchivedAt: new Date() }
    );
    return result.modifiedCount || 0;
};

// Google splits a deadline into a date and an optional time.
export const buildDueDate = (dueDate, dueTime) => {
    if (!dueDate || !dueDate.year) {
        return undefined;
    }
    return new Date(Date.UTC(
        dueDate.year,
        (dueDate.month || 1) - 1,
        dueDate.day || 1,
        dueTime?.hours || 0,
        dueTime?.minutes || 0
    ));
};

/**
 * Creates or updates one assignment from a Classroom courseWork item.
 *
 * Only metadata is written. The extraction queue is deliberately not touched:
 * that worker parses an uploaded document, and a courseWork item has a
 * description rather than a file. Extraction belongs to a later phase.
 */
export const upsertAssignmentFromCourseWork = async (subject, courseWork) => {
    const driveFile = (courseWork.materials || []).find(m => m.driveFile)?.driveFile?.driveFile;
    const fileUrl = driveFile?.alternateLink || undefined;

    return Assignment.findOneAndUpdate(
        { subjectId: subject._id, googleCourseWorkId: courseWork.id },
        {
            subjectId: subject._id,
            googleCourseWorkId: courseWork.id,
            title: courseWork.title || 'Untitled assignment',
            instructions: courseWork.description,
            points: courseWork.maxPoints,
            dueDate: buildDueDate(courseWork.dueDate, courseWork.dueTime),
            source: 'classroom',
            googleUpdateTime: courseWork.updateTime ? new Date(courseWork.updateTime) : undefined,
            lastSyncedAt: new Date(),
            fileUrl
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );
};

export const findAssignmentByCourseWork = (subjectId, googleCourseWorkId) =>
    Assignment.findOne({ subjectId, googleCourseWorkId });

/**
 * True when Google's copy is no newer than what we already stored.
 *
 * Classroom has no delta API, so this comparison is the whole incremental
 * strategy: unchanged items are skipped instead of rewritten.
 */
export const isUnchangedSinceLastSync = (storedUpdateTime, googleUpdateTime) => {
    if (!storedUpdateTime || !googleUpdateTime) {
        return false;
    }
    return new Date(googleUpdateTime).getTime() <= new Date(storedUpdateTime).getTime();
};

/**
 * Turns a downloaded Drive file into a Lecture and hands it to the existing
 * lecture pipeline.
 *
 * The upload controller cannot be reused here because it requires a Multer
 * file on the request. The service functions underneath it can, so a synced
 * material takes exactly the same path as a manual upload from this point on:
 * Cloudinary -> Lecture record -> LectureQueue -> FastAPI -> Qdrant.
 *
 * `uploadedBy` is the field that carries user scoping into Qdrant. It comes from
 * the session-resolved user, never from anything Google sent.
 */
/**
 * Finds a lecture already imported for this material.
 *
 * Matching on the Drive file id as well as the material id matters: Classroom
 * gives materials no id of their own, so one is derived from the owning
 * coursework item. The same file attached to two coursework items therefore
 * produces two material ids, and matching only on those would import the same
 * document twice and write duplicate chunks into Qdrant.
 *
 * The identifiers are collected first so an absent value never becomes
 * `{ googleDriveFileId: undefined }`, which in Mongo matches every manually
 * uploaded lecture.
 */
export const findLectureByMaterial = (userId, material) => {
    const identifiers = [];
    if (material?.materialId) {
        identifiers.push({ googleMaterialId: material.materialId });
    }
    if (material?.driveFileId) {
        identifiers.push({ googleDriveFileId: material.driveFileId });
    }
    if (!identifiers.length) {
        return null;
    }
    return Lecture.findOne({ uploadedBy: userId, $or: identifiers });
};

export const touchLecture = async (lecture) => {
    lecture.lastSyncedAt = new Date();
    await lecture.save();
    return lecture;
};

export const createLectureFromMaterial = async ({ userId, semesterId, subject, material, download }) => {
    // The worker checks this before downloading. Repeated here so the function is
    // safe on its own and so a concurrent run cannot slip a second copy through.
    const existing = await findLectureByMaterial(userId, material);
    if (existing) {
        await touchLecture(existing);
        return { lecture: existing, created: false };
    }

    const stored = await lectureService.storeUploadedFile(download.buffer, 'lectures', download.extension);

    const lecture = await lectureService.createLectureRecord({
        title: material.title || download.name || 'Classroom material',
        description: material.description || '',
        semesterId,
        subjectId: subject._id,
        uploadedBy: userId,
        fileType: download.mimeType,
        fileSize: download.buffer.length,
        fileUrl: stored.url,
        // Legacy persisted field name, holding the local filename. See the note
        // in lecture.controller.js.
        cloudinaryPublicId: stored.filename,
        documentType: download.documentType,
        googleMaterialId: material.materialId,
        googleDriveFileId: material.driveFileId,
        source: 'classroom',
        lastSyncedAt: new Date(),
        status: 'uploaded',
        progress: 0
    });

    lecture.status = 'uploaded';
    await lecture.save();

    // Defer RAG ingestion and summary generation until the student opens this
    // specific material (Notes, Chat, Flashcards, or Quiz), avoiding background
    // processing latency for unused Classroom files.
    return { lecture, created: true };
};

// ---------------------------------------------------------------------------
// Sync: run lifecycle
// ---------------------------------------------------------------------------

// A worker killed mid-sync (deploy, crash, OOM) never reaches its own error
// handler, so its run would stay `running` forever and the guard below would
// then refuse every future sync for that user. Any run left untouched for this
// long is treated as abandoned.
const STALE_RUN_MINUTES = 30;

export const closeAbandonedRuns = async (userId) => {
    const cutoff = new Date(Date.now() - STALE_RUN_MINUTES * 60 * 1000);
    const result = await ClassroomSyncRun.updateMany(
        { userId, status: { $in: ['queued', 'running'] }, updatedAt: { $lt: cutoff } },
        {
            $set: { status: 'failed', finishedAt: new Date() },
            $push: {
                errors: {
                    resource: 'sync',
                    resourceId: String(userId),
                    message: `Sync was abandoned: no progress for ${STALE_RUN_MINUTES} minutes.`,
                    at: new Date()
                }
            }
        }
    );
    return result.modifiedCount || 0;
};

export const startSyncRun = async (userId, courseIds) => {
    const connection = await ClassroomConnection.findOne({ userId });
    if (!connection) {
        throw new AppError('Google Classroom is not connected.', 409);
    }

    // Fail before queueing if the user has nowhere to put the courses.
    const semester = await resolveActiveSemester(userId);

    // If a sync is triggered without an explicit course list (e.g. "Sync now"
    // from Settings), keep it scoped to the Classroom courses already selected
    // for the active semester rather than re-importing every course in Google.
    let resolvedCourseIds = Array.isArray(courseIds) && courseIds.length ? courseIds : null;
    if (!resolvedCourseIds) {
        const imported = await Subject.find({
            semesterId: semester._id,
            source: 'classroom',
            classroomArchivedAt: null
        }).select('googleCourseId');
        const existingCourseIds = imported.map(s => s.googleCourseId).filter(Boolean);
        if (existingCourseIds.length > 0) {
            resolvedCourseIds = existingCourseIds;
        }
    }

    await closeAbandonedRuns(userId);

    const activeRun = await ClassroomSyncRun.findOne({
        userId,
        status: { $in: ['queued', 'running'] }
    });
    if (activeRun) {
        throw new AppError('A Google Classroom sync is already running.', 409);
    }

    const syncRun = await ClassroomSyncRun.create({ userId, status: 'queued', trigger: 'manual' });

    const job = await classroomQueue.add(
        'sync-classroom',
        { userId: userId.toString(), syncRunId: syncRun._id.toString(), courseIds: resolvedCourseIds },
        { jobId: buildSyncJobId(userId) }
    );

    syncRun.jobId = job.id;
    await syncRun.save();

    return syncRun;
};

/**
 * Lists the user's active Google courses for the course-picker, marking which
 * ones StudyMate has already imported. Reads from Google directly rather than
 * from a sync run, so the picker is accurate before the first sync.
 */
export const listCoursesForUser = async (userId) => {
    const accessToken = await getAccessToken(userId);
    const courses = await listActiveCourses(createGoogleApis(accessToken));

    const semester = await Semester.findOne({ userId, isActive: true });
    const importedIds = semester
        ? (await Subject.find({ semesterId: semester._id, source: 'classroom' }).select('googleCourseId'))
            .map(subject => subject.googleCourseId)
        : [];

    return courses.map(course => ({
        id: course.id,
        name: course.name,
        section: course.section,
        descriptionHeading: course.descriptionHeading,
        alreadyImported: importedIds.includes(course.id)
    }));
};

export const getLatestSyncRun = (userId) =>
    ClassroomSyncRun.findOne({ userId }).sort('-createdAt');

export const getSyncHistory = (userId, limit = 10) =>
    ClassroomSyncRun.find({ userId }).sort('-createdAt').limit(Math.min(Number(limit) || 10, 50));
