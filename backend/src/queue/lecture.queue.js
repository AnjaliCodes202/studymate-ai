import { Queue } from 'bullmq';
import redisConnection from './redis.connection.js';

export const lectureQueue = new Queue('LectureQueue', {
    connection: redisConnection,
    defaultJobOptions: {
        attempts: 3,
        backoff: {
            type: 'exponential',
            delay: 1000,
        },
        removeOnComplete: true,
        removeOnFail: false,
    },
});
