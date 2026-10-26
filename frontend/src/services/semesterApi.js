import api from './api.js';

// Semesters (technical debt API-6).
//
// The semester is the root of the academic hierarchy: subjects hang off it and
// lectures hang off those, and Google Classroom sync refuses to run until one is
// active. Onboarding has always asked which semester the student is in and had
// nowhere to send the answer.

/**
 * Records the chosen semester and makes it the active one.
 *
 * The owner comes from the session cookie on the server, so nothing here sends a
 * user id. Choosing again switches the active semester rather than adding one,
 * and choosing the same number twice is not an error.
 */
export const createSemester = async (number) => {
    const response = await api.post('/semesters', { number });
    return response.data.data;
};

/** Every semester belonging to the signed-in user, the active one first (API-1). */
export const getSemesters = async () => {
    const response = await api.get('/semesters');
    return response.data.data;
};

/**
 * One semester (API-1).
 *
 * Used to label a subject with the semester it sits in. An unknown id and
 * another user's semester both return 403, so the caller treats any failure as
 * "no semester to show" rather than distinguishing them.
 */
export const getSemester = async (id) => {
    const response = await api.get(`/semesters/${id}`);
    return response.data.data;
};
