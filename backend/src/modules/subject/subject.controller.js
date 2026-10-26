import catchAsync from '../../utils/catchAsync.js';
import AppError from '../../utils/AppError.js';
import { isOwnedBy, resolveSemesterOwner, resolveSubjectOwner } from '../../utils/ownership.js';
import { Subject } from './subject.model.js';
import * as subjectService from './subject.service.js';

/**
 * GET /subjects — every subject the requester owns (API-1).
 *
 * Not filtered by semester. The client narrows if it needs to, the same shape
 * `GET /lectures` already has; a subject record is small, carrying no extracted
 * text, so returning them all is cheap.
 */
export const getSubjects = catchAsync(async (req, res) => {
    const subjects = await subjectService.getSubjectsForUser(req.user._id);

    res.status(200).json({
        success: true,
        data: subjects
    });
});

/**
 * GET /subjects/:id — one subject, if the requester owns it (API-1).
 *
 * Ownership runs through the semester, so `resolveSubjectOwner` does the
 * traversal. It returns null for a subject that does not exist *and* for one
 * whose semester is missing, and `isOwnedBy` refuses a null owner — so an
 * unknown id, an orphaned subject and another user's subject are indistinguishable
 * from outside. That is deliberate: the response must not reveal which subject
 * ids exist (`SEC-9`).
 *
 * The record is only loaded after the check passes, so a refused request never
 * has the data in hand to leak.
 */
export const getSubject = catchAsync(async (req, res, next) => {
    const ownerId = await resolveSubjectOwner(req.params.id);
    if (!isOwnedBy(ownerId, req.user._id)) {
        return next(new AppError('Not authorized to access this subject', 403));
    }

    const subject = await Subject.findById(req.params.id).lean();
    if (subject) {
        // PROG-1: Compute subject progress dynamically based on assignments.
        const { Assignment } = await import('../assignment/assignment.model.js');
        const assignments = await Assignment.find({ subjectId: subject._id }).select('status').lean();
        
        let parsedCount = 0;
        for (const a of assignments) {
            if (a.status === 'parsed') parsedCount += 1;
        }
        
        if (assignments.length > 0) {
            subject.progress = Math.round((parsedCount / assignments.length) * 100);
        } else {
            subject.progress = 0;
        }
    }

    res.status(200).json({
        success: true,
        data: subject
    });
});

/**
 * POST /subjects — creates a subject under one of the requester's semesters (API-6).
 *
 * A Subject carries no owner of its own; it inherits one from its semester. So
 * the check that matters is on the *parent*: without it any signed-in user could
 * attach a subject to another student's semester and have it inherit their
 * ownership — the same defect `SEC-3` fixed on the assignment upload path, which
 * checks the identical relationship one level down.
 *
 * Fails closed. A semester that does not exist and one that is not the
 * requester's are both refused; `resolveSemesterOwner` returns null for either,
 * and `isOwnedBy` treats null as not-owned.
 */
export const createSubject = catchAsync(async (req, res, next) => {
    const { name, semesterId } = req.body;

    const ownerId = await resolveSemesterOwner(semesterId);
    if (!isOwnedBy(ownerId, req.user._id)) {
        return next(new AppError('Not authorized to add a subject to this semester', 403));
    }

    const subject = await subjectService.createSubject({ name, semesterId });

    res.status(201).json({
        success: true,
        data: subject
    });
});

export const deleteSubject = catchAsync(async (req, res, next) => {
    const ownerId = await resolveSubjectOwner(req.params.id);
    if (!isOwnedBy(ownerId, req.user._id)) {
        return next(new AppError('Not authorized to access this subject', 403));
    }

    await subjectService.deleteSubject(req.params.id);

    res.status(200).json({
        success: true,
        data: {}
    });
});
