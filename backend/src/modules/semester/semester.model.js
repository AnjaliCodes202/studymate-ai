import mongoose from 'mongoose';

const semesterSchema = new mongoose.Schema({ userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, number: { type: Number, required: true }, isActive: { type: Boolean, default: true } }, { timestamps: true });
semesterSchema.index({ userId: 1, number: 1 }, { unique: true });
export const Semester = mongoose.model('Semester', semesterSchema);
