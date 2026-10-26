import { Router } from 'express';
import * as videoController from './video.controller.js';
import { protect } from '../../middlewares/auth.middleware.js';
import multer from 'multer';
import path from 'path';

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'uploads/');
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});

// A recording is not a document, so this is deliberately not the 50MB the
// lecture uploader uses (upload.middleware.js). An hour of 720p lecture capture
// is commonly 0.5-1GB, and refusing those would make the feature useless.
//
// It is capped rather than left open because ARCH-3 made the AI service fetch
// the file over HTTP and stream it to a temporary file: an unbounded upload
// becomes an unbounded download and an unbounded temp file on the other host.
// The AI service enforces its own ceiling too (MAX_VIDEO_DOWNLOAD_BYTES); the
// two are set to the same value so a file that was accepted here cannot be
// rejected there, and if they ever drift the far side fails closed.
const MAX_VIDEO_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024; // 2GB

const upload = multer({ storage, limits: { fileSize: MAX_VIDEO_UPLOAD_BYTES } });
const router = Router();

// Every video route needs req.user: uploadVideo stamps req.user._id onto the
// video as uploadedBy, which is what carries user_id into Qdrant.
router.use(protect);

router.get('/', videoController.getVideos);
router.get('/:id', videoController.getVideoById);
router.post('/upload', upload.single('video'), videoController.uploadVideo);
router.post('/youtube', videoController.processYoutubeVideo);
router.get('/:id/status', videoController.getVideoStatus);
router.put('/:id/transcript', videoController.updateTranscript);

// API-1 removed `POST /:id/chat` here on 2026-08-15: an empty-object stub with
// no caller. Video chat runs through `POST /chat/:lectureId/stream`, which
// accepts a video id in that slot — the overload `AI-1` documents.

export default router;
