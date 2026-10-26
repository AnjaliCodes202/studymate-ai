import AppError from '../utils/AppError.js';
import logger from '../utils/logger.js';

// API-2: every response the gateway emits carries `success` as its
// discriminator — `{ success: true, ... }` or `{ success: false, message }`.
// This handler used to answer with `{ status: 'fail' | 'error', message }`,
// which was the second of the two envelopes the register recorded. `message` is
// unchanged, because it is the key all thirteen frontend error paths read.
export const globalErrorHandler = (err, req, res, next) => {
    err.statusCode = err.statusCode || 500;

    if (process.env.NODE_ENV === 'development') {
        logger.error({ err }, 'Error caught by global handler');
        res.status(err.statusCode).json({
            success: false,
            error: err,
            message: err.message,
            stack: err.stack
        });
    } else {
        // Production error handling
        if (err.isOperational) {
            res.status(err.statusCode).json({
                success: false,
                message: err.message
            });
        } else {
            // Programming or other unknown error
            logger.error({ err }, 'Unknown Error');
            res.status(500).json({
                success: false,
                message: 'Something went very wrong!'
            });
        }
    }
};
