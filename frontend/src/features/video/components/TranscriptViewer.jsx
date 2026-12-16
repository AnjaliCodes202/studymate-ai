import { useEffect, useRef } from 'react';

const TranscriptViewer = ({ transcript = [], currentTime, onSeek }) => {
    const containerRef = useRef(null);
    const activeRef = useRef(null);

    useEffect(() => {
        if (activeRef.current && containerRef.current) {
            activeRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, [currentTime]);

    if (!transcript || transcript.length === 0) {
        return (
            <div className="flex-1 p-8 flex flex-col items-center justify-center text-center text-on-surface-variant space-y-3">
                <div className="w-10 h-10 rounded border border-border-subtle bg-surface-subtle flex items-center justify-center text-on-surface-variant">
                    <span className="material-symbols-outlined text-[20px]">subtitles_off</span>
                </div>
                <div>
                    <p className="text-sm font-serif font-semibold text-on-surface">No Transcript Available</p>
                    <p className="text-xs font-mono text-on-surface-variant max-w-xs mt-1">
                        Subtitles could not be extracted for this video. You can still ask questions about this lecture in the study assistant chat.
                    </p>
                </div>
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
