import { Subject } from './subject.model.js';
import { Semester } from '../semester/semester.model.js';

/**
 * Every subject belonging to the user, across all their semesters (API-1).
 *
 * A Subject carries no owner, so the scope is built from the semesters that do:
 * the user's semester ids are resolved first and the subjects are then queried
 * with `semesterId: { $in: ... }`. Scoping inside the query rather than
 * filtering afterwards means another user's subject is never loaded at all.
 */
export const getSubjectsForUser = async (userId) => {
    const semesters = await Semester.find({ userId }).select('_id');
    const semesterIds = semesters.map((semester) => semester._id);

    // No semesters means no subjects. Returning early also avoids an `$in: []`
    // query, which matches nothing but still round-trips.
    if (semesterIds.length === 0) return [];

    const subjects = await Subject.find({ semesterId: { $in: semesterIds }, classroomArchivedAt: null }).sort({ name: 1 }).lean();
    
    // PROG-1: Compute subject progress dynamically.
    // Progress is the percentage of assignments in this subject that have reached 'parsed' status.
    const subjectIds = subjects.map((s) => s._id);
    const { Assignment } = await import('../assignment/assignment.model.js');
    const assignments = await Assignment.find({ subjectId: { $in: subjectIds } }).select('subjectId status').lean();

    const statsBySubject = {};
    for (const a of assignments) {
        const sid = a.subjectId.toString();
        if (!statsBySubject[sid]) {
            statsBySubject[sid] = { total: 0, parsed: 0 };
        }
        statsBySubject[sid].total += 1;
        if (a.status === 'parsed') {
            statsBySubject[sid].parsed += 1;
        }
    }

    for (const s of subjects) {
        const stats = statsBySubject[s._id.toString()];
        if (stats && stats.total > 0) {
            s.progress = Math.round((stats.parsed / stats.total) * 100);
        } else {
            s.progress = 0;
        }
    }

    return subjects;
};

/**
 * Creates a subject the student entered by hand (API-6).
 *
 * `source: 'manual'` is set explicitly rather than left to the schema default,
 * because the distinction from `'classroom'` is what the sync uses to decide
 * which subjects it may archive. A manually created subject must never be
 * archived by a Classroom run that no longer sees a matching course.
 *
 * No `googleCourseId` is set, which is what keeps the sparse unique index on
 * (semesterId, googleCourseId) from applying — two manual subjects with the same
 * name are permitted, exactly as the index comment describes.
 *
 * The caller has already checked that `semesterId` belongs to the requester.
 */
export const createSubject = async ({ name, semesterId }) => {
    return Subject.create({
        name,
        semesterId,
        source: 'manual'
    });
};

export const deleteSubject = async (subjectId) => {
    await Subject.findByIdAndDelete(subjectId);
};