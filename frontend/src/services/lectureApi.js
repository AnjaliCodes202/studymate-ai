import api from './api.js';

// Lectures (technical debt FE-12).
//
// `GET /lectures` has worked since the lecture module was built, and nothing in
// the frontend called it — uploaded lectures were processed, indexed, and then
// visible nowhere. This module is what connects the two.
//
// A module named lectureApi.js existed before and was deleted by FE-1, because
// it fabricated its return value and had no importer. This one performs a real
// request; `test_service_clients.js` asserts that it does.

/**
 * Every lecture belonging to the signed-in user, newest first.
 *
 * The backend filters by owner from the session cookie, so nothing here sends a
 * user id and there is no way to ask for someone else's lectures. The route is
 * not scoped to a subject, so a caller wanting one subject's lectures filters
 * the result by `subjectId`.
 */
export const getLectures = async () => {
    const response = await api.get('/lectures');
    return response.data.data;
};

export const getLectureSummary = async (lectureId) => {
    const response = await api.get(`/lectures/${lectureId}/summary`);
    return response.data;
};

export const getLectureStatus = async (lectureId) => {
    const response = await api.get(`/lectures/${lectureId}/status`);
    return response.data;
};

export const getLecture = async (lectureId) => {
    const response = await api.get(`/lectures/${lectureId}`);
    return response.data;
};

export const reindexLecture = async (lectureId) => {
    const response = await api.post(`/lectures/${lectureId}/reindex`);
    return response.data;
};

export const isLecturePending = (status) => ['uploaded', 'queued', 'processing'].includes(status);
