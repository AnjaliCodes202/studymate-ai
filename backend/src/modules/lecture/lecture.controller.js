import catchAsync from '../../utils/catchAsync.js';
import * as lectureService from './lecture.service.js';
import AppError from '../../utils/AppError.js';
import { lectureQueue } from '../../queue/lecture.queue.js';
import { extensionForMimeType } from '../../middlewares/upload.middleware.js';

export const uploadLecture = catchAsync(async (req, res, next) => {
    if (!req.file) {
        return next(new AppError('Please upload a file', 400));
    }

    const { title, description, semesterId, subjectId } = req.body;

    // 1. Store the file, preserving its real extension.
    //
    // AI-3: this used to omit the extension, so the helper's '.pdf' default
    // applied to every manual upload whatever it was — and the AI service, which
    // routes on the stored filename, then handed a DOCX to the PDF loader. The
    // filter has already rejected anything without a mapping, so this is never
    // null here; the guard exists so a future filter change cannot silently
    // reintroduce mis-stored files.
    const extension = extensionForMimeType(req.file.mimetype);
    if (!extension) {
        return next(new AppError('Invalid file type. Only PDF, DOCX, and PPTX are supported.', 400));
    }

    // ARCH-2: the helper writes to the gateway's local disk. It was called
    // `uploadToCloudinary` and returned Cloudinary's response shape while doing
    // nothing of the kind, so this variable was named `cloudResult` too.
    let stored;
    try {
        stored = await lectureService.storeUploadedFile(req.file.buffer, 'lectures', extension);
    } catch (err) {
        return next(new AppError('File upload failed', 500));
    }

    // 2. Save metadata to DB
    const lectureData = {
        title,
        description,
        semesterId,
        subjectId,
        uploadedBy: req.user._id,
        fileType: req.file.mimetype,
        fileSize: req.file.size,
        fileUrl: stored.url,
        // `cloudinaryPublicId` is a legacy persisted field name and is NOT
        // evidence that Cloudinary is in use — it holds the local filename, and
        // `utils/uploadOwnership.js` resolves ownership by querying it. Renaming
        // it needs a migration this project has no tooling for (`DB-4`).
        cloudinaryPublicId: stored.filename,
        status: 'uploaded',
        progress: 0
    };

    const lecture = await lectureService.createLectureRecord(lectureData);

    // 3. Push to BullMQ for AI Processing
    const job = await lectureQueue.add('process-lecture', {
        lectureId: lecture._id
    });

    lecture.jobId = job.id;
    lecture.status = 'queued';
    await lecture.save();

    res.status(201).json({
        success: true,
        data: {
            lectureId: lecture._id,
            fileUrl: lecture.fileUrl,
            status: lecture.status
        }
    });
});

export const getAllLectures = catchAsync(async (req, res) => {
    // Basic filter to only show user's lectures
    const lectures = await lectureService.getLectures({ uploadedBy: req.user._id });
    
    res.status(200).json({
        success: true,
        data: lectures
    });
});

export const getLecture = catchAsync(async (req, res) => {
    const lecture = await lectureService.getLectureById(req.params.id, req.user._id);
    await lectureService.ensureLectureQueued(lecture);
    
    // PROG-1: Record active study action
    const { User } = await import('../user/user.model.js');
    await User.recordActivity(req.user._id);

    res.status(200).json({
        success: true,
        data: lecture
    });
});

export const deleteLecture = catchAsync(async (req, res) => {
    await lectureService.deleteLecture(req.params.id, req.user._id);
    
    res.status(204).json({
        success: true,
        data: null
    });
});

/**
 * Queues a re-index of one lecture's vectors (technical debt AI-4).
 *
 * Until AI-4 the only way to repair a lecture whose indexing had failed was to
 * upload it again: `POST /api/v1/video/revectorize` existed for transcripts and
 * nothing equivalent existed for documents. The vector store was reproducible in
 * principle and unrebuildable in practice.
 *
 * The work is queued, never done here. Extraction and embedding are pipeline
 * work measured in seconds; the request must stay cheap. It reuses the existing
 * LectureQueue with a second job type, exactly as the video path does — no new
 * queue and no new worker.
 *
 * A fixed jobId collapses repeated requests for the same lecture onto one
 * pending job rather than queueing one per click.
 */
export const reindexLecture = catchAsync(async (req, res, next) => {
    // Ownership first, and through the service that already enforces it, so a
    // request cannot queue work against another user's lecture. `getLectureById`
    // raises 404 for a missing lecture and 403 for someone else's.
    const lecture = await lectureService.getLectureById(req.params.id, req.user._id);

    // Nothing to re-index from. Re-running extraction against a missing file
    // would fail in the worker; refusing here says why.
    if (!lecture.fileUrl) {
        return next(new AppError('This lecture has no stored file to re-index.', 400));
    }

    const job = await lectureQueue.add('reindex-lecture', { lectureId: lecture._id.toString() }, {
        jobId: `reindex_${lecture._id}`,
        // Dropped once it has exhausted its retries, so a later request is not
        // blocked from queueing by the leftover id of a job that already failed.
        removeOnFail: true
    });

    await lectureService.markLectureQueued(lecture._id, job.id);

    res.status(202).json({
        success: true,
        data: {
            lectureId: lecture._id,
            jobId: job.id,
            status: 'queued'
        }
    });
});

export const getLectureStatus = catchAsync(async (req, res) => {
    const statusData = await lectureService.getLectureStatus(req.params.id, req.user._id);
    
    res.status(200).json({
        success: true,
        data: statusData
    });
});

export const getLectureVectorStatus = catchAsync(async (req, res) => {
    const lecture = await lectureService.getLectureById(req.params.id, req.user._id);
    
    res.status(200).json({
        success: true,
        data: {
            vectorizationStatus: lecture.vectorizationStatus || 'pending',
            chunkCount: lecture.chunkCount || 0
        }
    });
});

export const generateSummary = catchAsync(async (req, res) => {
    const lecture = await lectureService.getLectureById(req.params.id, req.user._id);
    
    // Cache Hit
    if (lecture.structuredSummary && lecture.structuredSummary.overview) {
        return res.status(200).json({
            success: true,
            data: lecture.structuredSummary
        });
    }

    if (!lecture.cleanText) {
        await lectureService.ensureLectureQueued(lecture);
    }

    const structuredSummary = await lectureService.generateStructuredSummary(lecture);

    res.status(200).json({
        success: true,
        data: structuredSummary
    });
});
