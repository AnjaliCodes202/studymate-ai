// Cloud single-container supervisor for Render Free Tier (512 MB RAM).
// Spawns worker.js and server.js as separate OS processes so ARCH-1 process
// separation stays intact without paying for a second background-worker service.

import { spawn } from 'node:child_process';

const children = [];
let shuttingDown = false;

const launch = (script, heapMb) => {
    const child = spawn(
        process.execPath,
        [`--max-old-space-size=${heapMb}`, script],
        { stdio: 'inherit', env: process.env }
    );
    children.push(child);
    child.on('exit', (code, signal) => {
        if (shuttingDown) return;
        shuttingDown = true;
        for (const peer of children) {
            if (peer !== child && !peer.killed) {
                peer.kill('SIGTERM');
            }
        }
        process.exit(code ?? (signal ? 1 : 0));
    });
    return child;
};

const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    for (const child of children) {
        if (!child.killed) child.kill(signal);
    }
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

launch('src/worker.js', 192);
launch('src/server.js', 220);
