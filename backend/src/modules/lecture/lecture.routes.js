import { Router } from 'express';
import * as lectureController from './lecture.controller.js';
import { protect } from '../../middlewares/auth.middleware.js';
import { uploadLectureFile } from '../../middlewares/upload.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { uploadLectureSchema } from './lecture.validator.js';

const router = Router();

// Protect all lecture routes
router.use(protect);

router.post('/upload', 
    uploadLectureFile.single('file'), 
    validate(uploadLectureSchema), 
    lectureController.uploadLecture
);

router.get('/', lectureController.getAllLectures);
router.get('/:id', lectureController.getLecture);
router.delete('/:id', lectureController.deleteLecture);
router.get('/:id/status', lectureController.getLectureStatus);
router.get('/:id/vector-status', lectureController.getLectureVectorStatus);

// AI-4: repairs a lecture whose indexing failed, without re-uploading it.
router.post('/:id/reindex', lectureController.reindexLecture);

router.get('/:id/summary', lectureController.generateSummary);

// API-1 removed three empty-object stubs from here on 2026-08-15. Each had a
// working equivalent elsewhere and no caller: `/:id/status/poll` duplicated
// `/:id/status` above; `POST /:id/chat` was superseded by
// `POST /chat/:lectureId/stream`; `POST /youtube` by `POST /videos/youtube`.

export default router;
