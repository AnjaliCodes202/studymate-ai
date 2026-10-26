import mongoose from 'mongoose';

const transcriptSegmentSchema = new mongoose.Schema({
    videoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Video', required: true },
    start: { type: Number, required: true },
    end: { type: Number, required: true },
    text: { type: String, required: true }
}, { timestamps: true });

// Index for efficient querying by videoId and ordering by start time
transcriptSegmentSchema.index({ videoId: 1, start: 1 });

export const TranscriptSegment = mongoose.model('TranscriptSegment', transcriptSegmentSchema);
