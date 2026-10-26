import { google } from 'googleapis';
import logger from '../../utils/logger.js';

/**
 * Thin wrapper over the Google Classroom and Drive APIs.
 *
 * This module holds no credentials and never refreshes anything. The caller
 * obtains an access token from classroom.service.js and passes it in, which
 * keeps all OAuth handling in one place and avoids a circular import between
 * the two modules.
 */

// Google caps page size at 100 for these endpoints.
const PAGE_SIZE = 100;

// A course with more pages than this almost certainly means a pagination bug,
// not a real course. Stopping is safer than looping forever against a quota.
const MAX_PAGES = 50;

const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024;

const RETRYABLE_STATUS_CODES = [429, 500, 502, 503, 504];

/**
 * Raised when Google says the grant is gone. Retrying cannot help: the user has
 * to reconnect, so the worker marks them disconnected instead of burning
 * attempts.
 */
export class GoogleGrantRevokedError extends Error {
    constructor(message) {
        super(message);
        this.name = 'GoogleGrantRevokedError';
    }
}

export const createGoogleApis = (accessToken) => {
    const auth = new google.auth.OAuth2();
    auth.setCredentials({ access_token: accessToken });
    return {
        classroom: google.classroom({ version: 'v1', auth }),
        drive: google.drive({ version: 'v3', auth })
    };
};

// A dropped connection or a DNS blip is worth another attempt. googleapis puts
// an HTTP status in `code` for API errors and a string like 'ECONNRESET' there
// for transport errors, so the two cases are read separately.
const TRANSIENT_NETWORK_CODES = [
    'ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED', 'ENOTFOUND',
    'EAI_AGAIN', 'EPIPE', 'ERR_STREAM_PREMATURE_CLOSE'
];

export const readHttpStatus = (error) => {
    const status = error?.response?.status ?? error?.status ?? error?.code;
    return Number.isFinite(Number(status)) ? Number(status) : null;
};

const isTransientError = (error) => {
    if (RETRYABLE_STATUS_CODES.includes(readHttpStatus(error))) {
        return true;
    }
    // Google also reports quota problems as a 403 with a specific reason.
    const reason = error?.errors?.[0]?.reason || error?.response?.data?.error?.errors?.[0]?.reason;
    if (reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded') {
        return true;
    }
    return typeof error?.code === 'string' && TRANSIENT_NETWORK_CODES.includes(error.code);
};

const isGrantRevoked = (error) => {
    const message = String(error?.message || '');
    return message.includes('invalid_grant') || readHttpStatus(error) === 401;
};

/**
 * Errors that another attempt cannot fix: a malformed request, a scope we were
 * not granted, or something that is simply not there.
 */
export const isPermanentGoogleError = (error) => [400, 403, 404].includes(readHttpStatus(error));

const wait = (milliseconds) => new Promise(resolve => setTimeout(resolve, milliseconds));

/**
 * Runs a Google call, backing off when Google asks us to slow down.
 *
 * The retry lives here rather than in BullMQ because a BullMQ retry restarts
 * the whole sync. Backing off around one call keeps the rest of the run intact.
 */
export const callGoogle = async (description, operation, maxAttempts = 4) => {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
            return await operation();
        } catch (error) {
            if (isGrantRevoked(error)) {
                throw new GoogleGrantRevokedError(`Google access was revoked during ${description}.`);
            }
            if (!isTransientError(error) || attempt === maxAttempts) {
                throw error;
            }
            const delayMs = 1000 * (2 ** (attempt - 1));
            logger.warn(`Google rate limited ${description}; retrying in ${delayMs}ms (attempt ${attempt}).`);
            await wait(delayMs);
        }
    }
    throw new Error(`Exhausted retries for ${description}.`);
};

/**
 * Walks every page of a Google list endpoint.
 *
 * Google returns at most 100 items per page. Reading only the first page is the
 * classic bug here: a user with 30 assignments would silently see some of them.
 */
const listAllPages = async (description, fetchPage, readItems) => {
    const collected = [];
    let pageToken;
    let pagesRead = 0;

    do {
        const response = await callGoogle(description, () => fetchPage(pageToken));
        collected.push(...(readItems(response.data) || []));
        pageToken = response.data.nextPageToken;
        pagesRead += 1;

        if (pagesRead >= MAX_PAGES && pageToken) {
            logger.warn(`${description} stopped after ${MAX_PAGES} pages; results may be incomplete.`);
            break;
        }
    } while (pageToken);

    return collected;
};

export const listActiveCourses = (apis) =>
    listAllPages(
        'courses.list',
        (pageToken) => apis.classroom.courses.list({
            courseStates: ['ACTIVE'],
            pageSize: PAGE_SIZE,
            pageToken
        }),
        (data) => data.courses
    );

export const listCourseWork = (apis, courseId) =>
    listAllPages(
        `courseWork.list(${courseId})`,
        (pageToken) => apis.classroom.courses.courseWork.list({
            courseId,
            pageSize: PAGE_SIZE,
            pageToken
        }),
        (data) => data.courseWork
    );

export const listCourseWorkMaterials = (apis, courseId) =>
    listAllPages(
        `courseWorkMaterials.list(${courseId})`,
        (pageToken) => apis.classroom.courses.courseWorkMaterials.list({
            courseId,
            pageSize: PAGE_SIZE,
            pageToken
        }),
        (data) => data.courseWorkMaterial
    );

export const listAnnouncements = (apis, courseId) =>
    listAllPages(
        `announcements.list(${courseId})`,
        (pageToken) => apis.classroom.courses.announcements.list({
            courseId,
            pageSize: PAGE_SIZE,
            pageToken
        }),
        (data) => data.announcements
    );

// ---------------------------------------------------------------------------
// Drive
// ---------------------------------------------------------------------------
// Only files already attached to Classroom coursework are ever fetched. Nothing
// here browses or searches the user's Drive.

const BINARY_MIME_TYPES = {
    'application/pdf': { extension: '.pdf', documentType: 'pdf' },
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { extension: '.docx', documentType: 'docx' },
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': { extension: '.pptx', documentType: 'pptx' }
};

// Google-native documents hold no bytes of their own and must be exported.
const EXPORTABLE_MIME_TYPES = {
    'application/vnd.google-apps.document': {
        exportAs: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        extension: '.docx',
        documentType: 'docx'
    },
    'application/vnd.google-apps.presentation': {
        exportAs: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        extension: '.pptx',
        documentType: 'pptx'
    }
};

export const describeDriveFile = async (apis, driveFileId) => {
    const response = await callGoogle(
        `drive.files.get(${driveFileId})`,
        () => apis.drive.files.get({ fileId: driveFileId, fields: 'id, name, mimeType, size' })
    );
    return response.data;
};

export const isSupportedDriveFile = (mimeType) =>
    Boolean(BINARY_MIME_TYPES[mimeType] || EXPORTABLE_MIME_TYPES[mimeType]);

export const describeSupportedType = (mimeType) =>
    BINARY_MIME_TYPES[mimeType] || EXPORTABLE_MIME_TYPES[mimeType] || null;

/**
 * Downloads one Drive file as a Buffer.
 *
 * Returns null for anything StudyMate cannot process, so the caller can record
 * it as skipped and carry on rather than failing the whole sync.
 *
 * MEMORY
 *   The file is held in memory rather than streamed, because everything
 *   downstream takes a Buffer: `lectureService.storeUploadedFile` writes one
 *   with `fs.writeFileSync`. Streaming would mean changing that shared function,
 *   which manual uploads also use.
 *
 *   The exposure is bounded rather than unlimited. Drive reports the size before
 *   any bytes move, so an oversized binary file is rejected without being
 *   fetched; the worker processes materials one at a time; and the queue runs at
 *   concurrency 2. Steady-state worst case is therefore about 2 x 25 MB.
 *
 *   One gap remains: Google-native documents report no size, so an exported Doc
 *   or Slides deck is only measured after transfer. The post-transfer check
 *   still discards it, but the bytes were in memory first.
 */
export const downloadDriveFile = async (apis, driveFileId) => {
    const file = await describeDriveFile(apis, driveFileId);
    const binary = BINARY_MIME_TYPES[file.mimeType];
    const exportable = EXPORTABLE_MIME_TYPES[file.mimeType];

    if (!binary && !exportable) {
        return null;
    }

    if (file.size && Number(file.size) > MAX_DOWNLOAD_BYTES) {
        logger.warn(`Drive file ${driveFileId} is ${file.size} bytes, above the download cap. Skipping.`);
        return null;
    }

    const response = await callGoogle(
        `drive download(${driveFileId})`,
        () => (binary
            ? apis.drive.files.get({ fileId: driveFileId, alt: 'media' }, { responseType: 'arraybuffer' })
            : apis.drive.files.export({ fileId: driveFileId, mimeType: exportable.exportAs }, { responseType: 'arraybuffer' }))
    );

    const buffer = Buffer.from(response.data);
    if (buffer.length > MAX_DOWNLOAD_BYTES) {
        logger.warn(`Drive file ${driveFileId} exceeded the download cap after transfer. Skipping.`);
        return null;
    }

    const descriptor = binary || exportable;
    return {
        buffer,
        name: file.name,
        extension: descriptor.extension,
        documentType: descriptor.documentType,
        mimeType: binary ? file.mimeType : exportable.exportAs
    };
};
