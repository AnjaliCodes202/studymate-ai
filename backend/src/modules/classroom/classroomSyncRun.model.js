import mongoose from 'mongoose';

/**
 * One record per synchronisation attempt. This is the sync history the API
 * exposes, and the audit trail used to recover from a partial run.
 *
 * Errors are collected rather than thrown away: a run that imported four of
 * five courses is recorded as `partial` with the failure attached, so the user
 * can see what did not arrive instead of being told the whole sync failed.
 */
const classroomSyncRunSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    jobId: String,
    status: {
        type: String,
        enum: ['queued', 'running', 'completed', 'partial', 'failed'],
        default: 'queued'
    },
    trigger: {
        type: String,
        enum: ['manual'],
        default: 'manual'
    },
    progress: {
        type: Number,
        default: 0,
        min: 0,
        max: 100
    },
    stage: String,
    startedAt: Date,
    finishedAt: Date,
    counts: {
        coursesSynced: { type: Number, default: 0 },
        coursesArchived: { type: Number, default: 0 },
        assignmentsSynced: { type: Number, default: 0 },
        lecturesCreated: { type: Number, default: 0 },
        materialsSkipped: { type: Number, default: 0 }
    },
    errors: [{
        resource: String,
        resourceId: String,
        message: String,
        at: { type: Date, default: Date.now }
    }]
}, { timestamps: true });

export const ClassroomSyncRun = mongoose.model('ClassroomSyncRun', classroomSyncRunSchema);
