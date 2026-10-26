import IORedis from 'ioredis';
import logger from '../utils/logger.js';

// The one Redis connection, shared by the queues the API produces into and the
// workers the background process runs (technical debt DEP-6).
//
// It used to be built from `REDIS_HOST` and `REDIS_PORT` while the environment
// template documented `REDIS_URL` and nothing else. Setting the documented
// variable therefore did nothing at all: the connection silently fell back to
// localhost, so an API configured for a remote Redis would enqueue into a local
// one that no worker was watching, and the failure looked like jobs vanishing
// rather than like misconfiguration.
//
// `REDIS_URL` is now the single canonical setting, because it is the form every
// destination actually uses:
//
//   local      redis://localhost:6379
//   compose    redis://redis:6379
//   managed    rediss://user:password@host:6380
//
// ioredis parses it itself -- host, port, credentials, database index, and TLS
// from the `rediss://` scheme -- so no URL parsing is written here. Verified
// against the installed ioredis 5.10.1 rather than assumed.
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

// `maxRetriesPerRequest: null` is required by BullMQ, not a preference: with a
// finite value a blocking command that outlives the retry budget rejects, and a
// worker waiting on the queue treats that as a fatal error.
const redisConnection = new IORedis(REDIS_URL, {
    maxRetriesPerRequest: null
});

redisConnection.on('error', (err) => {
    logger.error(`Redis Connection Error: ${err.message}`);
});

redisConnection.on('ready', () => {
    // Host and port only. A managed Redis URL carries a password, and this line
    // would otherwise put it in the log on every start.
    logger.info(`Connected to Redis at ${redisConnection.options.host}:${redisConnection.options.port}`);
});

export default redisConnection;
