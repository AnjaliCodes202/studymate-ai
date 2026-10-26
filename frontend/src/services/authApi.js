import api from './api.js';

// The backend sets httpOnly accessToken/refreshToken cookies on signup and login.
// Nothing is kept in localStorage: the browser attaches the cookies automatically
// because `api` is created with withCredentials, and JS cannot read httpOnly
// cookies anyway. getMe() is how the app learns who is signed in.

export const login = async ({ email, password }) => {
    const response = await api.post('/auth/login', { email, password });
    return response.data.data.user;
};

export const loginWithGoogle = async (data) => {
    const payload = typeof data === 'string' ? { idToken: data } : data;
    const response = await api.post('/auth/google', payload);
    return response.data.data.user;
};

export const signup = async ({ name, email, password }) => {
    const response = await api.post('/auth/signup', { name, email, password });
    return response.data.data.user;
};

export const logout = async () => {
    await api.post('/auth/logout');
};

export const getMe = async () => {
    const response = await api.get('/auth/me');
    return response.data.data.user;
};
