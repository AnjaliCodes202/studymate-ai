import { Queue } from 'bullmq';
import redisConnection from './redis.connection.js';

// More attempts than the other queues: Google rate limits are common and clear
// slowly, so a sync deserves more patience than a local processing job.
export const classroomQueue = new Queue('ClassroomQueue', {
    connection: redisConnection,
    defaultJobOptions: {
        attempts: 5,
        backoff: {
            type: 'exponential',
            delay: 5000,
        },
        removeOnComplete: true,
        removeOnFail: false,
    },
});

/**
 * One in-flight sync per user.
 *
 * BullMQ ignores an add() whose jobId already exists, so giving the job a
 * deterministic id is what stops a double-clicked Sync button from running two
 * syncs at once and racing each other into duplicate records.
 */
export const buildSyncJobId = (userId) => `classroom-sync-${userId}`;
