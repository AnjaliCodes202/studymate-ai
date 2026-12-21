import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import pinoHttp from 'pino-http';
import logger from './utils/logger.js';
import apiRoutes from './routes/api.routes.js';
import uploadsRoutes from './routes/uploads.routes.js';
import { globalErrorHandler } from './middlewares/error.middleware.js';

const app = express();

app.set('trust proxy', 1);

app.use(helmet());
app.use(helmet.crossOriginResourcePolicy({ policy: 'cross-origin' }));
const allowedOrigins = [
    'http://localhost:5173',
    'http://localhost:8080',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:8080',
    ...(process.env.FRONTEND_URL
        ? process.env.FRONTEND_URL.split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean)
        : [])
];

const corsOptions = {
    origin: (origin, callback) => {
        const cleanOrigin = origin ? origin.replace(/\/+$/, '') : origin;
        if (!cleanOrigin || allowedOrigins.includes(cleanOrigin)) {
            callback(null, true);
        } else {
            callback(null, false);
        }
    },
    credentials: true
};

app.options('*', cors(corsOptions));
app.use(cors(corsOptions));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(pinoHttp({ logger }));

// SEC-2: uploaded files are authenticated and ownership-checked. This must stay
// below cookieParser — the session guard reads the access token from a cookie —
// and must never be moved back above it.
app.use('/uploads', uploadsRoutes);

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 1000
});
app.use('/api/v1', limiter);
app.use('/api/v1', apiRoutes);
app.use('/api', limiter);
app.use('/api', apiRoutes);

// Alias /api/classroom to /api/v1/classroom to support the registered Google Redirect URI
import classroomRoutes from './modules/classroom/classroom.routes.js';
app.use('/api/classroom', classroomRoutes);

// Healthcheck
app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok' });
});

app.use(globalErrorHandler);

export default app;
