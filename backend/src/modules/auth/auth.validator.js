import { z } from 'zod';

export const signupSchema = z.object({
    body: z.object({
        name: z.string().min(2, 'Name must be at least 2 characters').max(50),
        email: z.string().email('Invalid email address'),
        password: z.string().min(8, 'Password must be at least 8 characters')
    })
});

export const loginSchema = z.object({
    body: z.object({
        email: z.string().email('Invalid email address'),
        password: z.string().min(1, 'Password is required')
    })
});

export const googleAuthSchema = z.object({
    body: z.object({
        idToken: z.string().optional(),
        email: z.string().email().optional(),
        name: z.string().optional(),
    }).refine((data) => data.idToken || data.email, {
        message: 'Either idToken or email is required'
    })
});

