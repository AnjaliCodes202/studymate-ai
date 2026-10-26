import { Router } from 'express';
import * as chatController from './chat.controller.js';
import { protect } from '../../middlewares/auth.middleware.js';

const router = Router();

// Chat is user-scoped: req.user._id keys the conversation and is sent to the AI
// service as a retrieval filter, so no request may reach these handlers without it.
router.use(protect);

// Get conversation history for a reference (lecture, video, or assignment)
router.get('/:referenceId/history', chatController.getHistory);

// Stream a new chat message
router.post('/:referenceId/stream', chatController.streamChat);

export default router;
