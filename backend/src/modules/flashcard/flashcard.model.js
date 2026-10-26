import mongoose from 'mongoose';

const flashcardDeckSchema = new mongoose.Schema({
    lectureId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lecture' },
    videoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Video' },
    cards: [{
        front: { type: String, required: true },
        back: { type: String, required: true },
        category: { type: String, required: true }
    }],
    generatedAt: { type: Date, default: Date.now },
    metadata: {
        sourceType: String,
        model: String
    }
}, { timestamps: true });

flashcardDeckSchema.index({ lectureId: 1 }, { unique: true, sparse: true });
flashcardDeckSchema.index({ videoId: 1 }, { unique: true, sparse: true });

flashcardDeckSchema.pre('validate', function(next) {
    if ((this.lectureId && this.videoId) || (!this.lectureId && !this.videoId)) {
        next(new Error('Exactly one of lectureId or videoId must be provided'));
    } else {
        next();
    }
});

export const FlashcardDeck = mongoose.model('FlashcardDeck', flashcardDeckSchema);
