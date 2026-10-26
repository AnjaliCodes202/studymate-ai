import aiClient from './ai.client.js';
import logger from '../../utils/logger.js';

export const processVideo = async (videoId, videoUrl, metadata = {}) => {
    try {
        const response = await aiClient.post(`/api/v1/video/process`, {
            videoId,
            videoUrl,
            userId: metadata.userId,
            subjectId: metadata.subjectId
        });
        logger.info(`Successfully processed video ${videoId} via AI Service`);
        return response.data;
    } catch (error) {
        logger.error('AI SERVICE ERROR');
        console.error(error.response?.data);
        console.error(error.code);
        console.error(error.message);
        console.error(error.stack); throw error;
    }
};

// Re-indexes an already-corrected transcript. Separate from processVideo because
// that route transcribes first, which would discard the correction being published.
export const revectorizeTranscript = async (videoId, transcript, metadata = {}) => {
    const response = await aiClient.post(`/api/v1/video/revectorize`, {
        videoId,
        transcript,
        userId: metadata.userId,
        subjectId: metadata.subjectId
    });
    logger.info(`Re-indexed transcript for video ${videoId} via AI Service`);
    return response.data;
};
