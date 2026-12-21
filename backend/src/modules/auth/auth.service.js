import argon2 from 'argon2';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { User } from '../user/user.model.js';
import { Token } from './auth.model.js';
import AppError from '../../utils/AppError.js';

const signToken = (id, secret, expiresIn) => {
    return jwt.sign({ id }, secret, { expiresIn });
};

export const createTokens = async (user) => {
    const accessToken = signToken(user._id, process.env.JWT_SECRET, process.env.JWT_EXPIRES_IN || '1h');

    // The jti is what makes each refresh token unique. Without it, two tokens
    // signed for the same user in the same second are byte-identical, because
    // the payload and the second-resolution iat/exp are all the signature has to
    // work with. Rotation depends on the replacement differing from the token it
    // replaces, and the store is keyed by token value, so a collision would
    // retire and re-issue the same string.
    const refreshToken = jwt.sign(
        { id: user._id, jti: crypto.randomUUID() },
        process.env.JWT_REFRESH_SECRET,
        { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' }
    );

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7); // 7 days

    await Token.create({
        userId: user._id,
        token: refreshToken,
        expiresAt
    });

    return { accessToken, refreshToken };
};

export const signupUser = async ({ name, email, password }) => {
    const existingUser = await User.findOne({ email });
    if (existingUser) {
        throw new AppError('Email is already in use', 400);
    }

    const passwordHash = await argon2.hash(password);
    
    const user = await User.create({
        name,
        email,
        passwordHash
    });

    return user;
};

export const loginUser = async (email, password) => {
    console.log('Login attempt:', email, 'pwd length:', password?.length);
    // The only place that needs the hash, so the only place that selects it.
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
        console.log('User not found');
        throw new AppError('Incorrect email or password', 401);
    }

    console.log('User found:', user.email);
    const isPasswordValid = await argon2.verify(user.passwordHash, password);
    console.log('Password valid?', isPasswordValid);
    if (!isPasswordValid) {
        throw new AppError('Incorrect email or password', 401);
    }

    return user;
};

export const refreshAccessToken = async (refreshToken) => {
    if (!refreshToken) {
        throw new AppError('No refresh token provided', 401);
    }

    const tokenDoc = await Token.findOne({ token: refreshToken });
    if (!tokenDoc) {
        throw new AppError('Invalid or expired refresh token', 401);
    }

    // A retired token presented again means two parties hold it: whoever it was
    // issued to, and whoever copied it. There is no way to tell which one is
    // asking, so every refresh token for this user is revoked and both are sent
    // back to the login page. Without this the thief simply keeps rotating and
    // the theft is never observable.
    if (tokenDoc.usedAt) {
        await Token.deleteMany({ userId: tokenDoc.userId });
        throw new AppError('Refresh token reuse detected, please login again', 401);
    }

    if (tokenDoc.expiresAt < new Date()) {
        await Token.findByIdAndDelete(tokenDoc._id);
        throw new AppError('Refresh token expired, please login again', 401);
    }

    let decoded;
    try {
        decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch (err) {
        throw new AppError('Invalid refresh token signature', 401);
    }

    const user = await User.findById(decoded.id);
    if (!user) {
        throw new AppError('User no longer exists', 401);
    }

    // Retire the presented token, then issue its replacement. Two refreshes
    // racing on the same token can both pass the usedAt check above and both
    // succeed; that leaves two live tokens rather than raising a false reuse
    // alarm, and is the accepted trade-off for keeping this a plain
    // read-then-write instead of an atomic conditional update.
    await Token.findByIdAndUpdate(tokenDoc._id, { usedAt: new Date() });

    const { accessToken, refreshToken: rotatedRefreshToken } = await createTokens(user);

    return { accessToken, refreshToken: rotatedRefreshToken, user };
};

export const logoutUser = async (userId, refreshToken) => {
    if (refreshToken) {
        await Token.findOneAndDelete({ token: refreshToken });
    }
};

export const googleAuthUser = async ({ idToken, accessToken }) => {
    let verifiedEmail = null;
    let verifiedName = null;
    let avatar = null;

    if (accessToken) {
        const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) {
            throw new AppError('Could not verify Google account token.', 401);
        }
        const payload = await res.json();
        if (!payload?.email || payload.email_verified === false) {
            throw new AppError('Google account email is not verified.', 401);
        }
        verifiedEmail = payload.email;
        verifiedName = payload.name || null;
        avatar = payload.picture || null;
    } else if (idToken) {
        const clientId = process.env.GOOGLE_CLIENT_ID;
        if (!clientId) {
            throw new AppError('Google ID-token verification is not configured on the server.', 500);
        }
        const { OAuth2Client } = await import('google-auth-library');
        try {
            const client = new OAuth2Client(clientId);
            const ticket = await client.verifyIdToken({
                idToken,
                audience: clientId,
            });
            const payload = ticket.getPayload();
            if (payload && payload.email && payload.email_verified !== false) {
                verifiedEmail = payload.email;
                verifiedName = payload.name || null;
                avatar = payload.picture || null;
            }
        } catch {
            throw new AppError('Invalid Google identity token.', 401);
        }
    }

    if (!verifiedEmail) {
        throw new AppError('Could not verify Google account email.', 400);
    }

    let user = await User.findOne({ email: verifiedEmail });
    if (!user) {
        const randomPassword = crypto.randomBytes(32).toString('hex');
        const passwordHash = await argon2.hash(randomPassword);
        user = await User.create({
            name: verifiedName || verifiedEmail.split('@')[0],
            email: verifiedEmail,
            passwordHash,
            avatar,
        });
    }

    return user;
};

