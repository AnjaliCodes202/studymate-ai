import { Assignment } from './assignment.model.js';
import { assignmentQueue } from '../../queue/assignment.queue.js';
import AppError from '../../utils/AppError.js';
import * as lectureService from '../lecture/lecture.service.js';
import { Subject } from '../subject/subject.model.js';
import { Semester } from '../semester/semester.model.js';
import { extensionForMimeType } from '../../middlewares/upload.middleware.js';

// BE-1: this file was 0 bytes and storage, persistence and queueing all lived in
// the controller.
//
// The ownership check stayed in the controller, and its position matters: it
// runs before the file is stored and before any record is written, so an
// assignment cannot be attached to another user's subject and no bytes are
// written on a refused request. Moving it here would put it after the work it
// exists to prevent.

/**
 * Stores an uploaded assignment file under its real extension.
 *
 * The extension is resolved from the MIME type rather than trusted from the
 * filename, because the AI service routes to a loader on the stored name — AI-3.
 * The upload filter has already rejected anything without a mapping, so the
 * guard exists to stop a future filter change reintroducing mis-stored files.
 *
 * Throws `AppError` for an unsupported type (400) or a storage failure (500),
 * with the messages this path produced before.
 */
export const storeAssignmentFile = async (file) => {
    const extension = extensionForMimeType(file.mimetype);
    if (!extension) {
        throw new AppError('Invalid file type. Only PDF, DOCX, and PPTX are supported.', 400);
    }

    try {
        return await lectureService.storeUploadedFile(file.buffer, 'assignments', extension);
    } catch {
        throw new AppError('File upload failed', 500);
    }
};

/**
 * Creates the assignment record and queues its extraction.
 *
 * The job id is written back onto the record after the job is added, so a record
 * always exists before anything can reference it. Extraction is asynchronous;
 * the record is returned in its `uploaded` state.
 */
export const createAssignmentRecord = async ({
    subjectId, title, category, dueDate, points, instructions, storedFile
}) => {
    const assignment = new Assignment({
        subjectId,
        title: title || 'Untitled Assignment',
        category,
        dueDate,
        points,
        instructions,
        fileUrl: storedFile.url,
        // Legacy persisted field name, holding the local filename. See the note
        // in lecture.controller.js.
        cloudinaryPublicId: storedFile.filename,
        status: 'uploaded'
    });

    await assignment.save();

    const job = await assignmentQueue.add('extract-assignment', {
        assignmentId: assignment._id
    });

    assignment.jobId = job.id;
    await assignment.save();

    return assignment;
};

/** One assignment by id, or null. The caller resolves ownership through it. */
export const findAssignmentById = (id) => Assignment.findById(id);

/**
 * The status fields only, plus `subjectId` — which is selected because the
 * ownership check has nothing to resolve through without it.
 */
export const findAssignmentStatusById = (id) =>
    Assignment.findById(id).select('status extractionMetadata errorDetails subjectId');

/** Lists all assignments belonging to active subjects in the user's active/specified semester. */
export const listAssignmentsForUser = async (userId, options = {}) => {
    const semesterId = typeof options === 'string' ? options : options?.semesterId;
    const subjectId = typeof options === 'object' ? options?.subjectId : null;

    if (subjectId) {
        return Assignment.find({ subjectId })
            .populate('subjectId', 'name semesterId')
            .sort('-createdAt');
    }

    let targetSemesterIds;
    if (semesterId) {
        targetSemesterIds = [semesterId];
    } else {
        const activeSemester = await Semester.findOne({ userId, isActive: true }).select('_id');
        if (activeSemester) {
            targetSemesterIds = [activeSemester._id];
        } else {
            const semesters = await Semester.find({ userId }).select('_id');
            targetSemesterIds = semesters.map(s => s._id);
        }
    }
    
    // Only subjects that belong to the target semester AND are NOT archived
    const subjects = await Subject.find({
        semesterId: { $in: targetSemesterIds },
        classroomArchivedAt: null
    }).select('_id');
    const subjectIds = subjects.map(s => s._id);
    
    return Assignment.find({ subjectId: { $in: subjectIds } })
        .populate('subjectId', 'name semesterId')
        .sort('-createdAt');
};
