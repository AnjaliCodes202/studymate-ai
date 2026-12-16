import { Worker, UnrecoverableError } from 'bullmq';

import redisConnection from '../queue/redis.connection.js';
import logger from '../utils/logger.js';
import { ClassroomSyncRun } from '../modules/classroom/classroomSyncRun.model.js';
import * as classroomService from '../modules/classroom/classroom.service.js';
import {
    createGoogleApis,
    listActiveCourses,
    listCourseWork,
    listCourseWorkMaterials,
    listAnnouncements,
    downloadDriveFile,
    isPermanentGoogleError,
    GoogleGrantRevokedError
} from '../services/google/classroom.client.js';

/**
 * Imports a user's Google Classroom courses, coursework and materials.
 *
 * The run is deliberately forgiving: a course that fails is recorded on the sync
 * run and the next one is still attempted, so one bad material cannot cost the
 * user the whole import. The run ends as `partial` when anything was recorded.
 */

// Collects every Drive file attached to a Classroom item. Google gives materials
// no id of their own, so one is derived from the owning item plus the file.
const collectDriveMaterials = (ownerId, title, materials) =>
    (materials || [])
        .map(material => material.driveFile?.driveFile)
        .filter(Boolean)
        .map(driveFile => ({
            materialId: `${ownerId}:${driveFile.id}`,
            driveFileId: driveFile.id,
            title: driveFile.title || title || 'Announcement Material',
            description: ''
        }));

const processClassroomSync = async (job) => {
    const { userId, syncRunId, courseIds } = job.data;

    const syncRun = await ClassroomSyncRun.findById(syncRunId);
    if (!syncRun) {
        throw new UnrecoverableError(`Sync run ${syncRunId} no longer exists.`);
    }

    const recordError = (resource, resourceId, message) => {
        syncRun.errors.push({ resource, resourceId, message });
        logger.warn(`[Classroom ${userId}] ${resource} ${resourceId} failed: ${message}`);
    };

    const updateProgress = async (progress, stage) => {
        syncRun.progress = progress;
        syncRun.stage = stage;
        await syncRun.save();
        await job.updateProgress(progress);
    };

    syncRun.status = 'running';
    syncRun.startedAt = new Date();
    await updateProgress(5, 'authorising');

    try {
        const accessToken = await classroomService.getAccessToken(userId);
        const apis = createGoogleApis(accessToken);
        const semester = await classroomService.resolveActiveSemester(userId);

        await updateProgress(10, 'listing_courses');
        let courses = await listActiveCourses(apis);
        if (courseIds && courseIds.length) {
            courses = courses.filter(course => courseIds.includes(course.id));
        }
        logger.info(`[Classroom ${userId}] Syncing ${courses.length} course(s).`);

        const seenCourseIds = [];

        for (const [index, course] of courses.entries()) {
            // 10% for setup, 80% spread across courses, 10% for the tail.
            const progress = 10 + Math.round(((index + 1) / Math.max(courses.length, 1)) * 80);

            try {
                const subject = await classroomService.upsertSubjectFromCourse(semester._id, course);
                seenCourseIds.push(course.id);
                syncRun.counts.coursesSynced += 1;
                await updateProgress(progress, `syncing_${course.name || course.id}`);

                // --- Coursework -> assignments (metadata only) ---
                const courseWorkItems = await listCourseWork(apis, course.id);
                for (const courseWork of courseWorkItems) {
                    try {
                        const existing = await classroomService.findAssignmentByCourseWork(subject._id, courseWork.id);
                        if (existing && classroomService.isUnchangedSinceLastSync(existing.googleUpdateTime, courseWork.updateTime)) {
                            continue;
                        }
                        await classroomService.upsertAssignmentFromCourseWork(subject, courseWork);
                        syncRun.counts.assignmentsSynced += 1;
                    } catch (error) {
                        recordError('courseWork', courseWork.id, error.message);
                    }
                }

                // --- Materials -> lectures (through the existing pipeline) ---
                const courseWorkMaterialItems = await listCourseWorkMaterials(apis, course.id);
                let announcementItems = [];
                try {
                    announcementItems = await listAnnouncements(apis, course.id);
                } catch (announcementError) {
                    if (announcementError instanceof GoogleGrantRevokedError) throw announcementError;
                    // SEC-8 omits classroom.announcements.readonly, so 403 insufficient
                    // scope on announcements must not block coursework/material imports.
                    logger.debug(`[Classroom ${userId}] Skipping announcements for ${course.id}: ${announcementError.message}`);
                }
                const materials = [
                    ...courseWorkItems.flatMap(item => collectDriveMaterials(item.id, item.title, item.materials)),
                    ...courseWorkMaterialItems.flatMap(item => collectDriveMaterials(item.id, item.title, item.materials)),
                    ...announcementItems.flatMap(item => collectDriveMaterials(item.id, item.title, item.materials))
                ];

                for (const material of materials) {
                    try {
                        // Check before downloading. Re-fetching a file we already
                        // imported would burn Drive quota and pull the whole
                        // document into memory for nothing.
                        const alreadyImported = await classroomService.findLectureByMaterial(userId, subject._id, material);
                        if (alreadyImported) {
                            await classroomService.touchLecture(alreadyImported);
                            continue;
                        }

                        const download = await downloadDriveFile(apis, material.driveFileId);
                        if (!download) {
                            // Not a PDF, DOCX or PPTX, or too large. Skipped, not failed.
                            syncRun.counts.materialsSkipped += 1;
                            continue;
                        }

                        const result = await classroomService.createLectureFromMaterial({
                            userId,
                            semesterId: semester._id,
                            subject,
                            material,
                            download
                        });
                        if (result.created) {
                            syncRun.counts.lecturesCreated += 1;
                        }
                    } catch (error) {
                        if (error instanceof GoogleGrantRevokedError) throw error;
                        recordError('material', material.materialId, error.message);
                    }
                }
            } catch (error) {
                if (error instanceof GoogleGrantRevokedError) throw error;
                recordError('course', course.id, error.message);
            }
        }

        await updateProgress(95, 'archiving_removed_courses');
        syncRun.counts.coursesArchived = await classroomService.archiveMissingSubjects(semester._id, seenCourseIds);

        syncRun.status = syncRun.errors.length ? 'partial' : 'completed';
        syncRun.finishedAt = new Date();
        await updateProgress(100, 'completed');

        logger.info(
            `[Classroom ${userId}] Sync ${syncRun.status}: ` +
            `${syncRun.counts.coursesSynced} course(s), ${syncRun.counts.assignmentsSynced} assignment(s), ` +
            `${syncRun.counts.lecturesCreated} lecture(s), ${syncRun.counts.materialsSkipped} skipped, ` +
            `${syncRun.errors.length} error(s).`
        );
    } catch (error) {
        syncRun.status = 'failed';
        syncRun.finishedAt = new Date();
        syncRun.errors.push({ resource: 'sync', resourceId: String(userId), message: error.message });
        await syncRun.save();

        // A revoked grant cannot be retried: the user has to reconnect. Marking
        // them disconnected and stopping is more useful than five more attempts.
        if (error instanceof GoogleGrantRevokedError) {
            logger.warn(`[Classroom ${userId}] Google access revoked; marking disconnected.`);
            await classroomService.markDisconnected(userId);
            throw new UnrecoverableError(error.message);
        }

        // Neither can a malformed request, a missing scope, or a user with no
        // active semester. Retrying those four more times just delays the same
        // failure and burns quota.
        const isClientSideFailure = error.statusCode >= 400 && error.statusCode < 500 && error.statusCode !== 429;
        if (isClientSideFailure || isPermanentGoogleError(error)) {
            logger.warn(`[Classroom ${userId}] Sync failed permanently: ${error.message}`);
            throw new UnrecoverableError(error.message);
        }

        logger.error(`[Classroom ${userId}] Sync failed: ${error.message}`);
        throw error;
    }
};


// ARCH-1: constructed on demand rather than at import.
//
// This module used to build its Worker as a side effect of being imported, and
// `server.js` imported it -- so every API process became a job consumer, and any
// test that imported the handler opened a Redis consumer with it. The worker
// process is now the only thing that calls this.
export const createClassroomWorker = () => {
    const worker = new Worker('ClassroomQueue', processClassroomSync, {
        connection: redisConnection,
        concurrency: 2
    });

    worker.on('completed', (job) => {
        logger.info(`Classroom sync job ${job.id} has completed`);
    });

    worker.on('failed', (job, err) => {
        logger.error(`Classroom sync job ${job?.id} has failed with ${err.message}`);
    });

    return worker;
};
