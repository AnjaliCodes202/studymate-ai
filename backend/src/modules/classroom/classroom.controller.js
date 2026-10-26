import catchAsync from '../../utils/catchAsync.js';
import logger from '../../utils/logger.js';
import * as classroomService from './classroom.service.js';

const getFrontendUrl = () => {
    const raw = process.env.FRONTEND_URL || 'http://localhost:8080';
    const first = raw.split(',')[0].trim();
    return first === 'http://localhost:5173' ? 'http://localhost:8080' : first;
};

/**
 * The callback is reached by a browser redirect from Google, not by fetch(), so
 * every outcome has to end as a redirect back into the app. Returning JSON here
 * would leave the user staring at a raw API response.
 */
const redirectToApp = (res, params) =>
    res.redirect(`${getFrontendUrl()}/connect-classroom?${new URLSearchParams(params)}`);

export const getAuthUrl = catchAsync(async (req, res) => {
    const url = classroomService.buildConsentUrl(req.user._id);
    res.status(200).json({ success: true, data: { url } });
});

export const handleCallback = catchAsync(async (req, res) => {
    const { code, state, error } = req.query;

    // The user declined consent, or Google reported a problem.
    if (error) {
        return redirectToApp(res, { classroom: 'error', reason: error });
    }
    if (!code || !state) {
        return redirectToApp(res, { classroom: 'error', reason: 'missing_code_or_state' });
    }

    let userIdFromState;
    try {
        userIdFromState = classroomService.verifyOAuthState(state);
    } catch (stateError) {
        return redirectToApp(res, { classroom: 'error', reason: 'invalid_state' });
    }

    // This route runs behind `protect`, so req.user is the signed-in user and the
    // state says who started the flow. Requiring the two to match is what stops
    // someone completing a flow they started against another user's session.
    if (userIdFromState !== req.user._id.toString()) {
        logger.warn(`Classroom OAuth state/session mismatch for user ${req.user._id}`);
        return redirectToApp(res, { classroom: 'error', reason: 'state_mismatch' });
    }

    try {
        const tokens = await classroomService.exchangeCodeForTokens(code);
        const account = await classroomService.fetchGoogleAccount(tokens.access_token);
        await classroomService.saveConnection(req.user._id, tokens, account);
    } catch (connectError) {
        logger.warn(`Classroom connect failed for user ${req.user._id}: ${connectError.message}`);
        return redirectToApp(res, { classroom: 'error', reason: 'connect_failed' });
    }

    redirectToApp(res, { classroom: 'connected' });
});

export const getStatus = catchAsync(async (req, res) => {
    const status = await classroomService.getConnectionStatus(req.user._id);
    res.status(200).json({ success: true, data: status });
});

export const disconnect = catchAsync(async (req, res) => {
    await classroomService.disconnect(req.user._id);
    res.status(200).json({ success: true, data: { connected: false } });
});

export const getCourses = catchAsync(async (req, res) => {
    const courses = await classroomService.listCoursesForUser(req.user._id);
    res.status(200).json({ success: true, data: { courses } });
});

export const startSync = catchAsync(async (req, res) => {
    // Ownership is resolved from the session. `courseIds` only narrows which of
    // the user's own courses to import; it can never widen the scope.
    const syncRun = await classroomService.startSyncRun(req.user._id, req.body?.courseIds);
    res.status(202).json({
        success: true,
        data: { syncRunId: syncRun._id, jobId: syncRun.jobId, status: syncRun.status }
    });
});

export const getSyncStatus = catchAsync(async (req, res) => {
    const syncRun = await classroomService.getLatestSyncRun(req.user._id);
    if (!syncRun) {
        return res.status(200).json({ success: true, data: { hasRun: false } });
    }

    res.status(200).json({
        success: true,
        data: {
            hasRun: true,
            syncRunId: syncRun._id,
            status: syncRun.status,
            progress: syncRun.progress,
            stage: syncRun.stage,
            counts: syncRun.counts,
            errorCount: syncRun.errors.length,
            startedAt: syncRun.startedAt,
            finishedAt: syncRun.finishedAt
        }
    });
});

export const getSyncHistory = catchAsync(async (req, res) => {
    const runs = await classroomService.getSyncHistory(req.user._id, req.query.limit);
    res.status(200).json({
        success: true,
        data: {
            runs: runs.map(run => ({
                syncRunId: run._id,
                status: run.status,
                trigger: run.trigger,
                counts: run.counts,
                errorCount: run.errors.length,
                startedAt: run.startedAt,
                finishedAt: run.finishedAt
            }))
        }
    });
});
