// The API process (technical debt ARCH-1).
//
// Run with:  npm start          (or: node src/server.js)
//
// This process serves HTTP and *enqueues* jobs. It does not consume them.
//
// It used to import all four workers for their side effects, which made every
// API instance a job consumer as well: transcription competed with request
// handling on the same event loop, the interactive and background tiers could
// not be scaled or restarted independently, and adding background capacity meant
// adding API instances. The workers now live in `src/worker.js`, started with
// `npm run worker`.
//
// The queues are still imported -- by the controllers that add jobs -- which is
// the point of the split: producing a job needs Redis, consuming one needs a
// worker, and only the second belongs in its own process.

import 'dotenv/config';
import mongoose from 'mongoose';
import app from './app.js';
import logger from './utils/logger.js';
import { closeQueues } from './queue/index.js';

const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/studymate';

let server = null;
let shuttingDown = false;

/**
 * Stops accepting connections, then releases what the process holds open.
 *
 * There was no shutdown handling at all before ARCH-1: the process was killed and
 * whatever it held -- open sockets, the Redis connection behind the queues, the
 * Mongo connection -- was left to the operating system. That was survivable while
 * one process did everything and was restarted wholesale. It is not, now that the
 * two tiers restart independently.
 *
 * The HTTP server closes first so no new request can arrive needing a queue that
 * is about to be closed underneath it.
 */
const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;

    logger.info(`API process received ${signal}; closing`);

    try {
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
        await closeQueues();
        await mongoose.connection.close();
        logger.info('API process shut down cleanly');
        process.exit(0);
    } catch (error) {
        logger.error({ err: error }, 'API process shutdown failed');
        process.exit(1);
    }
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

mongoose.connect(MONGO_URI)
    .then(() => {
        logger.info('Connected to MongoDB');
        server = app.listen(PORT, () => {
            logger.info(`Server running on port ${PORT}`);
        });
        server.setTimeout(600000); // 10 minutes for slow AI tasks
    })
    .catch((err) => {
        logger.error('Database connection error:', err);
        process.exit(1);
    });
