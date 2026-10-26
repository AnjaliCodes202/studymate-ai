import { Router } from 'express';
import { protect } from '../../middlewares/auth.middleware.js';
import { generateFlashcards } from './flashcard.controller.js';

const router = Router();

// Every route in this module requires an authenticated user.
router.use(protect);

router.get('/lecture/:lectureId', generateFlashcards);
// router.get('/video/:videoId', generateFlashcardsForVideo); // Placeholder

export default router;
