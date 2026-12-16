// Authenticated access to uploaded files (technical debt SEC-2).
//
// This route replaces the express.static mount that used to sit at the very top
// of app.js, ahead of every security layer. Everything uploaded — lecture
// documents, imported Classroom materials, assignments and video — was readable
// by anyone holding the URL.
//
// Two kinds of caller reach it, and they are authenticated differently:
//
//   A student   session cookie (or bearer header) -> must own the file
//   AI service  X-Service-Token header            -> trusted internal caller
//
// The AI service has no session and cannot have one: it holds no credentials
// and makes no authorization decisions. It presents a shared token instead, and
// the gateway treats it as internal. That is not a hole in the ownership model —
// the decision that this file may be processed was already made by the gateway
// when it enqueued the job. Express stays the security boundary.

import express from 'express';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

import AppError from '../utils/AppError.js';
import catchAsync from '../utils/catchAsync.js';
import { protect } from '../middlewares/auth.middleware.js';
import { isOwnedBy } from '../utils/ownership.js';
import { resolveUploadOwner } from '../utils/uploadOwnership.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_DIR = path.join(__dirname, '../../uploads');

// Constant-time, so a wrong token cannot be recovered a byte at a time from
// response timing. Length is compared first because timingSafeEqual throws on
// mismatched buffers.
const tokenMatches = (presented) => {
    const expected = process.env.AI_SERVICE_TOKEN;
    if (!expected || !presented) return false;

    const a = Buffer.from(presented);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;

    return crypto.timingSafeEqual(a, b);
};

// An unset AI_SERVICE_TOKEN disables the service path rather than opening it.
// Misconfiguration must break ingestion, never authentication.
export const authenticateUploadRequest = (req, res, next) => {
    const presented = req.get('X-Service-Token');

    if (presented) {
        if (!tokenMatches(presented)) {
            return next(new AppError('Invalid service token.', 401));
        }
        req.isServiceCaller = true;
        return next();
    }

    return protect(req, res, next);
};

export const serveUpload = catchAsync(async (req, res, next) => {
    const requested = req.params.filename || '';

    // basename() strips any traversal attempt. Comparing back to the original
    // rejects the request outright instead of silently serving a different file
    // than the caller named.
    const filename = path.basename(requested);
    if (!filename || filename !== requested) {
        return next(new AppError('File not found', 404));
    }

    const ownerId = await resolveUploadOwner(filename);
    if (!ownerId) {
        return next(new AppError('File not found', 404));
    }

    if (!req.isServiceCaller && !isOwnedBy(ownerId, req.user._id)) {
        return next(new AppError('Not authorized to access this file', 403));
    }

    // Allow authenticated cross-origin <img> / media tags from the frontend dev/prod origin
    // (after session/ownership validation passes). Guarded for unit test mocks lacking setHeader.
    if (typeof res.setHeader === 'function') {
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    }

    return res.sendFile(path.join(UPLOAD_DIR, filename), (err) => {
        if (err && !res.headersSent) {
            next(new AppError('File not found', 404));
        }
    });
});

const router = express.Router();

router.get('/:filename', authenticateUploadRequest, serveUpload);

export default router;
