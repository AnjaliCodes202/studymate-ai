
import { useNavigate } from 'react-router-dom';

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
    const navigate = useNavigate();
    const ytThumb = getYouTubeThumbnail(video?.url);
    const thumb = video?.thumbnailUrl || ytThumb;

    const isProcessing = video?.status === 'processing' || video?.status === 'queued';
    const isCompleted = video?.status === 'completed';
    const isFailed = video?.status === 'failed';

    return (
        <div 
            onClick={onClick}
            className="group bg-white border border-outline-variant rounded-2xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col cursor-pointer"
        >
            <div className="relative w-full h-44 bg-slate-900 overflow-hidden flex items-center justify-center">
                {thumb ? (
                    <img 
                        src={thumb} 
                        alt={video?.title} 
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" 
                    />
                ) : (
                    <div className="w-full h-full bg-gradient-to-br from-primary/80 to-purple-800 flex items-center justify-center">
                        <span className="material-symbols-outlined text-white text-[48px] opacity-80">play_circle</span>
                    </div>
                )}
                <div className="absolute inset-0 bg-black/30 group-hover:bg-black/10 transition-colors flex items-center justify-center">
                    <div className="w-12 h-12 rounded-full bg-white/90 text-primary shadow-lg flex items-center justify-center group-hover:scale-110 transition-transform">
                        <span className="material-symbols-outlined text-[28px]">play_arrow</span>
                    </div>
                </div>
                {video?.type === 'youtube' && (
                    <span className="absolute top-3 left-3 bg-red-600 text-white text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded shadow">
                        YouTube
                    </span>
                )}
                <span className={`absolute top-3 right-3 text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full shadow ${
                    isCompleted ? 'bg-emerald-500 text-white' :
                    isProcessing ? 'bg-amber-500 text-white animate-pulse' :
                    isFailed ? 'bg-rose-500 text-white' : 'bg-slate-700 text-white'
                }`}>
                    {video?.status || 'Ready'}
                </span>
            </div>

            <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                    {subjectName && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold mb-2">
                            <span className="material-symbols-outlined text-[14px]">folder</span>
                            <span className="truncate max-w-[200px]">{subjectName}</span>
                        </div>
                    )}
                    <h4 className="font-headline-sm text-base font-bold text-on-surface line-clamp-2 group-hover:text-primary transition-colors" title={video?.title}>
                        {video?.title || 'Untitled Video'}
                    </h4>
                </div>

                <div className="mt-4 pt-3 border-t border-outline-variant/60 flex items-center justify-between text-xs text-on-surface-variant">
                    <div className="flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[16px]">schedule</span>
                        <span>{video?.duration || 'Lecture'}</span>
                    </div>
                    <div className="flex items-center gap-1 font-semibold text-primary group-hover:translate-x-1 transition-transform">
                        <span>Watch & Study</span>
                        <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default VideoCard;

