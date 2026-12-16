import catchAsync from '../../utils/catchAsync.js';
import AppError from '../../utils/AppError.js';
import { Video } from './video.model.js';
import * as videoService from './video.service.js';
import { validateTranscriptPayload } from './video.validator.js';
import { videoQueue } from '../../queue/video.queue.js';

export const uploadVideo = catchAsync(async (req, res, next) => {
    const { title, subjectId, duration } = req.body;
    let url = req.body.url;
    
    if (req.file) {
        url = `/uploads/${req.file.filename}`;
    }

    const videoData = {
        title,
        url,
        type: 'upload',
        subjectId,
        uploadedBy: req.user._id,
        duration,
        status: 'uploaded',
        progress: 0
    };

    const video = await Video.create(videoData);

    const job = await videoQueue.add('process-video', {
        videoId: video._id,
        videoUrl: video.url
    });

    video.jobId = job.id;
    video.status = 'queued';
    await video.save();

    res.status(201).json({
        success: true,
        data: {
            videoId: video._id,
            status: video.status
        }
    });
});

export const processYoutubeVideo = catchAsync(async (req, res, next) => {
    const { title, url, subjectId, duration } = req.body;

    const videoData = {
        title,
        url,
        type: 'youtube',
        subjectId,
        uploadedBy: req.user._id,
        duration,
        status: 'uploaded',
        progress: 0
    };

    const video = await Video.create(videoData);

    const job = await videoQueue.add('process-video', {
        videoId: video._id,
        videoUrl: video.url
    });

    video.jobId = job.id;
    video.status = 'queued';
    await video.save();

    res.status(201).json({
        success: true,
        data: {
            videoId: video._id,
            status: video.status
        }
    });
});

export const getVideoStatus = catchAsync(async (req, res, next) => {
    const statusData = await videoService.getVideoStatus(req.params.id, req.user._id);

    res.status(200).json({
        success: true,
        data: statusData
    });
});

export const getVideos = catchAsync(async (req, res, next) => {
    // Scoped to the requesting user. An unfiltered find here returned every
    // user's videos to every caller.
    const videos = await videoService.getVideos({ uploadedBy: req.user._id });
    res.status(200).json({
        success: true,
        data: videos
    });
});

export const getVideoById = catchAsync(async (req, res, next) => {
    const video = await videoService.getVideoById(req.params.id, req.user._id);

    const { TranscriptSegment } = await import('./transcriptSegment.model.js');
    let transcript = await TranscriptSegment.find({ videoId: video._id }).sort('start').lean();
    if (transcript.length === 0 && video.type === 'youtube' && video.url) {
        transcript = await videoService.ensureYoutubeTranscript(video);
    }
    
    // Convert to plain object and attach transcript
    const videoData = video.toObject();
    videoData.transcript = transcript;
    
    res.status(200).json({
        success: true,
        data: videoData
    });
});

export const updateTranscript = catchAsync(async (req, res, next) => {
    const { transcript } = req.body;

    // Refused before the write: a replacement deletes the stored segments, so a
    // malformed payload must not reach the service.
    const validationError = validateTranscriptPayload(transcript);
    if (validationError) {
        return next(new AppError(validationError, 400));
    }

    // Ownership is resolved before the write, so a request cannot update another
    // user's video.
    const owned = await videoService.getVideoById(req.params.id, req.user._id);

    const segments = await videoService.replaceTranscript(owned._id, transcript);

    // Re-indexing is queued, never done here: embedding is pipeline work and the
    // request must stay cheap. A fixed jobId collapses repeated edits of the same
    // video onto one pending job instead of queueing one per keystroke-save.
    await videoQueue.add('revectorize-transcript', { videoId: owned._id.toString() }, {
        jobId: `revectorize:${owned._id}`,
        // Dropped once it has exhausted its retries, so a later correction is not
        // blocked from queueing by the leftover id of a job that already failed.
        removeOnFail: true
    });

    // Same shape as GET /:id: the video document with its transcript attached.
    const videoData = owned.toObject();
    videoData.transcript = segments;
    // Mirrors the flag the replacement just set on the stored document.
    videoData.transcriptIndexStale = true;

    res.status(200).json({
        success: true,
        data: videoData
    });
});
