import api from './api.js';

export const getQuizByLecture = async (lectureId) => {
    const response = await api.get(`/quizzes/lecture/${lectureId}`);
    return response.data;
};

export const submitQuiz = async (quizId, answers) => {
    const response = await api.post(`/quizzes/${quizId}/submit`, { answers });
    return response.data;
};
