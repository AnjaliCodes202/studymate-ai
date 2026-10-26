import mongoose from 'mongoose';

/**
 * One Google Classroom grant per StudyMate user.
 *
 * This is deliberately separate from the User document: a Google grant is an
 * external credential with its own lifetime, and it must never be loaded by the
 * ordinary user lookups that run on every authenticated request.
 *
 * Both tokens are stored encrypted and marked `select: false`, so a plain
 * `findOne` cannot return them by accident. Reading them takes an explicit
 * `.select('+refreshTokenEncrypted')`, which only classroom.service.js does.
 */
const classroomConnectionSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        unique: true
    },
    googleUserId: String,
    googleEmail: String,
    refreshTokenEncrypted: {
        type: String,
        required: true,
        select: false
    },
    accessTokenEncrypted: {
        type: String,
        select: false
    },
    accessTokenExpiresAt: Date,
    scopes: [String],
    connectedAt: {
        type: Date,
        default: Date.now
    }
}, { timestamps: true });

export const ClassroomConnection = mongoose.model('ClassroomConnection', classroomConnectionSchema);
