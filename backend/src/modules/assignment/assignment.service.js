import { Assignment } from './assignment.model.js';
import { Lecture } from '../lecture/lecture.model.js';
import { assignmentQueue } from '../../queue/assignment.queue.js';
import aiClient from '../../services/ai/ai.client.js';
import logger from '../../utils/logger.js';
import AppError from '../../utils/AppError.js';
import * as lectureService from '../lecture/lecture.service.js';
import { Subject } from '../subject/subject.model.js';
import { Semester } from '../semester/semester.model.js';
import { extensionForMimeType } from '../../middlewares/upload.middleware.js';
import { resolveSubjectOwner } from '../../utils/ownership.js';

// BE-1: this file was 0 bytes and storage, persistence and queueing all lived in
// the controller.
//
// The ownership check stayed in the controller, and its position matters: it
// runs before the file is stored and before any record is written, so an
// assignment cannot be attached to another user's subject and no bytes are
// written on a refused request. Moving it here would put it after the work it
// exists to prevent.

/**
 * Stores an uploaded assignment file under its real extension.
 *
 * The extension is resolved from the MIME type rather than trusted from the
 * filename, because the AI service routes to a loader on the stored name — AI-3.
 * The upload filter has already rejected anything without a mapping, so the
 * guard exists to stop a future filter change reintroducing mis-stored files.
 *
 * Throws `AppError` for an unsupported type (400) or a storage failure (500),
 * with the messages this path produced before.
 */
export const storeAssignmentFile = async (file) => {
    const extension = extensionForMimeType(file.mimetype);
    if (!extension) {
        throw new AppError('Invalid file type. Only PDF, DOCX, and PPTX are supported.', 400);
    }

    try {
        return await lectureService.storeUploadedFile(file.buffer, 'assignments', extension);
    } catch {
        throw new AppError('File upload failed', 500);
    }
};

/**
 * Creates the assignment record and queues its extraction.
 *
 * The job id is written back onto the record after the job is added, so a record
 * always exists before anything can reference it. Extraction is asynchronous;
 * the record is returned in its `uploaded` state.
 */
export const createAssignmentRecord = async ({
    subjectId, title, category, dueDate, points, instructions, storedFile
}) => {
    const assignment = new Assignment({
        subjectId,
        title: title || 'Untitled Assignment',
        category,
        dueDate,
        points,
        instructions,
        fileUrl: storedFile.url,
        // Legacy persisted field name, holding the local filename. See the note
        // in lecture.controller.js.
        cloudinaryPublicId: storedFile.filename,
        status: 'uploaded'
    });

    await assignment.save();

    const job = await assignmentQueue.add('extract-assignment', {
        assignmentId: assignment._id
    });

    assignment.jobId = job.id;
    await assignment.save();

    return assignment;
};

/** One assignment by id, or null. The caller resolves ownership through it. */
export const findAssignmentById = (id) => Assignment.findById(id);

/**
 * The status fields only, plus `subjectId` — which is selected because the
 * ownership check has nothing to resolve through without it.
 */
export const findAssignmentStatusById = (id) =>
    Assignment.findById(id).select('status extractionMetadata errorDetails subjectId');

/** Lists all assignments belonging to active subjects in the user's active/specified semester. */
export const listAssignmentsForUser = async (userId, options = {}) => {
    const semesterId = typeof options === 'string' ? options : options?.semesterId;
    const subjectId = typeof options === 'object' ? options?.subjectId : null;

    if (subjectId) {
        return Assignment.find({ subjectId })
            .populate('subjectId', 'name semesterId')
            .sort('-createdAt');
    }

    let targetSemesterIds;
    if (semesterId) {
        targetSemesterIds = [semesterId];
    } else {
        const activeSemester = await Semester.findOne({ userId, isActive: true }).select('_id');
        if (activeSemester) {
            targetSemesterIds = [activeSemester._id];
        } else {
            const semesters = await Semester.find({ userId }).select('_id');
            targetSemesterIds = semesters.map(s => s._id);
        }
    }
    
    // Only subjects that belong to the target semester AND are NOT archived
    const subjects = await Subject.find({
        semesterId: { $in: targetSemesterIds },
        classroomArchivedAt: null
    }).select('_id');
    const subjectIds = subjects.map(s => s._id);
    
    return Assignment.find({ subjectId: { $in: subjectIds } })
        .populate('subjectId', 'name semesterId')
        .sort('-createdAt');
};

const inFlightExtractions = new Map();

const SEARCH_STOP_WORDS = new Set([
    'a', 'an', 'the', 'and', 'or', 'but', 'if', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
    'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'this', 'that', 'these',
    'those', 'what', 'which', 'who', 'whom', 'where', 'when', 'why', 'how', 'can', 'could',
    'should', 'would', 'will', 'do', 'does', 'did', 'have', 'has', 'had', 'not', 'no', 'yes',
    'all', 'each', 'every', 'any', 'some', 'explain', 'define', 'describe', 'find', 'calculate',
    'compute', 'show', 'give', 'write', 'solve', 'question', 'questions', 'assignment', 'answer',
    'answers', 'correctly', 'please', 'help', 'using', 'used', 'use', 'between', 'shown', 'below',
    'following', 'given', 'student', 'prompt', 'instructions', 'note', 'submit', 'format', 'only'
]);

export const extractGoogleDriveFileId = (fileUrl) => {
    if (!fileUrl || typeof fileUrl !== 'string') return null;
    const pathMatch = fileUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (pathMatch) return pathMatch[1];
    const queryMatch = fileUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    return queryMatch ? queryMatch[1] : null;
};

const isLocalUploadUrl = (url) =>
    typeof url === 'string' && url.includes('/uploads/') && !url.includes('drive.google.com');

/**
 * Resolves the local gateway file URL for an assignment, matching Classroom
 * coursework attachments to their locally stored Lecture document.
 */
export const resolveAssignmentSource = async (assignment) => {
    if (!assignment) return { fileUrl: null, lecture: null };

    if (isLocalUploadUrl(assignment.localFileUrl)) {
        return { fileUrl: assignment.localFileUrl, lecture: null };
    }
    if (isLocalUploadUrl(assignment.fileUrl)) {
        return { fileUrl: assignment.fileUrl, lecture: null };
    }

    const driveFileId = extractGoogleDriveFileId(assignment.fileUrl);
    const subjectId = assignment.subjectId?._id || assignment.subjectId;
    if (!subjectId || (!driveFileId && !assignment.googleCourseWorkId)) {
        return { fileUrl: null, lecture: null };
    }

    const orFilters = [];
    if (assignment.googleCourseWorkId && driveFileId) {
        orFilters.push({ googleMaterialId: `${assignment.googleCourseWorkId}:${driveFileId}` });
    }
    if (driveFileId) {
        orFilters.push({ googleDriveFileId: driveFileId });
    }

    if (!orFilters.length) return { fileUrl: null, lecture: null };

    const lecture = await Lecture.findOne({ subjectId, $or: orFilters });
    return {
        fileUrl: lecture?.fileUrl || null,
        lecture: lecture || null
    };
};

const OCR_WORD_FIXES = [
    [/\b(?:Oth|0th)\s*node\b/gi, '0th node'],
    [/\b3d\s+node\b/gi, '3rd node'],
    [/\bWnn\s*=/g, 'W_nm = '],
    [/\be\.g\.\s*w2\b/gi, 'e.g. w2'],
    [/\bW1\s*=/g, 'W1 = '],
    [/\bW2\s*=/g, 'W2 = '],
    [/-\s+(\d)/g, '-$1'],
    [/(\d)-(\d)/g, '$1 -$2'],
    [/fory\s*<\s*(\d+)/gi, 'for y < $1'],
    [/fort\s*=\s*(\d+)/gi, 'for t = $1'],
    [/\bWha\b(?=\s|$)/g, 'What'],
    [/arerepresented/gi, 'are represented'],
    [/asfollows/gi, 'as follows'],
    [/weightbetween/gi, 'weight between'],
    [/asdepicted/gi, 'as depicted'],
    [/layerand/gi, 'layer and'],
    [/Allweightshavenotbeenshowntomaintainclarity/gi, 'All weights have not been shown to maintain clarity'],
    [/activationfunction/gi, 'activation function'],
    [/toboth/gi, 'to both'],
    [/thehiddenlayer/gi, 'the hidden layer'],
    [/thehidden/gi, 'the hidden'],
    [/outputlayer/gi, 'output layer'],
    [/Theloss/gi, 'The loss'],
    [/isdefinedas/gi, 'is defined as '],
    [/²where/gi, '² where '],
    [/\^2is\s*the\b/gi, '^2 is the'],
    [/\bisthe\b/gi, 'is the'],
    [/wheretisthe/gi, 'where t is the '],
    [/tisthe/gi, 't is the'],
    [/truelabel/gi, 'true label'],
    [/aregiven/gi, 'are given'],
    [/closestanswer/gi, 'closest answer'],
    [/Findthegradientcomponent/gi, 'Find the gradient component'],
    [/thenetworkshownbelowif/gi, 'the network shown below if '],
    [/istheloss/gi, 'is the loss'],
    [/thetarget/gi, 'the target'],
    [/targetand/gi, 'target and'],
    [/thenon-linearity/gi, 'the non-linearity'],
    [/non-linearity\s*(?:fuis|fu\)is|fu)/gi, 'non-linearity f_NL(.) is'],
    [/\bfuis\b/gi, 'f_NL(.) is'],
    [/thesigmoid/gi, 'the sigmoid'],
    [/represented\s*as\s*(?:a|o)\(\)/gi, 'represented as σ(.)'],
    [/representedasa\(\)/gi, 'represented as σ(.)'],
    [/thatwe/gi, 'that we'],
    [/anAND\s*functionusinga/gi, 'an AND function using a'],
    [/functionusinga/gi, 'function using a'],
    [/single\s*neuronasshownbelow/gi, 'single neuron as shown below'],
    [/asshownbelow/gi, 'as shown below'],
    [/ofour/gi, 'of our'],
    [/wouldbeapossiblecombinationoftheweightsandbias/gi, 'would be a possible combination of the weights and bias'],
    [/giveninput/gi, 'given input'],
    [/theoutput/gi, 'the output'],
    [/outputatnode/gi, 'output at node'],
    [/aand\s+a\s*for\s*given/gi, 'a1 and a2 for given'],
    [/aand\s+aforgiven/gi, 'a1 and a2 for given'],
    [/Referto/gi, 'Refer to'],
    [/node=1asdepicted/gi, 'node = 1 as depicted'],
    [/node=1\s*as/gi, 'node = 1 as'],
    [/=\s*weight/gi, '= weight'],
    [/learning rate\s+n\s*=/gi, 'learning rate η ='],
    [/(\(\s*y\s*[—–-]\s*t\s*\))\?/gi, '$1^2'],
    [/[Jl\/]\(\s*[-:]\s*\)\s*=/g, 'J = '],
    [/(\d)\s*[—–]\s*(\d)/g, '$1 - $2'],
    [/\bJ\(\)\s*=/g, 'J = '],
    [/gradient component\s*(?:-\s*for|t\s*for|tfor)\s*the/gi, 'gradient component ∂J/∂w1 for the'],
    [/is the loss\s*(?:aw,|dw,)?\s*\n?\s*function/gi, 'is the loss function'],
    [/\{x[,=]?\s*=?\s*1,\s*x2\s*=\s*0,\s*x\s*=\s*1\}/gi, '{x1 = 1, x2 = 0, x3 = 1}'],
    [/input\{/gi, 'input {'],
];

/**
 * Formats extracted assignment question text for clean readability in both UI
 * cards and AI prompts, optionally removing noisy inline diagram OCR debris
 * when an embedded diagram image is already attached.
 */
export const formatExtractedQuestionText = (rawText = '', { hasImages = false } = {}) => {
    let text = String(rawText || '').replace(/\r\n/g, '\n');
    for (const [pattern, replacement] of OCR_WORD_FIXES) {
        text = text.replace(pattern, replacement);
    }

    // Separate side-by-side W1 and W2 definitions onto distinct lines and group W1's 2 rows clearly.
    text = text.replace(/([^\n])\s+(W2\s*=\s*\[[^\]]+\])/gi, '$1\n$2');
    text = text.replace(
        /(W1\s*=\s*[^\n]+)\n(W2\s*=\s*\[[^\]]+\])\n(-?\d+(?:\.\d+)?(?:\s+-?\d+(?:\.\d+)?){2,})/i,
        '$1\n     $3\n$2'
    );

    // Fix missing space before opening parenthesis (`functions(ReLU`) and clean punctuation spacing.
    text = text.replace(/([a-z]{3,})\((?=[A-Z])/g, '$1 (');
    text = text.replace(/([,;:])(?=[A-Za-z0-9σ])/g, '$1 ');

    if (hasImages) {
        const lines = text.split('\n');
        // Match the actual final question sentence (`?` at end of line or before options),
        // not OCR misreads like `0.5(y - t)? where t is...`.
        let qIdx = -1;
        for (let i = lines.length - 1; i >= 0; i -= 1) {
            const t = lines[i].trim();
            if (/\?(?:\s*Choose the closest answer\.?)?$/i.test(t)) {
                qIdx = i;
                break;
            }
        }
        if (qIdx !== -1) {
            const kept = lines.slice(0, qIdx + 1);
            let inNoteBlock = false;
            for (let i = qIdx + 1; i < lines.length; i += 1) {
                const trimmed = lines[i].trim();
                if (!trimmed) continue;
                if (/^Note:/i.test(trimmed)) inNoteBlock = true;
                const isWeightMatrix = /\bW\s*[\^¹²12*]?\s*=|-\d+\.\d+/i.test(trimmed);
                const isDiagramDebris = !isWeightMatrix && (
                    /\|/.test(trimmed) || /^(?:XW|W|W=b|Wo=b|bias|\d+|x\d+)$/i.test(trimmed)
                );
                const isOptionOrSentence = /^[a-d]\.\s*/i.test(trimmed) || isWeightMatrix || trimmed.length > 26;
                if (inNoteBlock || (!isDiagramDebris && isOptionOrSentence)) {
                    kept.push(trimmed);
                }
            }
            text = kept.join('\n');
        }
    }

    // Join arbitrary mid-sentence wraps without merging before MCQ options or Note lines.
    text = text.replace(/([a-z,;])\n(?![a-d]\.\s|Note:)(?=[a-z])/g, '$1 ');

    // Normalize MCQ option labels `a.`, `b.`, `c.`, `d.` onto separate lines cleanly.
    text = text.replace(/(?:^|\n|\s)\s*([a-d])\.\s*/gim, (full, ltr, offset, src) => {
        // Guard against decimals or normal sentences like `e.g.` or `section a.`: only split on option markers `a.`..`d.` near options.
        if (offset > 0 && src[offset - 1] === '.') return full;
        const lowerLtr = ltr.toLowerCase();
        const after = src.slice(offset + full.length);
        if (lowerLtr === 'a' && !/\bb\./i.test(after)) return full;
        if ((lowerLtr === 'b' || lowerLtr === 'c' || lowerLtr === 'd') && !/[a-d]\./i.test(src.slice(0, offset))) {
            return full;
        }
        return `\n${lowerLtr}. `;
    });
    text = text.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n');
    return text.trim();
};

const extractTrailingMcqOptions = (text = '') => {
    const optionMatches = [...text.matchAll(/(?:^|\n)\s*([a-d])\.\s+([^\n]+)/gi)];
    if (optionMatches.length < 2) {
        return { cleanBody: text, mcqOptions: [] };
    }
    const firstOptIdx = optionMatches[0].index;
    const cleanBody = text.slice(0, firstOptIdx).trim();
    const mcqOptions = optionMatches.map((m) => `${m[1].toLowerCase()}. ${m[2].trim()}`);
    return { cleanBody: cleanBody || text, mcqOptions };
};

export const parseQuestionsFromText = (rawText, savedImages = []) => {
    if (!rawText || typeof rawText !== 'string') return [];

    const imageUrlByMarker = new Map();
    for (const img of savedImages || []) {
        if (img?.marker && img?.url) {
            imageUrlByMarker.set(img.marker, img.url);
        }
    }

    const normalized = rawText.replace(/\r\n/g, '\n');

    const matches = [...normalized.matchAll(/(?:^|\n)\s*(Q\s*\.?\s*\d+|Question\s+\d+)\s*[:.)-]?\s*/gi)];
    if (!matches.length) return [];

    const byNumber = new Map();
    for (let i = 0; i < matches.length; i += 1) {
        const match = matches[i];
        const label = match[1].replace(/\s+/g, '').toUpperCase().replace(/^QUESTION/, 'Q');
        const start = match.index + match[0].length;
        const end = i + 1 < matches.length ? matches[i + 1].index : normalized.length;
        const rawSlice = normalized.slice(start, end);

        const sliceImageUrls = [];
        for (const markerMatch of rawSlice.matchAll(/\[Image\s+\d+\]/g)) {
            const url = imageUrlByMarker.get(markerMatch[0]);
            if (url && !sliceImageUrls.includes(url)) {
                sliceImageUrls.push(url);
            }
        }

        const body = rawSlice
            .replace(/\[Embedded Image Text\]\s*/g, '\n')
            .replace(/\[Image(?:\s+\d+|\s+Content)\]\s*/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim();

        const prev = byNumber.get(label) || { text: '', imageUrls: [] };
        const mergedUrls = [...new Set([...prev.imageUrls, ...sliceImageUrls])];
        byNumber.set(label, {
            text: body.length > prev.text.length ? body : prev.text,
            imageUrls: mergedUrls
        });
    }

    const questions = [];
    for (const [questionNumber, entry] of byNumber.entries()) {
        if (!entry.text && entry.imageUrls.length === 0) continue;
        const formattedText = entry.text
            ? formatExtractedQuestionText(entry.text, { hasImages: entry.imageUrls.length > 0 })
            : 'See attached question image.';
        const { cleanBody, mcqOptions } = extractTrailingMcqOptions(formattedText);
        const text = cleanBody || formattedText;
        let type = 'theory';
        if (mcqOptions.length >= 2) {
            type = 'mcq';
        } else if (/(calculate|find|gradient|iteration|weight|learning rate|w1|w2|loss|dw|∂J)/i.test(text)) {
            type = 'math';
        } else if (/(implement|code|python|jupyter|notebook|program|script)/i.test(text)) {
            type = 'coding';
        }
        questions.push({
            questionNumber,
            text,
            type,
            ...(mcqOptions.length >= 2 ? { mcqOptions } : {}),
            imageUrls: entry.imageUrls
        });
    }
    return questions;
};

/**
 * Restores a Classroom Google Drive PDF onto local `/uploads/` when Render's
 * ephemeral disk has been wiped across a redeploy or restart.
 */
const restoreAssignmentDriveFile = async (assignment, lecture, userId) => {
    const driveFileId = extractGoogleDriveFileId(assignment?.fileUrl) || lecture?.googleDriveFileId;
    if (!driveFileId) return null;

    const ownerId = userId || (await resolveSubjectOwner(assignment.subjectId));
    if (!ownerId) return null;

    try {
        const [{ getAccessToken }, { createGoogleApis, downloadDriveFile }] = await Promise.all([
            import('../classroom/classroom.service.js'),
            import('../../services/google/classroom.client.js'),
        ]);
        const accessToken = await getAccessToken(ownerId);
        const apis = createGoogleApis(accessToken);
        const download = await downloadDriveFile(apis, driveFileId);
        if (!download?.buffer) return null;

        const stored = await lectureService.storeUploadedFile(
            download.buffer,
            'assignments',
            download.extension || '.pdf'
        );
        assignment.localFileUrl = stored.url;
        assignment.cloudinaryPublicId = stored.filename;
        await assignment.save();

        const targetLectureId = lecture?._id
            || (await Lecture.findOne({ subjectId: assignment.subjectId, googleDriveFileId: driveFileId }).select('_id'))?._id;
        if (targetLectureId) {
            await Lecture.findByIdAndUpdate(targetLectureId, {
                fileUrl: stored.url,
                cloudinaryPublicId: stored.filename,
            });
        }
        return stored.url;
    } catch (err) {
        logger.warn(
            { assignmentId: assignment?._id, driveFileId, errMessage: err.message },
            'Could not restore assignment file from Google Drive'
        );
        return null;
    }
};

/**
 * Extracts assignment text (with offline image OCR when needed), saves embedded
 * PDF images to local uploads under SEC-2 ownership, and parses question blocks
 * on demand without stalling real-time chat behind a slow LLM pass.
 */
export const ensureAssignmentExtracted = async (assignment, userId = null) => {
    if (!assignment?._id) return assignment;

    const hasMissingLocalImages = Array.isArray(assignment.extractedImages)
        && assignment.extractedImages.some((img) => img?.filename && !lectureService.storedFileExists(img.filename));

    const alreadyParsed = assignment.status === 'parsed'
        && Boolean(assignment.extractedText && assignment.extractedText.trim())
        && Boolean(assignment.extractionMetadata?.imagesChecked)
        && assignment.extractionMetadata?.parserVersion === '1.5'
        && !hasMissingLocalImages;
    if (alreadyParsed) {
        return assignment;
    }

    const key = assignment._id.toString();
    if (inFlightExtractions.has(key)) {
        return inFlightExtractions.get(key);
    }

    const task = (async () => {
        let { fileUrl, lecture } = await resolveAssignmentSource(assignment);
        if (!fileUrl || (isLocalUploadUrl(fileUrl) && !lectureService.storedFileExists(fileUrl))) {
            const restoredUrl = await restoreAssignmentDriveFile(assignment, lecture, userId);
            if (restoredUrl) {
                fileUrl = restoredUrl;
            }
        }
        if (!fileUrl) return assignment;

        let rawText = '';
        let extractedImagesPayload = [];
        try {
            const textRes = await aiClient.post('/api/v1/lecture/extract-text', {
                fileUrl,
                includeImages: true
            }, {
                retry: false,
                timeout: 180000
            });
            rawText = (textRes.data?.rawText || textRes.data?.cleanText || '').trim();
            extractedImagesPayload = Array.isArray(textRes.data?.extractedImages)
                ? textRes.data.extractedImages
                : [];
        } catch (textErr) {
            logger.error(
                {
                    assignmentId: key,
                    fileUrl,
                    aiStatus: textErr.response?.status,
                    aiDetail: textErr.response?.data?.detail,
                    errMessage: textErr.message,
                },
                'Assignment PDF text extraction failed'
            );
            return assignment;
        }

        if (!rawText && extractedImagesPayload.length === 0) {
            return assignment;
        }

        // Replace prior extracted image files if re-extracting cleanly.
        for (const oldImg of assignment.extractedImages || []) {
            if (oldImg?.filename) {
                lectureService.deleteStoredFile(oldImg.filename);
            }
        }

        const savedImages = [];
        for (const img of extractedImagesPayload) {
            if (!img?.dataBase64) continue;
            try {
                const stored = await lectureService.storeUploadedFile(
                    Buffer.from(img.dataBase64, 'base64'),
                    'assignments',
                    '.png'
                );
                savedImages.push({
                    filename: stored.filename,
                    url: stored.url,
                    page: img.page,
                    imageIndex: img.imageIndex,
                    marker: img.marker
                });
            } catch (imgErr) {
                logger.warn({ assignmentId: key, marker: img.marker, errMessage: imgErr.message }, 'Failed saving extracted image');
            }
        }

        const parsedQuestions = parseQuestionsFromText(rawText, savedImages);

        assignment.localFileUrl = fileUrl;
        if (rawText) {
            assignment.extractedText = rawText;
        }
        assignment.extractedImages = savedImages;
        if (parsedQuestions.length > 0) {
            const existingByNum = new Map(
                (assignment.questions || []).map((q) => [String(q.questionNumber || '').toUpperCase(), q])
            );
            const hasMeaningfulParsedText = parsedQuestions.some(
                (q) => q.text && q.text !== 'See attached question image.'
            );
            if (existingByNum.size === 0 || hasMeaningfulParsedText) {
                assignment.questions = parsedQuestions.map((pq) => {
                    const prev = existingByNum.get(String(pq.questionNumber || '').toUpperCase());
                    if (
                        prev?.text &&
                        prev.text !== 'See attached question image.' &&
                        pq.text === 'See attached question image.'
                    ) {
                        return {
                            ...pq,
                            text: prev.text,
                            type: prev.type || pq.type,
                            ...(prev.mcqOptions?.length ? { mcqOptions: prev.mcqOptions } : {}),
                        };
                    }
                    return pq;
                });
            }
        }
        assignment.extractionMetadata = {
            parserVersion: '1.5',
            extractionMethod: 'pymupdf-ocr-images',
            extractedAt: new Date(),
            imagesChecked: true
        };
        assignment.status = 'parsed';
        await assignment.save();

        if (lecture && rawText && (!lecture.cleanText || rawText.length > lecture.cleanText.length)) {
            await Lecture.findByIdAndUpdate(lecture._id, {
                rawText,
                cleanText: rawText
            });
        }

        return assignment;
    })();

    inFlightExtractions.set(key, task);
    try {
        return await task;
    } finally {
        inFlightExtractions.delete(key);
    }
};

const tokenizeForSearch = (text) => {
    if (!text || typeof text !== 'string') return [];
    return text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .split(/\s+/)
        .filter((token) => token.length >= 2 && !SEARCH_STOP_WORDS.has(token));
};

const splitIntoPassages = (text, chunkSize = 750, step = 600) => {
    if (!text || !text.trim()) return [];
    const normalized = text.replace(/\r\n/g, '\n').trim();
    if (normalized.length <= chunkSize) return [normalized];

    const passages = [];
    for (let start = 0; start < normalized.length; start += step) {
        const slice = normalized.slice(start, start + chunkSize).trim();
        if (slice) passages.push(slice);
        if (start + chunkSize >= normalized.length) break;
    }
    return passages;
};

/**
 * Searches teacher-provided course materials in the assignment's subject using
 * fast text extraction (without blocking Ollama summaries or vector upserts) and
 * IDF-weighted passage ranking against the assignment questions + student query.
 */
export const searchTeacherMaterialsForAssignment = async (
    assignment,
    userId,
    queryText,
    { maxContextChars = 2400, maxExtractsPerRequest = 6 } = {}
) => {
    const subjectId = assignment?.subjectId?._id || assignment?.subjectId;
    if (!subjectId || !userId) {
        return { contextText: '', matchedSources: [] };
    }

    const { lecture: assignmentLecture } = await resolveAssignmentSource(assignment);
    const assignmentLectureId = assignmentLecture?._id ? String(assignmentLecture._id) : null;
    const driveFileId = extractGoogleDriveFileId(assignment.fileUrl);

    const subjectLectures = await Lecture.find({ subjectId, uploadedBy: userId })
        .select('title fileUrl fileSize cleanText googleDriveFileId googleMaterialId')
        .lean();

    const teacherLectures = subjectLectures.filter((lec) => {
        if (assignmentLectureId && String(lec._id) === assignmentLectureId) return false;
        if (driveFileId && lec.googleDriveFileId === driveFileId) return false;
        return true;
    });

    // Ensure small/medium teacher slides & notes without extracted text are readable right away.
    let extractedCount = 0;
    for (const lec of teacherLectures) {
        if (lec.cleanText && lec.cleanText.trim()) continue;
        if (!lec.fileUrl || (lec.fileSize && lec.fileSize > 15 * 1024 * 1024)) continue;
        if (extractedCount >= maxExtractsPerRequest) break;

        try {
            extractedCount += 1;
            const res = await aiClient.post('/api/v1/lecture/extract-text', { fileUrl: lec.fileUrl }, {
                retry: false,
                timeout: 45000
            });
            const text = (res.data?.cleanText || res.data?.rawText || '').trim();
            if (text) {
                lec.cleanText = text;
                await Lecture.findByIdAndUpdate(lec._id, {
                    rawText: res.data?.rawText || text,
                    cleanText: text
                });
            }
        } catch (err) {
            logger.warn({ lectureId: lec._id, errMessage: err.message }, 'Quick teacher material extraction skipped');
        }
    }

    const queryTokens = [...new Set(tokenizeForSearch(queryText))];
    if (queryTokens.length === 0) {
        return { contextText: '', matchedSources: [] };
    }

    const allPassages = [];
    for (const lec of teacherLectures) {
        if (!lec.cleanText || !lec.cleanText.trim()) continue;
        const passages = splitIntoPassages(lec.cleanText);
        for (let idx = 0; idx < passages.length; idx += 1) {
            const text = passages[idx];
            const lower = text.toLowerCase();
            allPassages.push({
                lectureId: String(lec._id),
                title: lec.title || 'Course Material',
                fileUrl: lec.fileUrl,
                chunkIndex: idx,
                text,
                lower
            });
        }
    }

    if (allPassages.length === 0) {
        return { contextText: '', matchedSources: [] };
    }

    // Document frequency across passages so rare domain terms (e.g. softmax, dropout, backpropagation)
    // outweigh common generic words.
    const docFreq = new Map();
    for (const token of queryTokens) {
        let count = 0;
        for (const p of allPassages) {
            if (p.lower.includes(token)) count += 1;
        }
        if (count > 0) docFreq.set(token, count);
    }

    const totalDocs = allPassages.length;
    const minMatched = queryTokens.length >= 4 ? 2 : 1;
    const scored = [];
    for (const p of allPassages) {
        let score = 0;
        let matchedCount = 0;
        for (const token of queryTokens) {
            const df = docFreq.get(token);
            if (!df) continue;
            const firstIdx = p.lower.indexOf(token);
            if (firstIdx === -1) continue;

            matchedCount += 1;
            const idf = Math.log(1 + totalDocs / df);
            let tf = 0;
            let pos = firstIdx;
            while (pos !== -1 && tf < 5) {
                tf += 1;
                pos = p.lower.indexOf(token, pos + token.length);
            }
            score += idf * (1 + Math.log(tf));
        }

        if (score > 0 && matchedCount >= minMatched) {
            // Favor concise lecture slides/notes slightly over giant multi-hundred-page textbook appendices
            const isSlideDeck = /\.(pptx|ppt)$/i.test(p.title);
            const focusMultiplier = isSlideDeck ? 1.25 : 1.0;
            scored.push({ ...p, score: score * focusMultiplier, matchedCount });
        }
    }

    scored.sort((a, b) => b.score - a.score);

    const perLectureCount = new Map();
    const selected = [];
    let usedChars = 0;

    for (const item of scored) {
        const count = perLectureCount.get(item.lectureId) || 0;
        if (count >= 1) continue;

        const formatted = `[Teacher Material: ${item.title}]\n${item.text}`;
        if (usedChars + formatted.length > maxContextChars && selected.length > 0) {
            break;
        }

        selected.push({ ...item, formatted });
        perLectureCount.set(item.lectureId, count + 1);
        usedChars += formatted.length + 2;
        if (selected.length >= 3) break;
    }

    return {
        contextText: selected.map((s) => s.formatted).join('\n\n'),
        matchedSources: selected.map((s) => ({
            lectureId: s.lectureId,
            title: s.title,
            chunkIndex: s.chunkIndex
        }))
    };
};
