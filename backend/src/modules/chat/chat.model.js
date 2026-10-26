import mongoose from 'mongoose';

const MessageSchema = new mongoose.Schema({
    role: {
        type: String,
        enum: ['user', 'assistant'],
        required: true
    },
    content: {
        type: String,
        required: true
    },
    citations: [{
        source_id: String,
        text: String,
        metadata: mongoose.Schema.Types.Mixed
    }],
    timestamp: {
        type: Date,
        default: Date.now
    }
});

const ConversationSchema = new mongoose.Schema({
    title: {
        type: String,
        default: 'New Conversation'
    },
    lectureId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Lecture',
        required: true,
        index: true
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    messages: [MessageSchema]
}, { timestamps: true });

ConversationSchema.index({ lectureId: 1, userId: 1 });

export default mongoose.model('Conversation', ConversationSchema);
