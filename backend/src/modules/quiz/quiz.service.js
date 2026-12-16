import { Quiz } from './quiz.model.js';
import aiClient from '../../services/ai/ai.client.js';
import AppError from '../../utils/AppError.js';
import logger from '../../utils/logger.js';

// BE-1: this file was 0 bytes and every line below lived in the controller, so
// none of it could be exercised without constructing a request.
//
// What stayed in the controller, deliberately: the ownership checks. Moving an
// authorization decision underneath the business logic it guards is exactly the
// inversion `SEC-3` fixed, so the controller still resolves the owner and
// refuses before any of these functions is called.
//
// The module-level logger is used here rather than `req.log`, because a service
// has no request. That is the precedent `BE-3` set for `chat.service.js`.

/**
 * A quiz as it may be sent to the student taking it.
 *
 * The correct option index and the explanation are omitted: this is the shape
 * returned before submission, and including them would hand over the answers.
 */
export const stripAnswers = (quiz) => ({
    quizId: quiz._id,
    metadata: quiz.metadata,
    questionCount: quiz.questions.length,
    questions: quiz.questions.map((q, idx) => ({
        id: q._id || idx,
        question: q.question,
        options: q.options,
        difficulty: q.difficulty
    }))
});

/** The quiz already generated for a lecture, or null. */
export const findQuizForLecture = (lectureId) => Quiz.findOne({ lectureId });

/** One quiz by id, or null. The caller resolves ownership through it. */
export const findQuizById = (quizId) => Quiz.findById(quizId);

const inFlightQuizzes = new Map();

/**
 * Generates and stores a quiz from a lecture's structured summary.
 *
 * Throws `AppError('AI Quiz Generation failed.', 500)` when the AI service
 * cannot be reached or answers with something unusable — the same status and
 * message the controller produced before, so the API is unchanged.
 */
export const generateQuizForLecture = async (lectureId, structuredSummary) => {
    const key = String(lectureId);
    if (inFlightQuizzes.has(key)) {
        return inFlightQuizzes.get(key);
    }

    const task = (async () => {
        let questions;
        let modelName;
        try {
            logger.info({ lectureId }, 'Sending summary to FastAPI for Quiz generation');
            const response = await aiClient.post('/api/v1/quiz/generate', {
                summary: structuredSummary
            });

            if (response.status === 200 && response.data.questions) {
                questions = response.data.questions;
                modelName = response.data.model;
            } else {
                throw new Error('Invalid response from AI service');
            }
        } catch (error) {
            logger.error({ err: error, lectureId }, 'FastAPI error during quiz generation');
            throw new AppError('AI Quiz Generation failed.', 500);
        }

        const quiz = new Quiz({
            lectureId,
            questions,
            metadata: {
                sourceType: 'lecture',
                model: modelName || 'qwen2.5:3b'
            }
        });

        try {
            await quiz.save();
            return quiz;
        } catch (error) {
            if (error?.code === 11000) {
                const existing = await findQuizForLecture(lectureId);
                if (existing) return existing;
            }
            throw error;
        }
    })();

    inFlightQuizzes.set(key, task);
    try {
        return await task;
    } finally {
        inFlightQuizzes.delete(key);
    }
};

/**
 * Scores a submission against a stored quiz.
 *
 * `answers` is positional — index i is the option chosen for question i — which
 * is the contract the client already uses. A question with no answer scores as
 * incorrect rather than throwing, so a partial submission still returns a result.
 */
export const scoreSubmission = (quiz, answers) => {
    let score = 0;

    const results = quiz.questions.map((q, idx) => {
        const userAnswer = answers[idx];
        const isCorrect = userAnswer === q.correctOptionIndex;
        if (isCorrect) score += 1;

        return {
            questionId: q._id || idx,
            userAnswer,
            correctAnswer: q.correctOptionIndex,
            isCorrect,
            explanation: q.explanation
        };
    });

    return { score, total: quiz.questions.length, results };
};
