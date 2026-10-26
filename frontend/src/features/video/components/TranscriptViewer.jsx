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
                <div className="w-12 h-12 rounded-xl bg-surface-container flex items-center justify-center text-on-surface-variant">
                    <span className="material-symbols-outlined text-[24px]">subtitles_off</span>
                </div>
                <div>
                    <p className="text-sm font-semibold text-on-surface">No Transcript Available</p>
                    <p className="text-xs text-on-surface-variant max-w-xs mt-1">
                        Subtitles could not be extracted for this video. You can still ask questions about this lecture in the chat.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div ref={containerRef} className="flex-1 overflow-y-auto p-4 space-y-2 custom-scrollbar">
            {transcript.map((segment, idx) => {
                const isActive = currentTime >= segment.start && currentTime <= segment.end;
                return (
                    <div 
                        key={idx}
                        ref={isActive ? activeRef : null}
                        onClick={() => onSeek(segment.start)}
                        className={`p-3 rounded-xl cursor-pointer transition-all ${
                            isActive 
                                ? 'bg-primary/15 border-l-4 border-primary text-primary dark:text-cyan-300 font-semibold shadow-2xs' 
                                : 'hover:bg-surface-container/60 dark:hover:bg-white/[0.04] text-on-surface'
                        }`}
                    >
                        <span className="text-xs text-on-surface-variant font-mono mr-3 block mb-1">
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
