import { Router } from 'express';
import * as assignmentController from './assignment.controller.js';
import { protect } from '../../middlewares/auth.middleware.js';
import { uploadLectureFile } from '../../middlewares/upload.middleware.js'; // Reusing for file upload

const router = Router();

router.use(protect);

router.post('/upload', 
    uploadLectureFile.single('file'), 
    assignmentController.uploadAssignment
);

router.get('/', assignmentController.listAssignments);
router.get('/:id', assignmentController.getAssignment);
router.get('/:id/status', assignmentController.getAssignmentStatus);

export default router;
