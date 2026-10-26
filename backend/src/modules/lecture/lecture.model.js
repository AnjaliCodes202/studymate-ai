import mongoose from 'mongoose';

const lectureSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true
    },
    description: {
        type: String,
        default: ''
    },
    semesterId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Semester',
        required: true
    },
    subjectId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Subject',
        required: true
    },
    uploadedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    fileType: {
        type: String,
        required: true
    },
    fileUrl: {
        type: String,
        required: true
    },
    cloudinaryPublicId: {
        type: String,
        required: true
    },
    fileSize: {
        type: Number,
        required: true
    },
    status: {
        type: String,
        enum: ['uploaded', 'queued', 'processing', 'completed', 'failed'],
        default: 'uploaded'
    },
    progress: {
        type: Number,
        default: 0,
        min: 0,
        max: 100
    },
    jobId: {
        type: String,
        default: null
    },
    processingStage: {
        type: String,
        default: null
    },
    rawText: {
        type: String
    },
    cleanText: {
        type: String
    },
    documentMetadata: {
        type: mongoose.Schema.Types.Mixed
    },
    pages: {
        type: Number
    },
    extractedAt: {
        type: Date
    },
    textStats: {
        characterCount: Number,
        wordCount: Number,
        extractionTimeMs: Number
    },
    documentType: {
        type: String,
        enum: ["pdf", "pptx", "docx"]
    },
    vectorizationStatus: {
        type: String,
        enum: ['pending', 'processing', 'completed', 'failed'],
        default: 'pending'
    },
    vectorizedAt: {
        type: Date
    },
    chunkCount: {
        type: Number,
        default: 0
    },
    googleMaterialId: {
        type: String
    },
    googleDriveFileId: {
        type: String
    },
    source: {
        type: String,
        enum: ['manual', 'classroom'],
        default: 'manual'
    },
    lastSyncedAt: {
        type: Date
    },
    structuredSummary: {
        overview: String,
        keyConcepts: [{
            category: String,
            title: String,
            description: String
        }],
        terminologies: [{
            term: String,
            definition: String
        }],
        examTopics: [{
            topic: String,
            importance: String,
            historicalAppearance: String
        }],
        generatedAt: Date,
        metadata: {
            sourceType: String,
            chunkCount: Number,
            model: String
        }
    }
}, { 
    timestamps: true 
});

// Lecture carries its owner directly, so uniqueness is scoped to the user.
// Sparse, so manually uploaded lectures with no material id are unaffected.
lectureSchema.index({ uploadedBy: 1, subjectId: 1, googleMaterialId: 1 }, { unique: true, sparse: true });

export const Lecture = mongoose.model('Lecture', lectureSchema);
