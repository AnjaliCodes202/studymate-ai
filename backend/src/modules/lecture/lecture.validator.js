import { z } from 'zod';

export const uploadLectureSchema = z.object({
    body: z.object({
        title: z.string().min(1, 'Title is required'),
        description: z.string().optional(),
        semesterId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid semester ID format'),
        subjectId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid subject ID format')
    })
});
