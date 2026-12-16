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
            className="anime-hud-card p-5 sm:p-6 transition-all duration-200"
        >
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-5">
                {/* Information */}
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1.5">
                        <span className="text-[10px] uppercase font-bold tracking-wider text-rose-500 dark:text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20">
                            {type === 'video' ? 'Interactive Video' : 'Lecture Document'}
                        </span>
                    </div>

                    <h4 
                        className="text-base sm:text-lg font-bold text-on-surface hover:text-rose-500 transition-colors cursor-pointer truncate" 
                        title={title} 
                        onClick={() => navigate(basePath)}
                    >
                        {title}
                    </h4>

                    <div className="flex flex-wrap items-center gap-3.5 mt-2 text-xs text-on-surface-variant font-medium">
                        <span className="flex items-center gap-1.5 text-[11px]">
                            <span className="material-symbols-outlined text-[15px] text-on-surface-variant">calendar_today</span> 
                            {date}
                        </span>
                        {typeof pages === 'number' && type !== 'video' && (
                            <span className="flex items-center gap-1.5 text-[11px]">
                                <span className="material-symbols-outlined text-[15px] text-on-surface-variant">description</span> 
                                {pages} {pages === 1 ? 'page' : 'pages'}
                            </span>
                        )}
                        {type === 'video' && (
                            <span className="flex items-center gap-1.5 text-[11px] text-lime-500 dark:text-lime-400 font-semibold">
                                <span className="material-symbols-outlined text-[15px]">play_circle</span> 
                                Timestamped Stream
                            </span>
                        )}
                    </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
                    <button 
                        type="button"
                        onClick={() => navigate(basePath)} 
                        title="View Structured Notes & Summary"
                        className="flex-1 sm:flex-initial px-3 py-1.5 rounded-lg border border-border-subtle bg-surface hover:border-rose-500/40 hover:bg-rose-500/5 text-on-surface text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[16px]">
                            {type === 'video' ? 'play_arrow' : 'notes'}
                        </span>
                        <span>Notes</span>
                    </button>

                    <button 
                        type="button"
                        onClick={() => navigate(`/flashcards/${id}`)} 
                        title="Practice Flashcards"
                        className="flex-1 sm:flex-initial px-3 py-1.5 rounded-lg border border-border-subtle bg-surface hover:border-rose-500/40 hover:bg-rose-500/5 text-on-surface text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[16px]">style</span>
                        <span>Cards</span>
                    </button>

                    <button 
                        type="button"
                        onClick={() => navigate(`/quiz/lecture/${id}`)} 
                        title="Take Practice Quiz"
                        className="flex-1 sm:flex-initial px-3 py-1.5 rounded-lg border border-border-subtle bg-surface hover:border-rose-500/40 hover:bg-rose-500/5 text-on-surface text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[16px]">quiz</span>
                        <span>Quiz</span>
                    </button>

                    <button 
                        type="button"
                        onClick={() => navigate(`${basePath}/chat`)} 
                        title="Ask AI Study Partner"
                        className="flex-1 sm:flex-initial px-3.5 py-1.5 bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-sm shadow-rose-500/20 active:scale-[0.99] cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[16px]">chat</span>
                        <span>Ask AI</span>
                    </button>
                </div>
            </div>
        </div>
    );
};

export default LectureCard;
