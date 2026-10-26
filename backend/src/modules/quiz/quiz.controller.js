import { Lecture } from '../lecture/lecture.model.js';
import { isOwnedBy, resolveMaterialOwner } from '../../utils/ownership.js';
import catchAsync from '../../utils/catchAsync.js';
import AppError from '../../utils/AppError.js';
import * as quizService from './quiz.service.js';

// BE-3 brought this module onto the shared error, validation and logging
// mechanisms. BE-1 moved the business logic out from under them: generation,
// persistence and scoring now live in `quiz.service.js`, where they can be
// exercised without constructing a request.
//
// The ownership checks stayed here on purpose. They decide whether the work below
// may happen at all, and pushing them into the service would put an authorization
// decision underneath the logic it guards — the inversion `SEC-3` fixed.
//
// Every status code and message is the one this module produced before.

export const generateQuiz = catchAsync(async (req, res, next) => {
    const { lectureId } = req.params;

    // Fetched before the cache read: a cached quiz was once returned to anyone
    // who knew the lecture id, without the lecture — the only record carrying an
    // owner — ever being loaded.
    const lecture = await Lecture.findById(lectureId);
    if (!lecture) {
        return next(new AppError('Lecture not found', 404));
    }

    if (!isOwnedBy(lecture.uploadedBy, req.user._id)) {
        return next(new AppError('Not authorized to access this lecture', 403));
    }

    // Checked after ownership so a non-owner cannot learn whether a lecture
    // exists but is still processing.
    if (!lecture.structuredSummary) {
        return next(new AppError('Structured summary not generated yet for this lecture.', 404));
    }

    const existingQuiz = await quizService.findQuizForLecture(lectureId);
    if (existingQuiz) {
        return res.status(200).json({
            success: true,
            data: quizService.stripAnswers(existingQuiz)
        });
    }

    const quiz = await quizService.generateQuizForLecture(lectureId, lecture.structuredSummary);

    return res.status(200).json({
        success: true,
        data: quizService.stripAnswers(quiz)
    });
});

export const submitQuiz = catchAsync(async (req, res, next) => {
    const { quizId } = req.params;
    // Shape is checked by `submitQuizSchema` on the route, which runs before
    // this handler.
    const { answers } = req.body;

    const quiz = await quizService.findQuizById(quizId);
    if (!quiz) {
        return next(new AppError('Quiz not found', 404));
    }

    // A quiz carries no owner of its own; it inherits one from the lecture or
    // video it was generated from. Submitting returns the correct answers and
    // explanations, so this is a read of the material as much as a write.
    const ownerId = await resolveMaterialOwner(quiz);
    if (!isOwnedBy(ownerId, req.user._id)) {
        return next(new AppError('Not authorized to access this quiz', 403));
    }

    // PROG-1: Record active study action
    const { User } = await import('../user/user.model.js');
    await User.recordActivity(req.user._id);

    return res.status(200).json({
        success: true,
        data: quizService.scoreSubmission(quiz, answers)
    });
});
