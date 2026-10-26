import { z } from 'zod';

// A semester number is chosen from a fixed set of eight in onboarding, so the
// bound is a real constraint rather than a guess. Coerced because a JSON body
// may carry it as a string.
// API-1: checked at the route boundary because the global error handler has no
// CastError branch — an unvalidated id reaching Mongoose surfaces as a 500.
export const semesterIdParamSchema = z.object({
    params: z.object({
        id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid semester ID format')
    })
});

export const createSemesterSchema = z.object({
    body: z.object({
        number: z.coerce
            .number()
            .int('Semester number must be a whole number')
            .min(1, 'Semester number must be between 1 and 8')
            .max(8, 'Semester number must be between 1 and 8')
    })
});
