import { useEffect, useRef, useState } from 'react';

const parseTimestampToSeconds = (ts) => {
    const parts = ts.split(':').map(Number);
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
};

/**
 * Parses either YouTube "Show transcript" copy-paste (`0:00\ntext` or `0:00 text`)
 * or plain text lines into valid `{ start, end, text }` transcript segments.
 */
const parseTranscriptInput = (rawText = '') => {
    const lines = String(rawText || '')
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

    if (lines.length === 0) return [];

    const standaloneTs = /^(\d{1,2}:\d{2}(?::\d{2})?)$/;
    const leadingTs = /^(\d{1,2}:\d{2}(?::\d{2})?)\s+(.+)$/;

    const rawSegments = [];
    let pendingStart = null;

    for (const line of lines) {
        const loneMatch = line.match(standaloneTs);
        if (loneMatch) {
            pendingStart = parseTimestampToSeconds(loneMatch[1]);
            continue;
        }
        const inlineMatch = line.match(leadingTs);
        if (inlineMatch) {
            const start = parseTimestampToSeconds(inlineMatch[1]);
            if (start !== null) {
                rawSegments.push({ start, text: inlineMatch[2].trim() });
                pendingStart = null;
                continue;
            }
        }
        if (pendingStart !== null) {
            if (rawSegments.length > 0 && rawSegments[rawSegments.length - 1].start === pendingStart) {
                rawSegments[rawSegments.length - 1].text += ` ${line}`;
            } else {
                rawSegments.push({ start: pendingStart, text: line });
            }
            pendingStart = null;
        } else if (rawSegments.length > 0) {
            rawSegments[rawSegments.length - 1].text += ` ${line}`;
        } else {
            rawSegments.push({ start: 0, text: line });
        }
    }

    if (rawSegments.length <= 1 && lines.length > 1 && !lines.some((l) => standaloneTs.test(l) || leadingTs.test(l))) {
        return lines.map((text, idx) => ({
            start: idx * 15,
            end: (idx + 1) * 15,
            text,
        }));
    }

    return rawSegments
        .filter((s) => s.text.trim())
        .map((seg, idx, arr) => {
            const nextStart = arr[idx + 1]?.start;
            const end = Number.isFinite(nextStart) && nextStart > seg.start ? nextStart : seg.start + 5;
            return { start: seg.start, end, text: seg.text.trim() };
        });
};

const TranscriptViewer = ({ transcript = [], currentTime, onSeek, onSaveTranscript }) => {
    const containerRef = useRef(null);
    const activeRef = useRef(null);
    const [showPasteBox, setShowPasteBox] = useState(false);
    const [rawInput, setRawInput] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState('');

    useEffect(() => {
        if (activeRef.current && containerRef.current) {
            activeRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, [currentTime]);

    const handleSave = async (e) => {
        e.preventDefault();
        if (!onSaveTranscript || isSaving) return;
        const segments = parseTranscriptInput(rawInput);
        if (segments.length === 0) {
            setSaveError('Please paste transcript text before saving.');
            return;
        }
        setSaveError('');
        setIsSaving(true);
        try {
            await onSaveTranscript(segments);
            setRawInput('');
            setShowPasteBox(false);
        } catch (err) {
            setSaveError(err.response?.data?.message || err.message || 'Could not save transcript.');
        } finally {
            setIsSaving(false);
        }
    };

    if (!transcript || transcript.length === 0) {
        return (
            <div className="flex-1 p-6 flex flex-col items-center justify-center text-center text-on-surface-variant space-y-3 overflow-y-auto custom-scrollbar">
                <div className="w-10 h-10 rounded border border-border-subtle bg-surface-subtle flex items-center justify-center text-on-surface-variant">
                    <span className="material-symbols-outlined text-[20px]">subtitles_off</span>
                </div>
                <div>
                    <p className="text-sm font-serif font-semibold text-on-surface">No Transcript Available</p>
                    <p className="text-xs font-mono text-on-surface-variant max-w-md mt-1 leading-relaxed">
                        YouTube blocked automatic caption extraction from the cloud server (or no captions exist). Open the video on YouTube → click <strong className="text-on-surface">...more → Show transcript</strong> → copy &amp; paste it below to unlock Q&amp;A and summaries.
                    </p>
                </div>

                {onSaveTranscript && !showPasteBox && (
                    <button
                        type="button"
                        onClick={() => setShowPasteBox(true)}
                        className="px-4 py-2 text-xs font-semibold rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 dark:text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
                    >
                        Paste YouTube Transcript
                    </button>
                )}

                {onSaveTranscript && showPasteBox && (
                    <form onSubmit={handleSave} className="w-full max-w-lg space-y-2.5 text-left pt-1">
                        <textarea
                            rows={5}
                            value={rawInput}
                            onChange={(e) => setRawInput(e.target.value)}
                            placeholder={'0:00\nPaste copied YouTube transcript or lecture notes here...'}
                            className="w-full rounded-xl border border-border-subtle bg-surface-subtle p-3 text-xs text-on-surface focus:outline-none focus:border-rose-500/50 resize-y"
                        />
                        {saveError && (
                            <p className="text-xs text-rose-500 font-medium">{saveError}</p>
                        )}
                        <div className="flex items-center justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setShowPasteBox(false);
                                    setSaveError('');
                                }}
                                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-border-subtle text-on-surface-variant hover:text-on-surface cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={isSaving}
                                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-rose-500 hover:bg-rose-600 text-white disabled:opacity-50 cursor-pointer"
                            >
                                {isSaving ? 'Saving & Indexing…' : 'Save Transcript'}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        );
    }

    return (
        <div ref={containerRef} className="flex-1 overflow-y-auto p-4 space-y-1.5 custom-scrollbar">
            {transcript.map((segment, idx) => {
                const isActive = currentTime >= segment.start && currentTime <= segment.end;
                return (
                    <div 
                        key={idx}
                        ref={isActive ? activeRef : null}
                        onClick={() => onSeek(segment.start)}
                        className={`p-3 rounded border transition-colors cursor-pointer ${
                            isActive 
                                ? 'bg-surface-subtle border-l-2 border-l-text-ink border-t-border-subtle border-r-border-subtle border-b-border-subtle text-on-surface font-medium' 
                                : 'bg-transparent border-transparent hover:bg-surface-subtle/60 text-on-surface'
                        }`}
                    >
                        <span className="text-[11px] text-on-surface-variant font-mono mr-3 block mb-0.5">
                            {new Date(segment.start * 1000).toISOString().substring(14, 19)}
                        </span>
                        <span className="text-xs sm:text-sm leading-relaxed">{segment.text}</span>
                    </div>
                );
            })}
        </div>
    );
};

export default TranscriptViewer;
