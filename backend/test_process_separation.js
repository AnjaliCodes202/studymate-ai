/**
 * Verification suite for the API / worker process split (technical debt ARCH-1).
 *
 * WHAT IT VALIDATES
 *   That starting the API does not start a job consumer, that the worker
 *   entrypoint starts every registered worker and no HTTP server, that both
 *   processes still share one set of queue definitions, and that each releases
 *   what it holds when it is asked to stop.
 *
 *   Before ARCH-1 `server.js` imported all four worker modules for their side
 *   effects, and each built its `Worker` at module load. The queue was a real
 *   asynchronous boundary; the process boundary was not. Every API instance was
 *   also a job consumer, so transcription competed with request handling on one
 *   event loop and neither tier could be restarted or scaled without the other.
 *
 * HOW IT IS ASSERTED
 *   Section 1 walks the **static import graph**, not the text of one file. A
 *   substring check for `jobs/` in `server.js` would pass while a worker was
 *   pulled in through a module two levels down; resolving every relative import
 *   and recursing catches that. It is the assertion the whole item rests on, so
 *   it is the one that must not be satisfiable by accident.
 *
 *   Section 2 starts the real workers through the real registry and reads the
 *   queue name off each one. Redis is not required: a BullMQ worker constructs
 *   and reports its queue without a live connection, and is closed again before
 *   the section ends.
 *
 *   Section 5 spawns `src/worker.js` as a real process and watches what it does,
 *   because "does not start Express" is a claim about a process, not a module.
 *
 * WHAT IT DELIBERATELY DOES NOT COVER
 *   Whether the jobs themselves are correct. Each worker's behaviour belongs to
 *   the item that owns it -- `AI-4` for re-indexing, `ARCH-3` for video
 *   transport, `Phase 9B` for Classroom sync. This suite asserts only where they
 *   run and how they stop.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   jobs/index.js   -> WORKER_REGISTRY, startWorkers, stopWorkers
 *   queue/index.js  -> ALL_QUEUES, closeQueues
 *   server.js / worker.js -> the two entrypoints, and what each may import
 *
 * WHEN TO RUN IT
 *   After adding a worker or a queue, or changing either entrypoint.
 *
 *   Run from the backend directory:  node test_process_separation.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

process.env.AI_SERVICE_TOKEN = 'test-service-token-' + Math.random().toString(16).slice(2);

import { WORKER_REGISTRY, startWorkers, stopWorkers } from './src/jobs/index.js';
import { ALL_QUEUES } from './src/queue/index.js';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(projectRoot, 'src');
const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

// TEST-5: comments must not be able to satisfy or break a source assertion. The
// entrypoints both describe the old architecture in prose, which would otherwise
// make every check below meaningless.
const stripComments = (source) => source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

/**
 * Every module reachable from `entry` by static import, plus the bare package
 * names it pulls in.
 *
 * Resolving relative specifiers and recursing is what makes this a graph walk
 * rather than a text search: a worker imported two modules deep is still found.
 */
const importGraph = (entry) => {
    const files = new Set();
    const packages = new Set();
    const queue = [path.resolve(entry)];

    while (queue.length) {
        const file = queue.pop();
        if (files.has(file) || !fs.existsSync(file)) continue;
        files.add(file);

        const source = stripComments(fs.readFileSync(file, 'utf8'));
        const specifiers = [...source.matchAll(/(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]/g)]
            .map((match) => match[1])
            .concat([...source.matchAll(/import\s*\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]))
            .concat([...source.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm)].map((m) => m[1]));

        for (const specifier of specifiers) {
            if (specifier.startsWith('.')) {
                queue.push(path.resolve(path.dirname(file), specifier));
            } else {
                packages.add(specifier);
            }
        }
    }

    return { files: [...files].map((f) => path.relative(projectRoot, f).replace(/\\/g, '/')), packages };
};

const main = async () => {
    console.log('\nARCH-1 - the API and the workers are separate processes\n');

    // -----------------------------------------------------------------------
    console.log('1. Nothing reachable from the API starts a worker');

    const api = importGraph(path.join(SRC, 'server.js'));
    check('the API import graph was actually walked', api.files.length > 10,
        api.files.length + ' modules');
    check('server.js is in its own graph', api.files.includes('src/server.js'));
    check('the graph reaches the Express app, so it is the right graph',
        api.files.includes('src/app.js'));

    const workerModules = api.files.filter((f) => /jobs\/.*\.worker\.js$/.test(f));
    check('no worker module is reachable from the API entrypoint',
        workerModules.length === 0, workerModules.join(', '));
    check('the worker registry is not reachable from the API entrypoint',
        !api.files.includes('src/jobs/index.js'), 'the API can start workers');
    check('the worker entrypoint is not reachable from the API entrypoint',
        !api.files.includes('src/worker.js'));

    // The API still needs Redis -- it produces jobs. That is the distinction the
    // split rests on, so it is asserted rather than left implied.
    check('the API still reaches the queues, because it enqueues',
        api.files.some((f) => f.startsWith('src/queue/')), 'the API cannot enqueue');
    check('the API does not import bullmq Worker directly',
        !stripComments(fs.readFileSync(path.join(SRC, 'server.js'), 'utf8')).includes('Worker'));

    // -----------------------------------------------------------------------
    console.log('\n2. The worker entrypoint starts every registered worker');

    const worker = importGraph(path.join(SRC, 'worker.js'));
    check('the worker import graph was actually walked', worker.files.length > 5,
        worker.files.length + ' modules');
    check('it reaches the registry', worker.files.includes('src/jobs/index.js'));

    const reached = worker.files.filter((f) => /jobs\/.*\.worker\.js$/.test(f));
    check(`it reaches all ${WORKER_REGISTRY.length} worker modules`,
        reached.length === WORKER_REGISTRY.length, reached.join(', '));

    check('the registry names four workers', WORKER_REGISTRY.length === 4,
        String(WORKER_REGISTRY.length));

    const started = startWorkers();
    try {
        check('startWorkers returns one worker per registry entry',
            started.length === WORKER_REGISTRY.length, String(started.length));

        const runningQueues = started.map((w) => w.name).sort();
        const registered = WORKER_REGISTRY.map((entry) => entry.queue).sort();
        check('every registered queue has a worker listening on it',
            JSON.stringify(runningQueues) === JSON.stringify(registered),
            runningQueues.join(', '));

        // The queue names a worker listens on must be the names the Queue
        // objects were built with, or jobs are produced into one name and
        // consumed from another and nothing ever runs.
        const queueNames = ALL_QUEUES.map((q) => q.name).sort();
        check('the worker queue names match the queue definitions',
            JSON.stringify(runningQueues) === JSON.stringify(queueNames),
            `workers: ${runningQueues.join(', ')} | queues: ${queueNames.join(', ')}`);

        for (const expected of ['LectureQueue', 'VideoQueue', 'assignment-extraction', 'ClassroomQueue']) {
            check(`a worker consumes ${expected}`, runningQueues.includes(expected));
        }

        // -------------------------------------------------------------------
        console.log('\n3. Shutdown closes what the process holds');

        const closed = await stopWorkers(started);
        check('every worker closed', closed === started.length,
            `${closed} of ${started.length}`);
        check('and each reports itself closed',
            started.every((w) => w.closing !== undefined || w.isRunning() === false),
            started.map((w) => String(w.isRunning?.())).join(', '));

        // Closing an already-closed set must not throw: a second signal arrives
        // while the first shutdown is still finishing more often than not.
        const again = await stopWorkers(started);
        check('closing twice is safe', typeof again === 'number', String(again));
        check('closing an empty set is safe', (await stopWorkers([])) === 0);
        check('closing with no argument is safe', (await stopWorkers()) === 0);
    } finally {
        await stopWorkers(started).catch(() => {});
    }

    // -----------------------------------------------------------------------
    console.log('\n4. Queue configuration is shared, not duplicated');

    check('four queues are exported', ALL_QUEUES.length === 4, String(ALL_QUEUES.length));

    const opts = Object.fromEntries(ALL_QUEUES.map((q) => [q.name, q.opts?.defaultJobOptions || {}]));
    check('lecture keeps 3 attempts', opts.LectureQueue.attempts === 3, String(opts.LectureQueue.attempts));
    check('video keeps 3 attempts', opts.VideoQueue.attempts === 3, String(opts.VideoQueue.attempts));
    check('assignment keeps 3 attempts',
        opts['assignment-extraction'].attempts === 3, String(opts['assignment-extraction'].attempts));
    check('classroom keeps 5 attempts, because Google rate limits clear slowly',
        opts.ClassroomQueue.attempts === 5, String(opts.ClassroomQueue.attempts));
    check('every queue keeps exponential backoff',
        ALL_QUEUES.every((q) => q.opts?.defaultJobOptions?.backoff?.type === 'exponential'));
    check('classroom keeps its 5s backoff delay',
        opts.ClassroomQueue.backoff?.delay === 5000, String(opts.ClassroomQueue.backoff?.delay));
    check('failed jobs are still retained for inspection',
        ALL_QUEUES.every((q) => q.opts?.defaultJobOptions?.removeOnFail === false));

    // One Redis configuration, read from the environment, shared by producers and
    // consumers. Two copies would let the API enqueue into a Redis the workers
    // never watch.
    const redisSource = stripComments(fs.readFileSync(path.join(SRC, 'queue/redis.connection.js'), 'utf8'));

    // DEP-6: the connection was built from REDIS_HOST/REDIS_PORT while the
    // environment template documented REDIS_URL and nothing else, so setting the
    // documented variable did nothing and the queue silently fell back to
    // localhost. One canonical setting now, and these assert it stays that way.
    check('the connection is configured from REDIS_URL', redisSource.includes('REDIS_URL'));
    check('REDIS_HOST is no longer read', !redisSource.includes('process.env.REDIS_HOST'),
        'the two-variable configuration is back');
    check('REDIS_PORT is no longer read', !redisSource.includes('process.env.REDIS_PORT'),
        'the two-variable configuration is back');
    check('the local default is preserved',
        redisSource.includes('redis://localhost:6379'), 'local development would break');
    check('maxRetriesPerRequest is still null, which BullMQ requires',
        /maxRetriesPerRequest:\s*null/.test(redisSource));

    // The template and the code must name the same variable. That they did not
    // is the whole of DEP-6, so it is asserted across both files rather than in
    // either one alone.
    const envTemplate = fs.readFileSync(path.join(projectRoot, '.env.example'), 'utf8');
    check('the environment template documents REDIS_URL', /^REDIS_URL=/m.test(envTemplate));
    check('the template no longer documents REDIS_HOST or REDIS_PORT',
        !/^REDIS_(HOST|PORT)=/m.test(envTemplate), 'the template and the code disagree again');

    // Behavioural, in a child process because the module resolves its
    // configuration once at import and this process has already imported it.
    // A source check alone would not catch a URL that parses to the wrong host.
    const probe = (env) => {
        const result = spawnSync(process.execPath, ['--input-type=module', '-e',
            "const m = await import('./src/queue/redis.connection.js');"
            + "const o = m.default.options;"
            + "process.stdout.write(JSON.stringify({ host: o.host, port: o.port, mrpr: o.maxRetriesPerRequest }));"
            + "m.default.disconnect(); process.exit(0);"],
            { cwd: projectRoot, encoding: 'utf8', timeout: 60000, env: { ...process.env, ...env } });
        try { return JSON.parse((result.stdout || '').trim().split('\n').pop()); }
        catch { return { error: (result.stdout || '') + (result.stderr || '') }; }
    };

    const remote = probe({ REDIS_URL: 'redis://cache.example:6380' });
    check('a supplied REDIS_URL is honoured, not silently ignored',
        remote.host === 'cache.example' && remote.port === 6380, JSON.stringify(remote));
    check('it does not fall back to localhost when REDIS_URL is set',
        remote.host !== 'localhost', JSON.stringify(remote));
    check('BullMQ compatibility survives the URL form', remote.mrpr === null, JSON.stringify(remote));

    // The form a compose file supplies, and the form a managed provider does.
    const compose = probe({ REDIS_URL: 'redis://redis:6379' });
    check('a container hostname parses', compose.host === 'redis' && compose.port === 6379,
        JSON.stringify(compose));

    const unset = probe({ REDIS_URL: '' });
    check('with nothing configured it still defaults to localhost:6379',
        unset.host === 'localhost' && unset.port === 6379, JSON.stringify(unset));
    check('only one module constructs the Redis connection',
        fs.readdirSync(path.join(SRC, 'queue'))
            .filter((f) => stripComments(fs.readFileSync(path.join(SRC, 'queue', f), 'utf8'))
                .includes('new IORedis')).length === 1);

    // -----------------------------------------------------------------------
    console.log('\n5. The worker process runs standalone, and serves no HTTP');

    const workerSource = stripComments(fs.readFileSync(path.join(SRC, 'worker.js'), 'utf8'));
    check('the worker entrypoint does not import the Express app',
        !worker.files.includes('src/app.js'), 'the worker starts Express');
    check('express is not in the worker import graph',
        !worker.packages.has('express'), [...worker.packages].join(', '));
    check('the worker entrypoint never listens on a port',
        !workerSource.includes('listen('), 'the worker binds a port');
    check('it connects to MongoDB itself, rather than relying on the API',
        workerSource.includes('mongoose.connect'));
    check('the worker closes its workers and queues on shutdown',
        /await\s+stopWorkers\s*\(/.test(workerSource) && /await\s+closeQueues\s*\(/.test(workerSource),
        'in-flight jobs would be abandoned');
    check('it installs signal handlers', workerSource.includes('SIGTERM') && workerSource.includes('SIGINT'));

    // Spawned for real: "does not start Express" is a claim about a process.
    // MongoDB is pointed at a closed port so the run is deterministic and cannot
    // touch the development database, and Redis at another so no job can ever be
    // consumed. What matters is which process it tried to be.
    const spawned = spawnSync(process.execPath, ['src/worker.js'], {
        cwd: projectRoot,
        encoding: 'utf8',
        timeout: 60000,
        env: {
            ...process.env,
            MONGO_URI: 'mongodb://127.0.0.1:1/arch1_probe?serverSelectionTimeoutMS=1500',
            REDIS_URL: 'redis://127.0.0.1:1'
        }
    });
    const spawnOutput = (spawned.stdout || '') + (spawned.stderr || '');

    check('the worker process produced output', spawnOutput.length > 0,
        'status ' + spawned.status + ' ' + String(spawned.error));
    check('it identifies itself as the worker process',
        spawnOutput.includes('StudyMate worker process starting'), spawnOutput.slice(0, 200));
    check('it never starts the API HTTP server',
        !spawnOutput.includes('Server running on port'), spawnOutput.slice(0, 300));
    check('it never reports the API process banner',
        !/API process/.test(spawnOutput), spawnOutput.slice(0, 300));
    check('an unreachable database is reported as a worker failure, not a crash',
        /could not reach MongoDB/.test(spawnOutput), spawnOutput.slice(-300));

    // -----------------------------------------------------------------------
    console.log('\n6. The API entrypoint releases what it holds');

    const serverSource = stripComments(fs.readFileSync(path.join(SRC, 'server.js'), 'utf8'));
    check('the API installs signal handlers',
        serverSource.includes('SIGTERM') && serverSource.includes('SIGINT'),
        'the API cannot be stopped cleanly');
    check('the API closes its HTTP server on shutdown', serverSource.includes('server.close'));
    // `includes('closeQueues')` was not enough: the import line alone satisfied
    // it, so deleting the call from the shutdown body left this passing. Caught
    // by a mutation, and now the call itself is what is asserted.
    check('the API closes the queues and the Redis connection',
        /await\s+closeQueues\s*\(/.test(serverSource), 'Redis is left hanging');
    check('the API closes its database connection',
        serverSource.includes('mongoose.connection.close'));
    check('the API still listens, so the split did not break it',
        serverSource.includes('app.listen'));

    const queueIndex = stripComments(fs.readFileSync(path.join(SRC, 'queue/index.js'), 'utf8'));
    check('closing the queues also quits the shared Redis connection',
        queueIndex.includes('redisConnection.quit'), 'the socket outlives the process');

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length ? FAILS.length + ' FAILED: ' + FAILS.join(', ') : 'ALL PASSED'}`);
    return FAILS.length ? 1 : 0;
};

let exitCode = 1;
try {
    exitCode = await main();
} catch (error) {
    console.log(`  FAIL  the suite ran to completion  [${error.message}]`);
    console.error(error);
}
process.exit(exitCode);
