import { Worker } from 'bullmq';
import redisConnection from '../queue/redis.connection.js';
import { Video } from '../modules/video/video.model.js';
import logger from '../utils/logger.js';
import * as videoAiService from '../services/ai/videoAi.service.js';
import { uploadUrlFor } from '../utils/gatewayUrl.js';

const processVideo = async (job) => {
    const { videoId, videoUrl } = job.data;
    logger.info(`Starting processing for video ${videoId}`);

    const updateStatus = async (progress, processingStage, status = 'processing') => {
        await Video.findByIdAndUpdate(videoId, {
            progress,
            processingStage,
            status,
            jobId: job.id
        });
        await job.updateProgress(progress);
    };

    try {
        // 1. Update Status = processing
        await updateStatus(10, 'transcribing');
        logger.info(`[Video ${videoId}] Requesting processing from FastAPI`);

        // Ownership travels with the job so FastAPI can stamp user_id and
        // subject_id onto every transcript chunk written to Qdrant.
        const video = await Video.findById(videoId).select('uploadedBy subjectId');
        if (!video) throw new Error('Video not found in database');

        // 2. Call FastAPI with a URL it can fetch (technical debt ARCH-3).
        //
        // This used to resolve `/uploads/<name>` into an absolute path on *this*
        // host -- `path.join(process.cwd(), 'uploads', ...)` -- and send that.
        // The AI service then opened it directly, so the two services could not
        // run on separate machines, and the contract silently depended on this
        // worker's working directory as well. Documents never had that problem:
        // they have always travelled as a URL fetched back through the
        // authenticated /uploads route. Video now does the same.
        //
        // `basename` is applied before the URL is built, so nothing in the
        // stored value can point the AI service outside /uploads.
        const path = await import('path');
        const storedUrl = String(videoUrl || '');

        let targetUrl = storedUrl;
        if (storedUrl.startsWith('/uploads/')) {
            targetUrl = uploadUrlFor(path.basename(storedUrl));
            logger.info(`[Video ${videoId}] Requesting transcription of uploaded file ${path.basename(storedUrl)}`);
        } else {
            logger.info(`[Video ${videoId}] Requesting YouTube transcript and vectorization for ${storedUrl}`);
        }

        const aiResponse = await videoAiService.processVideo(videoId, targetUrl, {
            userId: video.uploadedBy,
            subjectId: video.subjectId
        });

        // 3. Receive Transcript & Save to TranscriptSegment Collection
        logger.info(`[Video ${videoId}] Received transcript with ${aiResponse.transcript?.length} segments`);
        await updateStatus(80, 'vectorizing');

        const { TranscriptSegment } = await import('../modules/video/transcriptSegment.model.js');

        if (aiResponse.transcript && aiResponse.transcript.length > 0) {
            const segments = aiResponse.transcript.map(segment => ({
                videoId,
                start: segment.start,
                end: segment.end,
                text: segment.text
            }));
            await TranscriptSegment.deleteMany({ videoId });
            await TranscriptSegment.insertMany(segments);
            logger.info(`[Video ${videoId}] Successfully stored ${segments.length} transcript segments`);
        }

        // 4. Vectorization runs inside FastAPI. The transcript is still saved above
        //    when it fails, so the video is usable even though search will not find it.
        const vectorization = aiResponse.vectorization || {};
        if (vectorization.status === 'failed') {
            logger.error(`[Video ${videoId}] Vectorization failed: ${vectorization.error}`);
            await updateStatus(100, 'vectorization_failed', 'failed');
            return;
        }

        // 5. Status = completed
        await updateStatus(100, 'completed', 'completed');
        logger.info(`[Video ${videoId}] Processing completed successfully`);
    } catch (error) {
        logger.error(`[Video ${videoId}] Processing failed: ${error.message}`);
        await Video.findByIdAndUpdate(videoId, { status: 'failed' });
        throw error;
    }
};

// Identifies a stored transcript. replaceTranscript deletes and re-inserts every
// segment, so any edit produces new ids and the signature changes with it.
const transcriptSignature = (segments) => segments.map(segment => segment._id).join(',');

// Consumes the transcriptIndexStale flag set when a transcript is corrected.
//
// Deliberately does not touch video.status: the recording is still processed and
// still playable, only its index is behind. That is exactly what the flag records,
// and flipping a completed video back to 'processing' would misreport it to the
// status endpoint the frontend polls.
const revectorizeTranscript = async (job) => {
    const { videoId } = job.data;
    logger.info(`[Video ${videoId}] Re-indexing corrected transcript`);

    const video = await Video.findById(videoId).select('uploadedBy subjectId');
    if (!video) throw new Error('Video not found in database');

    const { TranscriptSegment } = await import('../modules/video/transcriptSegment.model.js');
    const segments = await TranscriptSegment.find({ videoId }).sort('start').lean();

    if (segments.length === 0) {
        // Nothing to index. The passages already in Qdrant are left alone: the
        // ingestion pipeline exposes no purge-only operation, and inventing one
        // here would be a redesign. The flag stays set so a cleared transcript
        // reads as stale rather than as freshly indexed.
        logger.warn(`[Video ${videoId}] Transcript is empty; index left in place and still stale`);
        return;
    }

    const before = transcriptSignature(segments);

    const result = await videoAiService.revectorizeTranscript(
        videoId,
        segments.map(({ start, end, text }) => ({ start, end, text })),
        { userId: video.uploadedBy, subjectId: video.subjectId }
    );

    // Reported rather than raised by the AI service, matching the transcription
    // path. Thrown here so BullMQ retries and the flag is left in place.
    const vectorization = result.vectorization || {};
    if (vectorization.status !== 'completed') {
        throw new Error(`Re-vectorization ${vectorization.status || 'failed'}: ${vectorization.error || 'unknown error'}`);
    }

    // A correction that landed while this job was running is not covered by what
    // was just indexed, so the flag stays set rather than reporting a freshness
    // the index does not have.
    const current = await TranscriptSegment.find({ videoId }).sort('start').lean();
    if (transcriptSignature(current) !== before) {
        logger.warn(`[Video ${videoId}] Transcript changed during re-indexing; leaving it marked stale`);
        return;
    }

    await Video.findByIdAndUpdate(videoId, { transcriptIndexStale: false });
    logger.info(`[Video ${videoId}] Re-indexed ${vectorization.chunks} chunks; index no longer stale`);
};

// One queue, two job types. Anything that is not a re-index keeps the original
// path, so existing 'process-video' jobs are unaffected.
// Exported so the routing and the re-index handler can be verified without Redis.
export const handleJob = async (job) => {
    if (job.name === 'revectorize-transcript') {
        return await revectorizeTranscript(job);
    }
    return await processVideo(job);
};


// ARCH-1: constructed on demand rather than at import.
//
// This module used to build its Worker as a side effect of being imported, and
// `server.js` imported it -- so every API process became a job consumer, and any
// test that imported the handler opened a Redis consumer with it. The worker
// process is now the only thing that calls this.
export const createVideoWorker = () => {
    const worker = new Worker('VideoQueue', handleJob, {
        connection: redisConnection,
        concurrency: 5
    });

    worker.on('completed', (job) => {
        logger.info(`Video job ${job.id} has completed`);
    });

    worker.on('failed', (job, err) => {
        logger.error(`Video job ${job?.id} has failed with ${err.message}`);
    });

    return worker;
};
