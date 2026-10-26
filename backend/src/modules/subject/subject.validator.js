import { z } from 'zod';

// Same ObjectId shape the lecture validator uses. Checked here so an unparseable
// id is a 400 rather than a CastError surfacing as a 500.
// API-1: checked at the route boundary because the global error handler has no
// CastError branch — an unvalidated id reaching Mongoose surfaces as a 500. The
// one in-app link to the subject page carries a slug, not an ObjectId.
export const subjectIdParamSchema = z.object({
    params: z.object({
        id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid subject ID format')
    })
});

export const createSubjectSchema = z.object({
    body: z.object({
        name: z.string().trim().min(1, 'Subject name is required'),
        semesterId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid semester ID format')
    })
});
