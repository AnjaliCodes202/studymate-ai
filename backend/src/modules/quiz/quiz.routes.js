import { Router } from 'express';
import { protect } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { generateQuiz, submitQuiz } from './quiz.controller.js';
import { submitQuizSchema } from './quiz.validator.js';

const router = Router();

// Every route in this module requires an authenticated user.
router.use(protect);

router.get('/lecture/:lectureId', generateQuiz);
// BE-3: the answers-payload check moved out of the controller and onto the
// route, using the same validator middleware the rest of the gateway uses.
router.post('/:quizId/submit', validate(submitQuizSchema), submitQuiz);

export default router;
