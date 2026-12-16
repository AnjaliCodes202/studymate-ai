import { Video } from './video.model.js';
import { TranscriptSegment } from './transcriptSegment.model.js';
import AppError from '../../utils/AppError.js';
import * as videoAiService from '../../services/ai/videoAi.service.js';
import logger from '../../utils/logger.js';

// Ownership for videos follows the same model as lecture.service.js: a video
// belongs to the user recorded in `uploadedBy`, and every read of a single
// video resolves that owner before returning anything.
//
// `uploadedBy` was added to the schema so transcript chunks could carry a
// user_id into Qdrant, which means records written before it existed may not
// have one. Those are refused rather than allowed through, so a missing owner
// can never read as "anyone may access this".
const assertOwnership = (video, userId, message) => {
    if (!video.uploadedBy || video.uploadedBy.toString() !== userId.toString()) {
        throw new AppError(message, 403);
    }
};

export const getVideos = async (query = {}) => {
    return await Video.find(query).sort('-createdAt');
};

export const getVideoById = async (id, userId) => {
    const video = await Video.findById(id);
    if (!video) {
        throw new AppError('Video not found', 404);
    }

    assertOwnership(video, userId, 'Not authorized to access this video');
    return video;
};

export const getVideoStatus = async (id, userId) => {
    // uploadedBy is selected alongside the status fields so the ownership check
    // has something to compare against.
    const video = await Video.findById(id).select('status progress processingStage uploadedBy');
    if (!video) {
        throw new AppError('Video not found', 404);
    }

    assertOwnership(video, userId, 'Not authorized to access this video status');

    return { status: video.status, progress: video.progress, processingStage: video.processingStage };
};

export const getTranscript = async (videoId) => {
    return await TranscriptSegment.find({ videoId }).sort('start').lean();
};

const inFlightTranscriptFetches = new Map();

/**
 * Ensures a YouTube video has transcript segments persisted in MongoDB (and
 * indexed in Qdrant) on demand if the background job previously saved zero
 * segments or hasn't extracted them yet.
 */
export const ensureYoutubeTranscript = async (video) => {
    if (!video?._id) return [];

    const existing = await getTranscript(video._id);
    if (existing.length > 0) return existing;

    if (video.type !== 'youtube' || !video.url) return [];

    const key = String(video._id);
    if (inFlightTranscriptFetches.has(key)) {
        return inFlightTranscriptFetches.get(key);
    }

    const task = (async () => {
        try {
            const aiResponse = await videoAiService.processVideo(key, video.url, {
                userId: video.uploadedBy,
                subjectId: video.subjectId
            });
            const fetched = Array.isArray(aiResponse?.transcript) ? aiResponse.transcript : [];
            if (fetched.length > 0) {
                await TranscriptSegment.deleteMany({ videoId: video._id });
                await TranscriptSegment.insertMany(
                    fetched.map((seg) => ({
                        videoId: video._id,
                        start: seg.start,
                        end: seg.end,
                        text: seg.text
                    }))
                );
                await Video.findByIdAndUpdate(video._id, {
                    status: 'completed',
                    processingStage: 'completed',
                    progress: 100
                });
            }
            return await getTranscript(video._id);
        } catch (err) {
            logger.warn({ videoId: key, errMessage: err.message }, 'On-demand YouTube transcript fetch failed');
            return [];
        } finally {
            inFlightTranscriptFetches.delete(key);
        }
    })();

    inFlightTranscriptFetches.set(key, task);
    return task;
};

// Restores a transcript snapshot after a failed replacement. The snapshot keeps
// its original _id values, so a restore reproduces the previous state exactly.
//
// Best effort by design: if the restore itself fails there is nothing this layer
// can do about it, and the caller needs to see the original failure rather than
// a second one raised on top of it.
const restoreTranscript = async (videoId, previous) => {
    if (previous.length === 0) return;
    try {
        await TranscriptSegment.deleteMany({ videoId });
        await TranscriptSegment.insertMany(previous);
    } catch {
        // Swallowed deliberately — see above.
    }
};

// A transcript edit replaces the whole segment list: the client sends the
// corrected transcript and it supersedes what was stored.
//
// The transcript lives in TranscriptSegment, one document per segment. The Video
// document has no transcript field, so writing one there is discarded silently.
//
// MONGO_URI points at a standalone mongod, where multi-document transactions are
// not available. The previous segments are therefore held in memory and put back
// if the insert fails, which leaves the collection holding either the whole old
// transcript or the whole new one — never half of each.
export const replaceTranscript = async (videoId, segments) => {
    const previous = await TranscriptSegment.find({ videoId }).sort('start').lean();

    await TranscriptSegment.deleteMany({ videoId });

    try {
        if (segments.length > 0) {
            await TranscriptSegment.insertMany(segments.map(({ start, end, text }) => ({
                videoId,
                start,
                end,
                text
            })));
        }
    } catch (error) {
        await restoreTranscript(videoId, previous);
        throw error;
    }

    // The indexed passages still carry the text that was just replaced. Flag the
    // video instead of re-embedding here: embedding is pipeline work and does not
    // belong inside a request.
    await Video.findByIdAndUpdate(videoId, { transcriptIndexStale: true });

    return await getTranscript(videoId);
};
