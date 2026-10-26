class AppError extends Error {
    constructor(message, statusCode) {
        super(message);
        this.statusCode = statusCode;
        // API-2 removed a `status` property here. It existed only to be copied
        // into the response body as 'fail' or 'error', and the gateway now
        // discriminates with `success` instead. A search on 2026-08-15 found the
        // global error handler was its only reader.
        this.isOperational = true;

        Error.captureStackTrace(this, this.constructor);
    }
}

export default AppError;
