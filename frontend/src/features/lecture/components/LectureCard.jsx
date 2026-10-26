import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

const LectureCard = ({ id, title, date, pages, type = 'lecture' }) => {
    const navigate = useNavigate();
    const cardRef = useRef(null);
    const [mousePos, setMousePos] = useState({ x: 0, y: 0, active: false });
    const basePath = type === 'video' ? `/videos/${id}` : `/lecture/${id}`;

    const handleMouseMove = (e) => {
        if (!cardRef.current) return;
        const rect = cardRef.current.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;
        
        // Gentle, refined tilt (max ±3.5deg) for high-end tactile feel
        const rotateX = ((y - centerY) / centerY) * -3.5;
        const rotateY = ((x - centerX) / centerX) * 3.5;
        
        cardRef.current.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateY(-2px)`;
        setMousePos({ x, y, active: true });
    };

    const handleMouseLeave = () => {
        if (cardRef.current) {
            cardRef.current.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) translateY(0px)';
        }
        setMousePos({ x: 0, y: 0, active: false });
    };

    return (
        <div 
            ref={cardRef}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            className="group relative rounded-2xl bg-white dark:bg-[#12101f] border border-outline-variant/60 dark:border-white/10 p-5 sm:p-6 shadow-sm hover:shadow-xl dark:hover:shadow-primary/5 transition-all duration-300 ease-out overflow-hidden"
        >
            {/* Ambient Refractive Glare that tracks pointer */}
            {mousePos.active && (
                <div 
                    className="pointer-events-none absolute inset-0 rounded-2xl transition-opacity duration-300 opacity-100"
                    style={{
                        background: `radial-gradient(450px circle at ${mousePos.x}px ${mousePos.y}px, rgba(124, 92, 252, 0.12), transparent 60%)`
                    }}
                />
            )}

            {/* Top Specular Rim */}
            <div className="absolute top-0 left-8 right-8 h-px bg-gradient-to-r from-transparent via-primary/30 dark:via-primary/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

            <div className="relative z-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-5">
                {/* Information */}
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2">
                        <span className="w-2 h-2 rounded-full bg-primary/70 animate-pulse" />
                        <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                            {type === 'video' ? 'Video Lecture' : 'Classroom Material'}
                        </span>
                    </div>

                    <h4 
                        className="font-headline-sm text-base sm:text-lg font-bold text-on-surface group-hover:text-primary transition-colors cursor-pointer truncate" 
                        title={title} 
                        onClick={() => navigate(basePath)}
                    >
                        {title}
                    </h4>

                    <div className="flex flex-wrap items-center gap-4 mt-2.5 text-xs text-on-surface-variant font-medium">
                        <span className="flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[16px] text-primary/70">calendar_today</span> 
                            {date}
                        </span>
                        {typeof pages === 'number' && type !== 'video' && (
                            <span className="flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[16px] text-cyan-500/80">description</span> 
                                {pages} {pages === 1 ? 'page' : 'pages'}
                            </span>
                        )}
                        {type === 'video' && (
                            <span className="flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[16px] text-amber-500">play_circle</span> 
                                Interactive Stream
                            </span>
                        )}
                    </div>
                </div>

                {/* Tactile Action Tools */}
                <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
                    <button 
                        type="button"
                        onClick={() => navigate(basePath)} 
                        title="View Structured Notes & Summary"
                        className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl border border-outline-variant/60 dark:border-white/10 hover:border-primary/40 bg-surface-container/40 dark:bg-white/[0.04] hover:bg-surface-container dark:hover:bg-white/[0.08] text-on-surface text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-xs"
                    >
                        <span className="material-symbols-outlined text-[18px] text-primary">
                            {type === 'video' ? 'play_arrow' : 'notes'}
                        </span>
                        <span className="sm:hidden">Notes</span>
                    </button>

                    <button 
                        type="button"
                        onClick={() => navigate(`/flashcards/${id}`)} 
                        title="Practice 3D Flashcards"
                        className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl border border-outline-variant/60 dark:border-white/10 hover:border-cyan-400/40 bg-surface-container/40 dark:bg-white/[0.04] hover:bg-surface-container dark:hover:bg-white/[0.08] text-on-surface text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-xs"
                    >
                        <span className="material-symbols-outlined text-[18px] text-cyan-400">style</span>
                        <span className="sm:hidden">Cards</span>
                    </button>

                    <button 
                        type="button"
                        onClick={() => navigate(`/quiz/lecture/${id}`)} 
                        title="Take AI Practice Quiz"
                        className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl border border-outline-variant/60 dark:border-white/10 hover:border-violet-400/40 bg-surface-container/40 dark:bg-white/[0.04] hover:bg-surface-container dark:hover:bg-white/[0.08] text-on-surface text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-xs"
                    >
                        <span className="material-symbols-outlined text-[18px] text-violet-400">quiz</span>
                        <span className="sm:hidden">Quiz</span>
                    </button>

                    <button 
                        type="button"
                        onClick={() => navigate(`${basePath}/chat`)} 
                        title="Ask AI Study Partner"
                        className="flex-1 sm:flex-initial px-4 py-2 bg-primary text-white rounded-xl hover:bg-primary/90 text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-md shadow-primary/20 hover:scale-[1.02] active:scale-[0.98]"
                    >
                        <span className="material-symbols-outlined text-[18px]">chat</span>
                        <span>Ask AI</span>
                    </button>
                </div>
            </div>
        </div>
    );
};

export default LectureCard;
