/**
 * Turns raw retrieved chunks into the citation chips shown under an answer.
 *
 * Two things happen here. Video chunks become seekable time ranges while
 * everything else becomes a plain document reference, because a PDF has no
 * timestamp and rendering it as 00:00 was both wrong and clickable. And
 * contiguous video ranges are merged: Phase 8B gives adjacent chunks overlapping
 * text and touching time ranges, so three chunks covering one passage would
 * otherwise show as three near-identical chips.
 *
 * Lives in its own file so it can be exercised without rendering the component.
 */
export const buildCitations = (sources = []) => {
    const videoRanges = [];
    const documentCitations = new Map();

    for (const source of sources) {
        const meta = source.metadata || {};

        if (meta.source_type === 'video' && meta.start_timestamp != null) {
            videoRanges.push({
                start: Number(meta.start_timestamp),
                end: Number(meta.end_timestamp ?? meta.start_timestamp)
            });
            continue;
        }

        const page = meta.page_number ?? meta.slide_number;
        const key = `${meta.lecture_id || 'source'}:${page ?? 'na'}`;
        if (!documentCitations.has(key)) {
            documentCitations.set(key, page != null ? `Page ${page}` : 'Source');
        }
    }

    videoRanges.sort((a, b) => a.start - b.start);

    const mergedRanges = [];
    for (const range of videoRanges) {
        const previous = mergedRanges[mergedRanges.length - 1];
        if (previous && range.start <= previous.end) {
            previous.end = Math.max(previous.end, range.end);
        } else {
            mergedRanges.push({ ...range });
        }
    }

    return [
        ...mergedRanges.map(range => ({ kind: 'video', ...range })),
        ...[...documentCitations.values()].map(label => ({ kind: 'document', label }))
    ];
};
