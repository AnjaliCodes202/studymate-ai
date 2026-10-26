import multer from 'multer';
import AppError from '../utils/AppError.js';

const storage = multer.memoryStorage();

/**
 * The formats the ingestion pipeline can actually extract (technical debt AI-3).
 *
 * This filter used to accept five formats and the extractor could read one, so
 * a PPT or DOCX upload returned 201 and then failed in the worker with an error
 * naming a temporary file. DOC and PPT are refused here rather than accepted and
 * failed later: they are legacy OLE2 containers, nothing in either service can
 * read them, and supporting them would mean shipping an external converter such
 * as LibreOffice — a new deployment prerequisite of exactly the kind DEP-3 was
 * closed to remove.
 *
 * The extension matters as much as the MIME type. The AI service routes on the
 * stored filename's extension, so uploadLecture maps the MIME to one here rather
 * than letting every file be stored as .pdf, which is what used to happen.
 *
 * Shared with assignments (assignment.routes.js). Both paths extract through the
 * same format-aware loader, so both accept the same three formats.
 */
export const ACCEPTED_UPLOAD_FORMATS = {
    'application/pdf': '.pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx'
};

/** The stored file extension for an accepted MIME type, or null if unsupported. */
export const extensionForMimeType = (mimeType) =>
    ACCEPTED_UPLOAD_FORMATS[mimeType] || null;

const fileFilter = (req, file, cb) => {
    if (extensionForMimeType(file.mimetype)) {
        cb(null, true);
    } else {
        cb(new AppError(
            'Invalid file type. Only PDF, DOCX, and PPTX are supported. ' +
            'The older DOC and PPT formats cannot be processed — save as DOCX or PPTX and try again.',
            400
        ), false);
    }
};

export const uploadLectureFile = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: 50 * 1024 * 1024 // 50MB limit
    }
});
