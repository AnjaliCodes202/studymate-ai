import { Queue } from 'bullmq';
import redisConnection from './redis.connection.js';

export const assignmentQueue = new Queue('assignment-extraction', {
    connection: redisConnection,
    defaultJobOptions: {
        attempts: 3,
        backoff: {
            type: 'exponential',
            delay: 2000
        },
        removeOnComplete: true,
        removeOnFail: false
    }
});
