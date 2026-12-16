const getYouTubeThumbnail = (rawUrl) => {
    try {
        if (!rawUrl) return null;
        let id = null;
        if (rawUrl.includes('youtu.be/')) {
            id = rawUrl.split('youtu.be/')[1]?.split('?')[0];
        } else if (rawUrl.includes('youtube.com')) {
            const parsed = new URL(rawUrl);
            id = parsed.searchParams.get('v');
        }
        return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
    } catch {
        return null;
    }
};

const VideoCard = ({ video, subjectName, onClick }) => {
    const ytThumb = getYouTubeThumbnail(video?.url);
    const thumb = video?.thumbnailUrl || ytThumb;

    const isProcessing = video?.status === 'processing' || video?.status === 'queued';
    const isCompleted = video?.status === 'completed';
    const isFailed = video?.status === 'failed';

    return (
        <div 
            onClick={onClick}
            className="bw-card p-0 overflow-hidden flex flex-col cursor-pointer group transition-all duration-200 hover:-translate-y-0.5"
        >
            <div className="relative w-full h-44 bg-surface-subtle overflow-hidden flex items-center justify-center border-b border-border-subtle">
                {thumb ? (
                    <img 
                        src={thumb} 
                        alt={video?.title} 
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" 
                    />
                ) : (
                    <div className="w-full h-full bg-surface-subtle flex items-center justify-center">
                        <span className="material-symbols-outlined text-violet-400/40 text-[44px]">play_circle</span>
                    </div>
                )}
                <div className="absolute inset-0 bg-black/20 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                    <div className="w-11 h-11 rounded-full border border-white/20 bg-black/60 backdrop-blur-md text-white flex items-center justify-center shadow-md group-hover:scale-110 group-hover:bg-[#8942E5] transition-all">
                        <span className="material-symbols-outlined text-[24px]">play_arrow</span>
                    </div>
                </div>
                {video?.type === 'youtube' && (
                    <span className="absolute top-2.5 left-2.5 bg-red-600/90 text-white text-[9px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded">
                        YouTube
                    </span>
                )}
                <span className={`absolute top-2.5 right-2.5 text-[9px] font-mono uppercase font-semibold tracking-wider px-2.5 py-0.5 rounded-full border ${
                    isCompleted ? 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-300 border-emerald-500/25' :
                    isProcessing ? 'bg-amber-500/15 text-amber-500 dark:text-amber-300 border-amber-500/25 animate-pulse' :
                    isFailed ? 'bg-rose-500/15 text-rose-500 dark:text-rose-300 border-rose-500/25' : 
                    'bg-surface-card/90 text-on-surface-variant border-border-subtle'
                }`}>
                    {video?.status || 'Ready'}
                </span>
            </div>

            <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between">
                <div>
                    {subjectName && (
                        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-surface-subtle text-on-surface-variant text-[10px] font-medium mb-2">
                            <span className="material-symbols-outlined text-[13px] text-violet-400">folder</span>
                            <span className="truncate max-w-[200px]">{subjectName}</span>
                        </div>
                    )}
                    <h4 className="text-sm sm:text-base font-semibold text-on-surface line-clamp-2 group-hover:text-violet-500 dark:group-hover:text-violet-300 transition-colors" title={video?.title}>
                        {video?.title || 'Untitled Video'}
                    </h4>
                </div>

                <div className="mt-4 pt-3 border-t border-border-subtle flex items-center justify-between text-xs text-on-surface-variant">
                    <div className="flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[15px]">schedule</span>
                        <span>{video?.duration || 'Lecture'}</span>
                    </div>
                    <div className="flex items-center gap-1 font-semibold text-violet-500 dark:text-violet-400 group-hover:translate-x-0.5 transition-transform">
                        <span>Study Video</span>
                        <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default VideoCard;
