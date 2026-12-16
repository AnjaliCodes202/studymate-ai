import React, { useState } from 'react';

const Flashcard = ({ front, back, category }) => {
    const [isFlipped, setIsFlipped] = useState(false);

    // Reset flip state when the card content changes
    React.useEffect(() => {
        setIsFlipped(false);
    }, [front, back]);

    const handleKeyDown = (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            setIsFlipped((prev) => !prev);
        }
    };

    return (
        <div 
            role="button"
            tabIndex={0}
            aria-label={`Flashcard: ${isFlipped ? 'Answer revealed' : 'Question view'}. Press space to flip.`}
            onKeyDown={handleKeyDown}
            className="perspective-1000 w-full max-w-2xl min-h-[300px] sm:min-h-[340px] sm:aspect-[16/10] cursor-pointer select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-text-ink rounded-xl"
            onClick={() => setIsFlipped(!isFlipped)}
        >
            <div className={`flashcard-inner relative w-full h-full rounded-xl ${isFlipped ? 'flashcard-flip' : ''}`}>
                
                {/* Front Side */}
                <div className="flashcard-face absolute inset-0 anime-hud-card rounded-2xl p-8 sm:p-12 flex flex-col justify-between items-center text-center relative overflow-hidden">
                    <div className="flex items-center justify-between w-full">
                        <span className="text-[10px] uppercase font-bold tracking-wider px-2.5 py-1 rounded bg-rose-500/10 text-rose-500 dark:text-rose-400 border border-rose-500/20">
                            {category || 'Concept'}
                        </span>
                        <span className="text-xs text-on-surface-variant flex items-center gap-1.5 font-medium">
                            <span className="material-symbols-outlined text-[15px] text-rose-500">touch_app</span>
                            Press Space or Click to Flip
                        </span>
                    </div>

                    <p className="text-xl sm:text-2xl font-bold text-on-surface my-auto leading-relaxed max-w-xl">
                        {front}
                    </p>

                    <button 
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            setIsFlipped(true);
                        }}
                        className="px-6 py-2.5 text-xs font-semibold rounded-xl border border-border-subtle bg-surface hover:border-rose-500/40 hover:bg-rose-500/5 text-on-surface flex items-center gap-2 transition-all cursor-pointer"
                    >
                        <span>Reveal Solution</span>
                        <span className="material-symbols-outlined text-[16px] text-rose-500">visibility</span>
                    </button>
                </div>

                {/* Back Side */}
                <div className="flashcard-face flashcard-back absolute inset-0 anime-hud-card rounded-2xl p-8 sm:p-12 flex flex-col justify-between items-center text-center overflow-y-auto custom-scrollbar relative border-l-4 border-l-rose-500">
                    <div className="flex items-center justify-between w-full">
                        <span className="text-[10px] uppercase tracking-wider px-2.5 py-1 rounded bg-surface-subtle text-on-surface border border-border-subtle font-bold">
                            Solution Explanation
                        </span>
                        <span className="text-xs text-lime-500 dark:text-lime-400 flex items-center gap-1 font-semibold">
                            <span className="material-symbols-outlined text-[15px]">check_circle</span>
                            Active Recall
                        </span>
                    </div>

                    <p className="text-sm sm:text-base text-on-surface my-auto leading-relaxed max-w-xl whitespace-pre-line py-4 font-medium">
                        {back}
                    </p>

                    <div className="flex items-center gap-2.5 pt-2" onClick={(e) => e.stopPropagation()}>
                        <button 
                            type="button"
                            className="px-4 py-1.5 rounded-lg border border-border-subtle bg-surface-subtle hover:bg-rose-500/10 hover:border-rose-500/40 hover:text-rose-500 text-xs font-semibold transition-colors"
                        >
                            Hard (1d)
                        </button>
                        <button 
                            type="button"
                            className="px-4 py-1.5 rounded-lg border border-border-subtle bg-surface-subtle hover:bg-surface hover:border-border text-xs font-semibold transition-colors"
                        >
                            Good (3d)
                        </button>
                        <button 
                            type="button"
                            className="px-5 py-1.5 text-xs font-bold rounded-lg bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white shadow-sm shadow-rose-500/20 transition-all cursor-pointer"
                        >
                            Easy (7d)
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Flashcard;
