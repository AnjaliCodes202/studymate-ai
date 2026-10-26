import mongoose from 'mongoose';

const quizSchema = new mongoose.Schema({
    lectureId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lecture' },
    videoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Video' },
    questions: [{
        question: String,
        options: [String],
        correctOptionIndex: Number,
        explanation: String,
        difficulty: {
            type: String,
            enum: ['easy', 'medium', 'hard']
        }
    }],
    metadata: {
        sourceType: String,
        model: String
    }
}, { timestamps: true });

quizSchema.index({ lectureId: 1 }, { unique: true, sparse: true });
quizSchema.index({ videoId: 1 }, { unique: true, sparse: true });

quizSchema.pre('validate', function(next) {
    if ((this.lectureId && this.videoId) || (!this.lectureId && !this.videoId)) {
        next(new Error('Exactly one of lectureId or videoId must be provided'));
    } else {
        next();
    }
});

export const Quiz = mongoose.model('Quiz', quizSchema);
