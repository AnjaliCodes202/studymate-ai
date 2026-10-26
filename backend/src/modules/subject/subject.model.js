import mongoose from 'mongoose';

const subjectSchema = new mongoose.Schema({ semesterId: { type: mongoose.Schema.Types.ObjectId, ref: 'Semester', required: true }, name: { type: String, required: true }, icon: String, color: String, progress: { type: Number, default: 0 }, googleCourseId: String, source: { type: String, enum: ['manual', 'classroom'], default: 'manual' }, lastSyncedAt: Date, classroomArchivedAt: Date }, { timestamps: true });

// Scoping uniqueness to the semester scopes it to the user, because a Semester
// already belongs to exactly one user. Two students in the same Google course
// therefore get one Subject each rather than colliding on a shared course id.
// Sparse, so the millions of manually created subjects with no course id are
// unaffected.
subjectSchema.index({ semesterId: 1, googleCourseId: 1 }, { unique: true, sparse: true });

export const Subject = mongoose.model('Subject', subjectSchema);
