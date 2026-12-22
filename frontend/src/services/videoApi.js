import api from './api.js';

export const getVideo = async (id) => {
    const response = await api.get(`/videos/${id}`);
    return response.data.data;
};

export const getVideos = async () => {
    const response = await api.get('/videos');
    return response.data.data;
};

export const processYoutubeVideo = async ({ title, url, subjectId, duration }) => {
    const response = await api.post('/videos/youtube', { title, url, subjectId, duration });
    return response.data.data;
};

export const uploadVideo = async (formData) => {
    const response = await api.post('/videos/upload', formData, {
        headers: {
            'Content-Type': 'multipart/form-data',
        },
    });
    return response.data.data;
};

export const getVideoStatus = async (id) => {
    const response = await api.get(`/videos/${id}/status`);
    return response.data.data;
};

export const updateVideoTranscript = async (id, transcript) => {
    const response = await api.put(`/videos/${id}/transcript`, { transcript });
    return response.data.data;
};
