// The queues, and how to let go of them (technical debt ARCH-1).
//
// Both processes need these. The API produces jobs; the worker process consumes
// them. The definitions stay in their own modules so neither process imports the
// other's code -- this module only re-exports them and adds the shutdown both
// need, so that "close the queues" is written once rather than once per
// entrypoint and drifting.

import logger from '../utils/logger.js';
import redisConnection from './redis.connection.js';

import { lectureQueue } from './lecture.queue.js';
import { videoQueue } from './video.queue.js';
import { assignmentQueue } from './assignment.queue.js';
import { classroomQueue } from './classroom.queue.js';

export { lectureQueue, videoQueue, assignmentQueue, classroomQueue, redisConnection };

export const ALL_QUEUES = [lectureQueue, videoQueue, assignmentQueue, classroomQueue];

/**
 * Releases the queues and the Redis connection they share.
 *
 * The connection is closed separately and last: BullMQ was handed an existing
 * `ioredis` instance rather than a config object, so it does not own it and
 * closing a queue leaves the socket open. Without this an API process that
 * finished serving would sit with a live Redis connection and never exit.
 *
 * `quit()` rather than `disconnect()`, so a command already in flight is allowed
 * to complete instead of being severed.
 */
export const closeQueues = async () => {
    const results = await Promise.allSettled(ALL_QUEUES.map((queue) => queue.close()));

    for (const result of results) {
        if (result.status === 'rejected') {
            logger.error({ err: result.reason }, 'A queue did not close cleanly');
        }
    }

    try {
        await redisConnection.quit();
    } catch (error) {
        // Already gone, or never connected. Not worth failing a shutdown over.
        logger.warn({ err: error }, 'Redis connection did not close cleanly');
    }

    return results.filter((result) => result.status === 'fulfilled').length;
};
