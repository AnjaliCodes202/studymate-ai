// Validation for the transcript module.
//
// A transcript edit replaces every stored segment for the video, so a malformed
// payload has to be refused before anything is deleted. Each check returns a
// message describing the first problem found, or null when the payload is usable.

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);

export const validateTranscriptPayload = (transcript) => {
    if (!Array.isArray(transcript)) {
        return 'transcript must be an array of segments';
    }

    for (let index = 0; index < transcript.length; index++) {
        const segment = transcript[index];
        const at = `segment ${index}`;

        if (!segment || typeof segment !== 'object' || Array.isArray(segment)) {
            return `${at} must be an object`;
        }
        if (typeof segment.text !== 'string' || segment.text.trim() === '') {
            return `${at} requires non-empty text`;
        }
        if (!isFiniteNumber(segment.start) || !isFiniteNumber(segment.end)) {
            return `${at} requires numeric start and end times`;
        }
        if (segment.start < 0 || segment.end < 0) {
            return `${at} cannot have negative times`;
        }
        if (segment.start > segment.end) {
            return `${at} starts after it ends`;
        }
    }

    return null;
};
