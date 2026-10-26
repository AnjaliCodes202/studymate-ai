import * as chatService from './chat.service.js';
import { isOwnedBy, resolveMaterialOwner } from '../../utils/ownership.js';
import catchAsync from '../../utils/catchAsync.js';
import AppError from '../../utils/AppError.js';

// The :lectureId slot carries a lecture id for lecture chat and a video id for
// video chat — the video sidebar posts a video id into the same slot (see AI-1).
// The id is therefore resolved as either, and refused when it is neither, so a
// deleted, unknown or ownerless parent is denied rather than read as unowned.
//
// Both callers are refused with 403 whether the parent is missing or simply not
// theirs, so the response does not disclose which lecture ids exist.
const resolveChatOwner = async (id) => {
    let owner = await resolveMaterialOwner({ lectureId: id, videoId: id });
    if (owner) return owner;
    
    // Support assignments
    const { Assignment } = await import('../assignment/assignment.model.js');
    const assignment = await Assignment.findById(id).select('subjectId');
    if (assignment) {
        const { resolveSubjectOwner } = await import('../../utils/ownership.js');
        return await resolveSubjectOwner(assignment.subjectId);
    }
    return null;
};

// BE-3: both handlers used to catch their own errors and build their own error
// responses. Known failures are now `AppError`s handed to the central error
// middleware. The logging here already used the request-scoped structured
// logger and is unchanged.
//
// `streamChat` is the one place in the gateway that cannot be wrapped in
// `catchAsync` — see the comment on its catch block.

export const getHistory = catchAsync(async (req, res, next) => {
    const { referenceId } = req.params;
    const userId = req.user._id;

    const ownerId = await resolveChatOwner(referenceId);
    if (!isOwnedBy(ownerId, userId)) {
        return next(new AppError('Not authorized to access this conversation', 403));
    }

    const conversation = await chatService.getConversationHistory(referenceId, userId);
    res.status(200).json({ success: true, data: conversation });
});

export const streamChat = async (req, res, next) => {
    try {
        const { referenceId } = req.params;
        // Video chat posts to this same route with a video id in the :lectureId
        // slot. When it also names the video explicitly, that is forwarded as the
        // canonical scope. Absent for lecture chat, which is unchanged.
        const { message, videoId } = req.body;
        const userId = req.user._id;

        // Authorized before the request body is acted on. The scope comes from the
        // authenticated session and the route param only; a videoId in the body
        // never widens what may be reached.
        const ownerId = await resolveChatOwner(referenceId);
        if (!isOwnedBy(ownerId, userId)) {
            return next(new AppError('Not authorized to access this conversation', 403));
        }

        // BE-3 deliberately left this check in the controller rather than moving
        // it to the validator middleware. Middleware runs *before* the handler,
        // so validating the body there would answer 400 to an unauthorized
        // caller who sent no message — reversing the order SEC-9 established,
        // which is that authorization is decided before the body is looked at.
        // The shared mechanism is the wrong shape for this one rule.
        if (!message) {
            return next(new AppError('Message is required', 400));
        }

        // PROG-1: Record active study action
        const { User } = await import('../user/user.model.js');
        await User.recordActivity(req.user._id);

        // Detect if referenceId is a video
        let finalVideoId = videoId;
        if (!finalVideoId) {
            const { Video } = await import('../video/video.model.js');
            const isVideo = await Video.exists({ _id: referenceId });
            if (isVideo) {
                finalVideoId = referenceId;
            }
        }

        // The service will handle piping to res directly
        await chatService.handleChatStream(referenceId, userId, message, res, finalVideoId);

    } catch (error) {
        // This handler cannot use `catchAsync`. Once the SSE stream has started
        // the response is committed — headers sent, `Content-Type:
        // text/event-stream`, bytes already written — and the central error
        // middleware would call `res.status().json()` on it, which throws
        // ERR_HTTP_HEADERS_SENT and severs the stream mid-answer.
        //
        // So the two cases are separated: before the stream starts, the error
        // goes to the central handler like everywhere else; after it starts, the
        // stream is closed and the failure is logged rather than rendered.
        if (res.headersSent) {
            req.log.error(error, 'Chat stream failed after the response had started');
            return res.end();
        }
        return next(error);
    }
};
