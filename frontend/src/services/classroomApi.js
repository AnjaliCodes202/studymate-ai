import api from './api.js';

// Google Classroom connection (Phase 9A).
//
// The Google tokens live only on the backend and are never sent to the browser,
// so nothing here handles a token. Connecting is a full page redirect to Google
// rather than an XHR, because the consent screen has to be shown to the user.

export const getClassroomStatus = async () => {
    const response = await api.get('/classroom/status');
    return response.data.data;
};

export const getClassroomAuthUrl = async () => {
    const response = await api.get('/classroom/auth-url');
    return response.data.data.url;
};

export const disconnectClassroom = async () => {
    await api.delete('/classroom/disconnect');
};

// Sync (Phase 9B). Ownership is resolved from the session on the server, so
// nothing here sends a user id. `courseIds` only narrows which of the user's own
// courses to import.

export const getClassroomCourses = async () => {
    const response = await api.get('/classroom/courses');
    return response.data.data.courses;
};

export const startClassroomSync = async (courseIds) => {
    const response = await api.post('/classroom/sync', courseIds ? { courseIds } : {});
    return response.data.data;
};

export const getSyncStatus = async () => {
    const response = await api.get('/classroom/sync/status');
    return response.data.data;
};

export const getSyncHistory = async (limit = 10) => {
    const response = await api.get('/classroom/sync/history', { params: { limit } });
    return response.data.data.runs;
};
