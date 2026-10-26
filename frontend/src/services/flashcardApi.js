import api from './api.js';

export const getFlashcardsByLecture = async (lectureId) => {
    const response = await api.get(`/flashcards/lecture/${lectureId}`);
    return response.data;
};
