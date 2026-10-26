import { Router } from 'express';
import { protect } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import * as subjectController from './subject.controller.js';
import { createSubjectSchema, subjectIdParamSchema } from './subject.validator.js';

const router = Router();

// Every route in this module requires an authenticated user.
router.use(protect);

// API-6: manual subject creation. Classroom sync writes subjects through its own
// upsert; this is the path for a subject a student enters by hand.
router.post('/', validate(createSubjectSchema), subjectController.createSubject);

// API-1: real reads, replacing two handlers that returned an empty object.
router.get('/', subjectController.getSubjects);
router.get('/:id', validate(subjectIdParamSchema), subjectController.getSubject);
router.delete('/:id', validate(subjectIdParamSchema), subjectController.deleteSubject);

export default router;
