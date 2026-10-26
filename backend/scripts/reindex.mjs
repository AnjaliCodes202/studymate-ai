#!/usr/bin/env node
/**
 * Rebuilds the vector store from the source of truth (technical debt AI-4).
 *
 * WHY THIS EXISTS
 *   Qdrant holds derived data: every vector in it can be regenerated from a
 *   lecture's stored file or a video's stored transcript. `DEP-4` already backs
 *   up both of those. But until AI-4 there was no way to actually perform the
 *   regeneration -- re-indexing existed for video transcripts alone -- so the
 *   store was reproducible in principle and unrebuildable in practice.
 *
 *   This is that path. It does not embed anything itself: it enqueues the same
 *   two job types the workers already handle, so a rebuild is exactly the work
 *   the system does normally, just asked for deliberately.
 *
 * WHAT IT DOES NOT DO
 *   It does not delete the collection first. Each job re-indexes in overwrite
 *   mode, which purges that lecture's or video's own points before inserting --
 *   so a rebuild is safe to run against a live store and safe to run twice.
 *   Dropping the collection up front would make every document unsearchable for
 *   the length of the rebuild, and would lose everything if the rebuild failed
 *   part way.
 *
 *   It does not wait for completion. The workers report progress on each record
 *   as they always do; this enqueues and reports what it enqueued.
 *
 * USAGE
 *   node scripts/reindex.mjs --dry-run          show what would be queued
 *   node scripts/reindex.mjs                    queue everything
 *   node scripts/reindex.mjs --lectures         lectures only
 *   node scripts/reindex.mjs --videos           videos only
 *   node scripts/reindex.mjs --user <id>        one user's material only
 *
 *   The worker process must be running for the queued jobs to be consumed.
 */

import 'dotenv/config';
import mongoose from 'mongoose';

import { Lecture } from '../src/modules/lecture/lecture.model.js';
import { Video } from '../src/modules/video/video.model.js';
import { lectureQueue } from '../src/queue/lecture.queue.js';
import { videoQueue } from '../src/queue/video.queue.js';

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const valueOf = (flag) => {
    const index = args.indexOf(flag);
    return index === -1 ? null : args[index + 1];
};

const dryRun = has('--dry-run');
const userId = valueOf('--user');
// Neither flag means both, which is what a rebuild after losing the store needs.
const doLectures = has('--lectures') || !has('--videos');
const doVideos = has('--videos') || !has('--lectures');

const scope = userId ? { uploadedBy: userId } : {};

const main = async () => {
    if (!process.env.MONGO_URI) {
        console.error('MONGO_URI is not set. Copy backend/.env.example to .env first.');
        process.exit(1);
    }

    await mongoose.connect(process.env.MONGO_URI);
    console.log(`\nRebuilding the vector store${userId ? ` for user ${userId}` : ''}`);
    console.log(dryRun ? 'DRY RUN — nothing will be queued\n' : '');

    let queuedLectures = 0;
    let skippedLectures = 0;
    let queuedVideos = 0;
    let skippedVideos = 0;

    if (doLectures) {
        // Only lectures that still have their stored file. One whose file is
        // gone cannot be re-extracted, and queueing it would just fail in the
        // worker — reporting it here is more useful than a failed job.
        const lectures = await Lecture.find(scope).select('_id title fileUrl uploadedBy');
        for (const lecture of lectures) {
            if (!lecture.fileUrl) {
                skippedLectures += 1;
                console.log(`  SKIP  lecture ${lecture._id} — no stored file (${lecture.title || 'untitled'})`);
                continue;
            }
            if (!dryRun) {
                await lectureQueue.add('reindex-lecture', { lectureId: lecture._id.toString() }, {
                    jobId: `reindex:${lecture._id}`,
                    removeOnFail: true
                });
            }
            queuedLectures += 1;
        }
    }

    if (doVideos) {
        const videos = await Video.find(scope).select('_id title uploadedBy');
        for (const video of videos) {
            // The transcript lives in TranscriptSegment and the worker reads it
            // itself, exactly as it does for an edit-triggered re-index.
            if (!dryRun) {
                await videoQueue.add('revectorize-transcript', { videoId: video._id.toString() }, {
                    jobId: `revectorize:${video._id}`,
                    removeOnFail: true
                });
            }
            queuedVideos += 1;
        }
    }

    console.log('\n' + '='.repeat(60));
    console.log(`  lectures queued: ${queuedLectures}${skippedLectures ? `  (${skippedLectures} skipped)` : ''}`);
    console.log(`  videos queued:   ${queuedVideos}${skippedVideos ? `  (${skippedVideos} skipped)` : ''}`);
    if (dryRun) {
        console.log('\n  Nothing was queued. Re-run without --dry-run to rebuild.');
    } else {
        console.log('\n  The worker process consumes these. Watch it with:');
        console.log('    docker compose logs -f worker      (deployed)');
        console.log('    npm run worker                     (local)');
    }
    console.log('='.repeat(60) + '\n');

    await mongoose.disconnect();
    await lectureQueue.close();
    await videoQueue.close();
    process.exit(0);
};

main().catch(async (error) => {
    console.error('\nRebuild failed to enqueue:', error.message);
    try { await mongoose.disconnect(); } catch { /* already down */ }
    process.exit(1);
});
