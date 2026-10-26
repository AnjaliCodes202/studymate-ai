import { Router } from 'express';
import { protect } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import * as semesterController from './semester.controller.js';
import { createSemesterSchema, semesterIdParamSchema } from './semester.validator.js';

const router = Router();

// Every route in this module requires an authenticated user.
router.use(protect);

// API-6: the first write path into the academic hierarchy.
router.post('/', validate(createSemesterSchema), semesterController.createSemester);

// API-1: real reads, replacing two handlers that returned an empty object.
router.get('/', semesterController.getSemesters);
router.get('/:id', validate(semesterIdParamSchema), semesterController.getSemester);

export default router;
