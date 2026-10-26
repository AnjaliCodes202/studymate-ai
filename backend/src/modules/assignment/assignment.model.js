import mongoose from 'mongoose';

const assignmentSchema = new mongoose.Schema({
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    title: { type: String, required: true },
    category: String,
    dueDate: Date,
    points: Number,
    fileUrl: String,
    cloudinaryPublicId: String,
    status: { 
        type: String, 
        enum: ['uploaded', 'parsed', 'failed'],
        default: 'uploaded'
    },
    instructions: String,
    questions: [{
        questionNumber: String,
        text: String,
        points: Number,
        type: { type: String, enum: ['theory', 'coding', 'math', 'mcq'], required: true },
        mcqOptions: [String]
    }],
    extractionMetadata: {
        parserVersion: String,
        extractionMethod: String,
        extractedAt: Date
    },
    jobId: String,
    errorDetails: String,
    googleCourseWorkId: String,
    source: { type: String, enum: ['manual', 'classroom'], default: 'manual' },
    googleUpdateTime: Date,
    lastSyncedAt: Date
}, { timestamps: true });

// Scoped to the subject, which is scoped to a semester, which belongs to one
// user. Sparse so manually uploaded assignments are unaffected.
assignmentSchema.index({ subjectId: 1, googleCourseWorkId: 1 }, { unique: true, sparse: true });

export const Assignment = mongoose.model('Assignment', assignmentSchema);
