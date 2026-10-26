import aiClient from './ai.client.js';
import logger from '../../utils/logger.js';

/**
 * Extracts and indexes a lecture through the AI service.
 *
 * AI-4: `metadata.overwrite` re-indexes instead of adding. The ingestion
 * pipeline purges every existing point for this lecture before inserting, so a
 * corrected or shrunk document leaves nothing stale behind. Without it a second
 * pass is deduplicated by deterministic point id, which keeps identical content
 * from doubling but cannot remove passages that no longer exist.
 */
export const processLecture = async (lectureId, fileUrl, metadata = {}) => {
    try {
        const response = await aiClient.post(`/api/v1/lecture/process`, {
            lectureId,
            fileUrl,
            userId: metadata.userId,
            semesterId: metadata.semesterId,
            subjectId: metadata.subjectId,
            title: metadata.title,
            overwrite: Boolean(metadata.overwrite)
        });
        logger.info(`Successfully processed lecture ${lectureId} via AI Service`);
        return response.data;
    } catch (error) {
        logger.error(`Failed to process lecture ${lectureId} via AI Service: ${error.response?.data?.detail || error.message}`);
        throw error;
    }
};
