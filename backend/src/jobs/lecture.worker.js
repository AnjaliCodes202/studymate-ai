import { Worker } from 'bullmq';
import redisConnection from '../queue/redis.connection.js';
import { Lecture } from '../modules/lecture/lecture.model.js';
import logger from '../utils/logger.js';
import * as lectureAiService from '../services/ai/lectureAi.service.js';

const processLecture = async (job) => {
    const { lectureId, overwrite = false } = job.data;
    logger.info(`Starting processing for lecture ${lectureId}`);

    const updateStatus = async (progress, processingStage, status = 'processing') => {
        await Lecture.findByIdAndUpdate(lectureId, {
            progress,
            processingStage,
            status,
            jobId: job.id
        });
        await job.updateProgress(progress);
    };

    try {
        // 1. Validate Document
        await updateStatus(10, 'validating_document');
        const lecture = await Lecture.findById(lectureId);
        if (!lecture) throw new Error('Lecture not found in database');
        if (!lecture.fileUrl) throw new Error('Lecture has no fileUrl for processing');
        
        // 2. Extract Text via FastAPI
        await updateStatus(30, 'extracting_text');
        logger.info(`[Lecture ${lectureId}] Requesting text extraction from FastAPI`);
        const aiResponse = await lectureAiService.processLecture(lectureId, lecture.fileUrl, {
            userId: lecture.uploadedBy,
            semesterId: lecture.semesterId,
            subjectId: lecture.subjectId,
            title: lecture.title,
            // AI-4: set by the `reindex-lecture` job type. The rest of this
            // function is identical either way -- re-indexing IS processing,
            // with the store told to replace rather than add.
            overwrite
        });

        // 3. Cleaning Text (Handled by FastAPI, we update status to reflect it's done)
        await updateStatus(60, 'cleaning_text');
        
        // 4. Text Extracted - Update DB
        await updateStatus(90, 'text_extracted');
        const updatedLecture = await Lecture.findByIdAndUpdate(lectureId, {
            rawText: aiResponse.rawText,
            cleanText: aiResponse.cleanText,
            documentMetadata: aiResponse.documentMetadata,
            pages: aiResponse.pages,
            textStats: aiResponse.textStats,
            documentType: aiResponse.documentType,
            vectorizationStatus: aiResponse.vectorizationStatus,
            chunkCount: aiResponse.chunkCount,
            extractedAt: new Date()
        }, { new: true });
        
        // 4.5 Generate Summary in Background
        await updateStatus(95, 'generating_summary');
        try {
            const lectureService = await import('../modules/lecture/lecture.service.js');
            await lectureService.generateStructuredSummary(updatedLecture);
            logger.info(`[Lecture ${lectureId}] Summary generated successfully`);
        } catch (summaryError) {
            logger.warn(`[Lecture ${lectureId}] Summary generation failed, but keeping lecture: ${summaryError.message}`);
        }
        
        // 5. Completed
        await updateStatus(100, 'completed', 'completed');
        logger.info(`[Lecture ${lectureId}] Processing completed successfully`);
    } catch (error) {
        logger.error(`[Lecture ${lectureId}] Processing failed: ${error.message}`);
        await updateStatus(0, 'failed', 'failed');
        throw error;
    }
};


// One queue, two job types (AI-4), mirroring what video.worker.js already does.
// A re-index is not a different operation: it is the same extraction and the
// same ingestion, with the vector store told to REPLACE this lecture's points
// rather than add to them. So it routes to the same handler with one flag set,
// rather than duplicating fifty lines that would then drift.
//
// Anything that is not a re-index keeps the original path, so existing
// 'process-lecture' jobs are unaffected.
// Exported so the routing can be verified without Redis.
export const handleJob = async (job) => {
    if (job.name === 'reindex-lecture') {
        job.data.overwrite = true;
    }
    return await processLecture(job);
};


// ARCH-1: constructed on demand rather than at import.
//
// This module used to build its Worker as a side effect of being imported, and
// `server.js` imported it -- so every API process became a job consumer, and any
// test that imported the handler opened a Redis consumer with it. The worker
// process is now the only thing that calls this.
export const createLectureWorker = () => {
    const worker = new Worker('LectureQueue', handleJob, {
        connection: redisConnection,
        concurrency: 5
    });

    worker.on('completed', (job) => {
        logger.info(`Lecture job ${job.id} has completed`);
    });

    worker.on('failed', (job, err) => {
        logger.error(`Lecture job ${job?.id} has failed with ${err.message}`);
    });

    return worker;
};
