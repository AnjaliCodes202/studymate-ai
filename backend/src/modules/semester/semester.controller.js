import catchAsync from '../../utils/catchAsync.js';
import AppError from '../../utils/AppError.js';
import * as semesterService from './semester.service.js';

/**
 * GET /semesters — the requester's own semesters (API-1).
 *
 * The owner is part of the query, so this cannot return anyone else's records
 * even if the filter below were removed by accident.
 */
export const getSemesters = catchAsync(async (req, res) => {
    const semesters = await semesterService.getSemestersForUser(req.user._id);

    res.status(200).json({
        success: true,
        data: semesters
    });
});

/**
 * GET /semesters/:id — one semester, if it is the requester's (API-1).
 *
 * A semester that does not exist and one belonging to another user return the
 * **same 403 with no body detail**, so the response cannot be used to enumerate
 * which ids exist. That is the `SEC-9` rule rather than the 404-then-403 pattern
 * the older lecture and assignment modules use.
 */
export const getSemester = catchAsync(async (req, res, next) => {
    const semester = await semesterService.getSemesterForUser(req.params.id, req.user._id);
    if (!semester) {
        return next(new AppError('Not authorized to access this semester', 403));
    }

    res.status(200).json({
        success: true,
        data: semester
    });
});

/**
 * POST /semesters — records the semester chosen in onboarding (API-6).
 *
 * The owner is taken from the session. There is no path by which a client can
 * name the user a semester belongs to, which is what keeps the whole
 * Semester -> Subject -> Lecture ownership chain trustworthy at its root.
 */
export const createSemester = catchAsync(async (req, res) => {
    const semester = await semesterService.setActiveSemester(req.user._id, req.body.number);

    res.status(201).json({
        success: true,
        data: semester
    });
});
