import axios from 'axios';
import { API_BASE_URL } from './apiConfig.js';

const api = axios.create({
    // FE-4: this was the literal `http://localhost:5000/api`, commented as a
    // placeholder. The address is configuration, stated once in apiConfig.js.
    baseURL: API_BASE_URL,
    headers: {
        'Content-Type': 'application/json',
    },
    // The backend issues httpOnly auth cookies, so every request must carry them.
    // This is the single supported way to identify a user; no client-supplied id.
    withCredentials: true,
});

let isRefreshing = false;
let failedQueue = [];

const processQueue = (error) => {
    failedQueue.forEach(prom => {
        if (error) {
            prom.reject(error);
        } else {
            prom.resolve();
        }
    });
    failedQueue = [];
};

api.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;
        
        // Intercept 401s except for refresh and login endpoints to prevent loops
        if (error.response?.status === 401 && !originalRequest._retry && !originalRequest.url.includes('/auth/refresh') && !originalRequest.url.includes('/auth/login')) {
            if (isRefreshing) {
                return new Promise((resolve, reject) => {
                    failedQueue.push({ resolve, reject });
                }).then(() => {
                    return api(originalRequest);
                }).catch(err => {
                    return Promise.reject(err);
                });
            }
            
            originalRequest._retry = true;
            isRefreshing = true;
            
            try {
                // POST to refresh token endpoint
                await axios.post(`${API_BASE_URL}/auth/refresh`, {}, { withCredentials: true });
                isRefreshing = false;
                processQueue(null);
                return api(originalRequest);
            } catch (err) {
                isRefreshing = false;
                processQueue(err);
                if (window.location.pathname !== '/login') {
                    window.location.href = '/login';
                }
                return Promise.reject(err);
            }
        }
        
        return Promise.reject(error);
    }
);

export default api;
