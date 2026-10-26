import mongoose from 'mongoose';

const videoSchema = new mongoose.Schema({ 
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
    // Mirrors Lecture.uploadedBy. Needed so transcript chunks can carry a user_id
    // into Qdrant, otherwise user-scoped retrieval never returns video content.
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: String,
    url: String, 
    type: { type: String, enum: ['upload', 'youtube'] }, 
    duration: String, 
    status: { 
        type: String, 
        enum: ['uploaded', 'queued', 'processing', 'completed', 'failed'],
        default: 'uploaded' 
    }, 
    progress: { type: Number, default: 0, min: 0, max: 100 },
    jobId: { type: String, default: null },
    processingStage: { type: String, default: null },
    // Set when the stored transcript is edited after indexing. The passages in
    // the vector store still hold the superseded text until the video is
    // re-processed, so retrieval is knowingly stale rather than silently wrong.
    transcriptIndexStale: { type: Boolean, default: false },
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
}, { timestamps: true });
export const Video = mongoose.model('Video', videoSchema);
