import jwt from 'jsonwebtoken';
import AppError from '../utils/AppError.js';
import catchAsync from '../utils/catchAsync.js';
import { User } from '../modules/user/user.model.js';

export const protect = catchAsync(async (req, res, next) => {
    let token;

    // 1. Get token from cookies or auth header
    if (req.cookies && req.cookies.accessToken) {
        token = req.cookies.accessToken;
    } else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
        token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
        return next(new AppError('You are not logged in. Please log in to get access.', 401));
    }

    // 2. Verify token
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        
        // 3. Check if user still exists
        const currentUser = await User.findById(decoded.id);
        if (!currentUser) {
            return next(new AppError('The user belonging to this token does no longer exist.', 401));
        }

        // Grant access to protected route
        req.user = currentUser;
        next();
    } catch (err) {
        return next(new AppError('Invalid token or token expired.', 401));
    }
});
