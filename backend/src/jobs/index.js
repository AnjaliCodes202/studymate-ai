// The complete set of background workers, and the only place one is started
// (technical debt ARCH-1).
//
// Before ARCH-1 each worker module built its Worker as a side effect of being
// imported, and `server.js` imported all four. The queue was a real asynchronous
// boundary; the process boundary was not. Every API instance was also a job
// consumer, so transcription competed with request handling on the same event
// loop, the two tiers could not be scaled or restarted independently, and adding
// background capacity meant adding API instances.
//
// Registration lives here rather than in the entrypoint so that "which workers
// exist" is one list rather than a sequence of imports whose order and presence
// nobody checks. `test_process_separation.js` reads this list and asserts the
// running set matches it, so a worker added later without being registered fails
// the suite instead of silently never running.

import logger from '../utils/logger.js';

import { createLectureWorker } from './lecture.worker.js';
import { createVideoWorker } from './video.worker.js';
import { createAssignmentWorker } from './assignment.worker.js';
import { createClassroomWorker } from './classroom.worker.js';

/**
 * Every worker this system runs, paired with the queue it consumes.
 *
 * The queue names are the strings BullMQ matches against, so they must equal the
 * names the `Queue` instances in `src/queue/` were constructed with. The suite
 * cross-checks the two lists rather than trusting this comment.
 */
export const WORKER_REGISTRY = [
    { queue: 'LectureQueue', create: createLectureWorker },
    { queue: 'VideoQueue', create: createVideoWorker },
    { queue: 'assignment-extraction', create: createAssignmentWorker },
    { queue: 'ClassroomQueue', create: createClassroomWorker }
];

/**
 * Starts every registered worker and returns them.
 *
 * A worker that throws while *running* a job is BullMQ's business -- it retries
 * per the queue's `attempts` -- but a worker that emits an `error` has a problem
 * with the connection itself. That is logged rather than left to become an
 * unhandled `error` event, which would take the whole worker process down and
 * stop the other three queues with it.
 */
export const startWorkers = () => {
    const workers = WORKER_REGISTRY.map(({ queue, create }) => {
        const worker = create();

        worker.on('error', (error) => {
            logger.error({ queue, err: error }, 'Worker connection error');
        });

        logger.info(`Worker listening on ${queue}`);
        return worker;
    });

    return workers;
};

/**
 * Closes every worker, waiting for in-flight jobs to finish.
 *
 * `close()` stops the worker taking new jobs and resolves once the ones it holds
 * are done, which is what makes a restart safe: a job is either completed or
 * left in the queue for the next process, never abandoned half-way.
 *
 * Failures are collected rather than thrown, so one worker refusing to close
 * cannot prevent the other three from being closed.
 */
export const stopWorkers = async (workers = []) => {
    const results = await Promise.allSettled(workers.map((worker) => worker.close()));

    for (const result of results) {
        if (result.status === 'rejected') {
            logger.error({ err: result.reason }, 'A worker did not close cleanly');
        }
    }

    return results.filter((result) => result.status === 'fulfilled').length;
};
