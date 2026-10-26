import { Semester } from './semester.model.js';

/**
 * Records the user's chosen semester and makes it the active one (API-6).
 *
 * Before this existed nothing in the repository created a Semester — the model
 * was only ever read — so no user could hold academic structure, and Google
 * Classroom sync refused every request for want of an active semester.
 *
 * Two properties matter and both are enforced here rather than by the caller:
 *
 *   One active semester per user. Every other semester is deactivated first, so
 *   choosing again switches rather than accumulating. `resolveActiveSemester`
 *   reads with `findOne({ userId, isActive: true })` and would otherwise pick an
 *   arbitrary one of several.
 *
 *   Choosing the same semester twice is not an error. The write is an upsert on
 *   (userId, number), so re-running onboarding reactivates the existing record
 *   instead of creating a duplicate.
 *
 * `userId` always comes from the session, never from the request body.
 */
/**
 * Every semester belonging to the user, active first then by number (API-1).
 *
 * Scoped in the query rather than filtered afterwards, so there is no path by
 * which another user's semester can be read from this list.
 */
export const getSemestersForUser = async (userId) => {
    return Semester.find({ userId }).sort({ isActive: -1, number: 1 });
};

/**
 * One semester, only if it belongs to the user.
 *
 * Returns null both when the id matches nothing and when it matches someone
 * else's semester. The caller turns both into the same 403, so a response
 * cannot be used to discover which semester ids exist — the rule `SEC-9`
 * established for chat.
 */
export const getSemesterForUser = async (id, userId) => {
    return Semester.findOne({ _id: id, userId });
};

export const setActiveSemester = async (userId, number) => {
    // Deactivate first, including the target: a single subsequent upsert then
    // leaves exactly one active semester whether or not this one already existed.
    await Semester.updateMany({ userId, isActive: true }, { isActive: false });

    return Semester.findOneAndUpdate(
        { userId, number },
        { userId, number, isActive: true },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );
};
