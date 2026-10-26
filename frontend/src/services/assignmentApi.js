import api from './api.js';

export const uploadAssignment = async (formData) => {
    const response = await api.post('/assignments/upload', formData, {
        headers: {
            'Content-Type': 'multipart/form-data',
        },
    });
    return response.data;
};

export const getAssignmentStatus = async (id) => {
    const response = await api.get(`/assignments/${id}/status`);
    return response.data;
};

export const getAssignment = async (id) => {
    const response = await api.get(`/assignments/${id}`);
    return response.data;
};

export const getAssignments = async (arg) => {
    let params = {};
    if (arg && typeof arg === 'object' && !Array.isArray(arg)) {
        params = arg;
    } else if (Array.isArray(arg) && arg[1]) {
        params = { semesterId: arg[1] };
    } else if (typeof arg === 'string' && arg !== 'assignments') {
        params = { semesterId: arg };
    }
    const response = await api.get('/assignments', { params });
    return response.data.data;
};
