import api from './api.js';

// Subjects (technical debt API-1).
//
// `GET /subjects` and `GET /subjects/:id` returned an empty object until
// 2026-08-15. Both are now real and scoped to the signed-in user on the server —
// a subject carries no owner of its own, so the backend resolves it through the
// semester that holds it.
//
// `progress` is present on every subject and is **always 0**: nothing computes
// it (PROG-1). Do not render it. FE-7 and FE-10 removed fabricated progress from
// this application, and displaying a real field that is permanently meaningless
// would be the same claim in a more defensible costume.

/** Every subject belonging to the signed-in user, across all their semesters. */
export const getSubjects = async () => {
    const response = await api.get('/subjects');
    return response.data.data;
};

/**
 * One subject.
 *
 * An id that does not exist and one belonging to another user both come back as
 * 403, deliberately — the response does not reveal which subject ids exist.
 */
export const getSubject = async (id) => {
    const response = await api.get(`/subjects/${id}`);
    return response.data.data;
};

/**
 * Creates a subject the student enters by hand (technical debt FE-13).
 *
 * `POST /subjects` has existed and been ownership-checked since API-6 closed,
 * and no interface called it — a student whose courses do not come from Google
 * Classroom had no way to create one.
 *
 * Only the name and the target semester are sent. `source`, `googleCourseId` and
 * ownership are all decided on the server: the semester's owner is resolved from
 * the session, and the record is stamped `source: 'manual'` there. Nothing here
 * can influence Classroom provenance or sync state.
 */
export const createSubject = async ({ name, semesterId }) => {
    const response = await api.post('/subjects', { name, semesterId });
    return response.data.data;
};

export const deleteSubject = async (id) => {
    await api.delete(`/subjects/${id}`);
};
