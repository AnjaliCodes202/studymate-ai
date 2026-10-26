import catchAsync from '../../utils/catchAsync.js';
import * as authService from './auth.service.js';
import { ClassroomConnection } from '../classroom/classroomConnection.model.js';

const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
};

const sendTokenResponse = (user, tokens, res, statusCode = 200) => {
    res.cookie('accessToken', tokens.accessToken, {
        ...cookieOptions,
        maxAge: 60 * 60 * 1000, // 1 hour
    });

    res.cookie('refreshToken', tokens.refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    res.status(statusCode).json({
        success: true,
        data: {
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                avatar: user.avatar,
                streak: user.streak,
            }
        }
    });
};

export const signup = catchAsync(async (req, res) => {
    const user = await authService.signupUser(req.body);
    const tokens = await authService.createTokens(user);
    sendTokenResponse(user, tokens, res, 201);
});

export const login = catchAsync(async (req, res) => {
    const { email, password } = req.body;
    const user = await authService.loginUser(email, password);
    const tokens = await authService.createTokens(user);
    sendTokenResponse(user, tokens, res, 200);
});

export const googleAuth = catchAsync(async (req, res) => {
    const user = await authService.googleAuthUser(req.body);
    const tokens = await authService.createTokens(user);
    sendTokenResponse(user, tokens, res, 200);
});

export const refresh = catchAsync(async (req, res) => {
    const { refreshToken } = req.cookies;
    const { accessToken, refreshToken: rotatedRefreshToken } = await authService.refreshAccessToken(refreshToken);

    res.cookie('accessToken', accessToken, {
        ...cookieOptions,
        maxAge: 60 * 60 * 1000, // 1 hour
    });

    // The presented refresh token is now retired, so the client has to carry its
    // replacement or the next refresh will look like a replay.
    res.cookie('refreshToken', rotatedRefreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    res.status(200).json({
        success: true,
        data: {
            accessToken
        }
    });
});

export const logout = catchAsync(async (req, res) => {
    const { refreshToken } = req.cookies;
    
    await authService.logoutUser(req.user?.id, refreshToken);

    res.cookie('accessToken', 'loggedout', {
        ...cookieOptions,
        maxAge: 10 * 1000
    });
    res.cookie('refreshToken', 'loggedout', {
        ...cookieOptions,
        maxAge: 10 * 1000
    });

    res.status(200).json({ success: true });
});

export const getMe = catchAsync(async (req, res) => {
    const connection = await ClassroomConnection.findOne({ userId: req.user._id });
    res.status(200).json({
        success: true,
        data: {
            user: {
                id: req.user._id,
                name: req.user.name,
                email: req.user.email,
                avatar: req.user.avatar,
                streak: req.user.streak,
                classroomConnected: !!connection
            }
        }
    });
});
