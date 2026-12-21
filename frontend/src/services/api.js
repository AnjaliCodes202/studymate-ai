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

const PUBLIC_PATHS = ['/', '/login', '/signup', '/welcome'];
const isPublicPath = () => {
    const normalized = window.location.pathname.replace(/\/+$/, '') || '/';
    return PUBLIC_PATHS.includes(normalized);
};

api.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;
        const reqUrl = originalRequest?.url || '';
        const isAuthCredentialRequest =
            reqUrl.includes('/auth/refresh') ||
            reqUrl.includes('/auth/login') ||
            reqUrl.includes('/auth/signup') ||
            reqUrl.includes('/auth/google');
        
        // Intercept 401s except for auth credential/refresh endpoints to prevent loops
        if (error.response?.status === 401 && !originalRequest?._retry && !isAuthCredentialRequest) {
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
                if (!isPublicPath()) {
                    window.location.href = '/login';
                }
                return Promise.reject(err);
            }
        }
        
        return Promise.reject(error);
    }
);

export default api;
