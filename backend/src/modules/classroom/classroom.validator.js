import { z } from 'zod';

/**
 * Google sends the user back to /callback with either (code, state) on success
 * or (error, state) when consent was declined.
 *
 * Every field is optional here on purpose. This schema's job is to reject values
 * of the wrong shape — a repeated query parameter arrives as an array, which
 * would otherwise reach the controller as something that is not a string. Which
 * fields are actually required is decided by the controller, because a missing
 * one has to redirect the browser back to the app rather than return JSON.
 */
export const oauthCallbackSchema = z.object({
    query: z.object({
        code: z.string().min(1, 'code must be a non-empty string').optional(),
        state: z.string().min(1, 'state must be a non-empty string').optional(),
        error: z.string().min(1, 'error must be a non-empty string').optional()
    })
});

/**
 * `courseIds` narrows a sync to a subset of the user's own courses. Omitting it
 * syncs everything. It is a filter, never a grant: the worker still lists only
 * the courses the connected Google account can see.
 */
export const startSyncSchema = z.object({
    body: z.object({
        courseIds: z.array(z.string().min(1)).max(200).optional()
    })
});

export const syncHistorySchema = z.object({
    query: z.object({
        limit: z.coerce.number().int().min(1).max(50).optional()
    })
});
