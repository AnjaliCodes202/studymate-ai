import { Router } from 'express';
import authRoutes from '../modules/auth/auth.routes.js';
import semesterRoutes from '../modules/semester/semester.routes.js';
import subjectRoutes from '../modules/subject/subject.routes.js';
import lectureRoutes from '../modules/lecture/lecture.routes.js';
import assignmentRoutes from '../modules/assignment/assignment.routes.js';
import quizRoutes from '../modules/quiz/quiz.routes.js';
import flashcardRoutes from '../modules/flashcard/flashcard.routes.js';
import videoRoutes from '../modules/video/video.routes.js';
import classroomRoutes from '../modules/classroom/classroom.routes.js';
import chatRoutes from '../modules/chat/chat.routes.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/semesters', semesterRoutes);
router.use('/subjects', subjectRoutes);
router.use('/lectures', lectureRoutes);
router.use('/assignments', assignmentRoutes);
router.use('/quizzes', quizRoutes);
router.use('/flashcards', flashcardRoutes);
router.use('/videos', videoRoutes);
router.use('/classroom', classroomRoutes);
// API-1: `/notifications` is no longer mounted. Its only route returned an
// empty object and nothing writes a notification anywhere in the system.
router.use('/chat', chatRoutes);

export default router;
