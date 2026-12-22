import catchAsync from '../../utils/catchAsync.js';
import AppError from '../../utils/AppError.js';
import { isOwnedBy, resolveSubjectOwner } from '../../utils/ownership.js';
import * as assignmentService from './assignment.service.js';

// BE-1: storage, persistence and queueing moved into `assignment.service.js`.
// The controller keeps request concerns — reading the body and the uploaded
// file, deciding authorization, and shaping the response.
//
// The two 400 checks below stayed here rather than becoming an
// `assignment.validator.js`, and the empty file was deleted instead. One of them
// is about `req.file`, which multer populates and a body schema cannot see; the
// other is about `subjectId`. Splitting a single upload contract across two
// mechanisms — one of which could only cover half of it — would make the module
// harder to read, not more conventional. BE-1's fix line is to delete empty
// files rather than invent content for them.
//
// The ownership check runs before the file is stored and before any record is
// written, which is what stops an assignment being attached to another user's
// subject. That ordering is `SEC-3`'s and is unchanged.

export const uploadAssignment = catchAsync(async (req, res, next) => {
    if (!req.file) {
        return next(new AppError('Please upload an assignment file', 400));
    }

    const { title, category, subjectId, dueDate, points, instructions } = req.body;

    if (!subjectId) {
        return next(new AppError('subjectId is required', 400));
    }

    const subjectOwnerId = await resolveSubjectOwner(subjectId);
    if (!isOwnedBy(subjectOwnerId, req.user._id)) {
        return next(new AppError('Not authorized to add an assignment to this subject', 403));
    }

    const storedFile = await assignmentService.storeAssignmentFile(req.file);

    const assignment = await assignmentService.createAssignmentRecord({
        subjectId, title, category, dueDate, points, instructions, storedFile
    });

    // PROG-1: Record active study action
    const { User } = await import('../user/user.model.js');
    await User.recordActivity(req.user._id);

    res.status(201).json({
        success: true,
        data: {
            assignmentId: assignment._id,
            fileUrl: assignment.fileUrl,
            status: assignment.status
        }
    });
});

export const getAssignment = catchAsync(async (req, res, next) => {
    const assignment = await assignmentService.findAssignmentById(req.params.id);
    if (!assignment) {
        return next(new AppError('Assignment not found', 404));
    }

    // An assignment carries no owner of its own; it inherits one from its subject.
    const ownerId = await resolveSubjectOwner(assignment.subjectId);
    if (!isOwnedBy(ownerId, req.user._id)) {
        return next(new AppError('Not authorized to access this assignment', 403));
    }

    await assignmentService.ensureAssignmentExtracted(assignment, req.user._id);

    res.status(200).json({
        success: true,
        data: assignment
    });
});

export const getAssignmentStatus = catchAsync(async (req, res, next) => {
    const assignment = await assignmentService.findAssignmentStatusById(req.params.id);
    if (!assignment) {
        return next(new AppError('Assignment not found', 404));
    }

    const ownerId = await resolveSubjectOwner(assignment.subjectId);
    if (!isOwnedBy(ownerId, req.user._id)) {
        return next(new AppError('Not authorized to access this assignment status', 403));
    }

    res.status(200).json({
        success: true,
        data: {
            status: assignment.status,
            extractionMetadata: assignment.extractionMetadata,
            errorDetails: assignment.errorDetails
        }
    });
});

export const listAssignments = catchAsync(async (req, res, next) => {
    const { semesterId, subjectId } = req.query;
    const assignments = await assignmentService.listAssignmentsForUser(req.user._id, { semesterId, subjectId });
    res.status(200).json({
        success: true,
        data: assignments
    });
});
