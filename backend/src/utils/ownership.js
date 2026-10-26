// Shared ownership resolution for records that inherit their owner from a parent.
//
// Lectures and videos carry uploadedBy directly, so their modules check it inline.
// These do not:
//
//   Quiz, FlashcardDeck -> lectureId -> Lecture.uploadedBy
//                       or videoId   -> Video.uploadedBy
//   Assignment          -> subjectId -> Subject.semesterId -> Semester.userId
//
// Every helper here fails closed. A record whose owner cannot be resolved —
// because the parent was deleted, or the reference was never set — is refused
// rather than read as "unowned, therefore anyone may access it".

import { Lecture } from '../modules/lecture/lecture.model.js';
import { Video } from '../modules/video/video.model.js';
import { Subject } from '../modules/subject/subject.model.js';
import { Semester } from '../modules/semester/semester.model.js';

// Compared by value: req.user._id and a stored reference are distinct ObjectId
// instances even when they identify the same user.
export const isOwnedBy = (ownerId, userId) => {
    if (!ownerId || !userId) return false;
    return ownerId.toString() === userId.toString();
};

// Owner of the lecture or video a quiz or deck was generated from. Either link may
// be set; whichever resolves first wins. Returns null when neither does.
export const resolveMaterialOwner = async ({ lectureId, videoId } = {}) => {
    if (lectureId) {
        const lecture = await Lecture.findById(lectureId).select('uploadedBy');
        if (lecture) return lecture.uploadedBy;
    }
    if (videoId) {
        const video = await Video.findById(videoId).select('uploadedBy');
        if (video) return video.uploadedBy;
    }
    return null;
};

// Owner of a semester, read directly from it. Added for API-6: creating a
// subject has to check the semester it will be attached to, and at that point no
// Subject exists for resolveSubjectOwner to start from.
export const resolveSemesterOwner = async (semesterId) => {
    if (!semesterId) return null;

    const semester = await Semester.findById(semesterId).select('userId');
    return semester ? semester.userId : null;
};

// Owner of a subject, reached through the semester that holds it. A Semester
// belongs to exactly one user, which is what makes a subject user-scoped.
export const resolveSubjectOwner = async (subjectId) => {
    if (!subjectId) return null;

    const subject = await Subject.findById(subjectId).select('semesterId');
    if (!subject || !subject.semesterId) return null;

    const semester = await Semester.findById(subject.semesterId).select('userId');
    return semester ? semester.userId : null;
};
