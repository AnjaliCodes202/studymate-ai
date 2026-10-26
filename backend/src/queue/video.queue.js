import { Queue } from 'bullmq';
import redisConnection from './redis.connection.js';

export const videoQueue = new Queue('VideoQueue', {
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
