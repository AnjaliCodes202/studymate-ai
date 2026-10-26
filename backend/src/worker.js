// The background worker process (technical debt ARCH-1).
//
// Run with:  npm run worker      (or: node src/worker.js)
//
// This is the second of the system's two Node processes. It consumes BullMQ
// queues and never serves HTTP -- it does not import `app.js`, Express, or any
// route, and `test_process_separation.js` walks the import graph to prove it.
//
// It needs MongoDB, because every job reads and writes domain records, and Redis,
// because that is where the jobs are. It does not need a port.
//
// WHY IT EXISTS
//   Before ARCH-1 all four workers were started by `server.js` importing them.
//   The queue created a genuine asynchronous boundary and the process boundary
//   did not exist, so transcription competed with request handling on one event
//   loop, neither tier could be scaled or restarted without the other, and a
//   worker crash took the API with it.

import 'dotenv/config';
import mongoose from 'mongoose';

import logger from './utils/logger.js';
import { startWorkers, stopWorkers } from './jobs/index.js';
import { closeQueues } from './queue/index.js';

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/studymate';

// Printed before anything can fail, so a process that dies during startup is
// still identifiable as the worker rather than the API.
logger.info('StudyMate worker process starting');

let workers = [];
let shuttingDown = false;

/**
 * Stops taking work, finishes what is in hand, then releases the connections.
 *
 * The order matters. Workers close first so in-flight jobs can finish against a
 * live database and a live queue; closing Redis first would strip a running job
 * of the connection it needs to report its own completion, and the job would be
 * retried despite having done its work.
 *
 * Re-entrant by the `shuttingDown` guard: a second Ctrl-C must not start a
 * second shutdown while the first is still waiting on a job.
 */
const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;

    logger.info(`Worker process received ${signal}; finishing in-flight jobs`);

    try {
        await stopWorkers(workers);
        await closeQueues();
        await mongoose.connection.close();
        logger.info('Worker process shut down cleanly');
        process.exit(0);
    } catch (error) {
        logger.error({ err: error }, 'Worker process shutdown failed');
        process.exit(1);
    }
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

mongoose.connect(MONGO_URI)
    .then(() => {
        logger.info('Worker process connected to MongoDB');
        workers = startWorkers();
        logger.info(`Worker process ready: ${workers.length} workers running`);
    })
    .catch((err) => {
        logger.error({ err }, 'Worker process could not reach MongoDB');
        process.exit(1);
    });
