// Resolves the owner of a file stored under backend/uploads/ from its filename.
//
// Three record types put bytes in that directory, and each records the stored
// file differently:
//
//   Lecture     cloudinaryPublicId = the stored filename -> uploadedBy
//   Video       url = '/uploads/<filename>'              -> uploadedBy
//   Assignment  cloudinaryPublicId = the stored filename -> subjectId -> semester -> userId
//
// `cloudinaryPublicId` is a legacy persisted field name that survived `ARCH-2`
// and does NOT mean Cloudinary stores anything. It holds the local filename.
// Renaming it needs a migration this project has no tooling for (`DB-4`), and
// every existing record resolves through it.
//
// This mirrors utils/ownership.js and carries the same contract: it fails
// closed. A file sitting on disk with no record behind it has no owner, and is
// refused rather than served. That also means deleting a record revokes access
// to its file immediately, independently of whether the bytes are gone yet —
// which is what makes `ARCH-2`'s delete-file-then-delete-record ordering safe.

import { Lecture } from '../modules/lecture/lecture.model.js';
import { Video } from '../modules/video/video.model.js';
import { Assignment } from '../modules/assignment/assignment.model.js';
import { resolveSubjectOwner } from './ownership.js';

export const resolveUploadOwner = async (filename) => {
    if (!filename) return null;

    const lecture = await Lecture.findOne({ cloudinaryPublicId: filename }).select('uploadedBy');
    if (lecture) return lecture.uploadedBy;

    const video = await Video.findOne({ url: `/uploads/${filename}` }).select('uploadedBy');
    if (video) return video.uploadedBy;

    // Assignments inherit their owner through the academic hierarchy, so this
    // one needs the traversal the shared helper already performs.
    const assignment = await Assignment.findOne({ cloudinaryPublicId: filename }).select('subjectId');
    if (assignment) return resolveSubjectOwner(assignment.subjectId);

    const extractedImageAssignment = await Assignment.findOne({ 'extractedImages.filename': filename }).select('subjectId');
    if (extractedImageAssignment) return resolveSubjectOwner(extractedImageAssignment.subjectId);

    return null;
};
