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
            className="perspective-1000 w-full max-w-2xl min-h-[300px] sm:min-h-[340px] sm:aspect-[16/10] cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 rounded-3xl"
            onClick={() => setIsFlipped(!isFlipped)}
        >
            <div className={`flashcard-inner relative w-full h-full rounded-3xl ${isFlipped ? 'flashcard-flip shadow-2xl shadow-amber-500/10' : 'shadow-2xl shadow-primary/10'}`}>
                
                {/* Front Side */}
                <div className="flashcard-face absolute inset-0 liquid-glass rounded-3xl p-6 sm:p-12 flex flex-col justify-between items-center text-center border border-white/[0.15] dark:border-white/[0.1] shadow-2xl relative overflow-hidden">
                    {/* Top Specular Rim */}
                    <div className="absolute -top-px left-1/4 right-1/4 h-px bg-gradient-to-r from-transparent via-cyan-400 to-transparent opacity-80" />
                    
                    <div className="flex items-center justify-between w-full">
                        <span className="text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
                            {category || 'Flashcard'}
                        </span>
                        <span className="text-xs text-on-surface-variant flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm">sync</span>
                            Click card to flip
                        </span>
                    </div>

                    <p className="font-headline-md text-xl sm:text-2xl font-bold text-on-surface my-auto leading-relaxed max-w-xl">
                        {front}
                    </p>

                    <button 
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            setIsFlipped(true);
                        }}
                        className="liquid-pill liquid-pill-violet px-8 py-3 text-xs font-bold text-white uppercase tracking-wider shadow-lg flex items-center gap-2"
                    >
                        <span>Reveal Answer</span>
                        <span className="material-symbols-outlined text-sm">visibility</span>
                    </button>
                </div>

                {/* Back Side */}
                <div className="flashcard-face flashcard-back absolute inset-0 liquid-glass rounded-3xl p-8 sm:p-12 flex flex-col justify-between items-center text-center border border-amber-400/30 dark:border-amber-400/20 shadow-2xl overflow-y-auto custom-scrollbar relative">
                    {/* Top Specular Rim */}
                    <div className="absolute -top-px left-1/4 right-1/4 h-px bg-gradient-to-r from-transparent via-amber-400 to-transparent opacity-80" />

                    <div className="flex items-center justify-between w-full">
                        <span className="text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-amber-400/15 text-amber-500 border border-amber-400/30">
                            Answer Explanation
                        </span>
                        <span className="text-xs text-emerald-400 font-semibold flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm">verified</span>
                            Active Recall
                        </span>
                    </div>

                    <p className="font-body-lg text-base sm:text-lg text-on-surface my-auto leading-relaxed max-w-xl whitespace-pre-line py-2">
                        {back}
                    </p>

                    <div className="flex items-center gap-3 pt-2" onClick={(e) => e.stopPropagation()}>
                        <button 
                            type="button"
                            className="px-5 py-2 rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 text-xs font-bold transition-all shadow-xs"
                        >
                            Hard
                        </button>
                        <button 
                            type="button"
                            className="px-5 py-2 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 text-xs font-bold transition-all shadow-xs"
                        >
                            Good
                        </button>
                        <button 
                            type="button"
                            className="liquid-pill liquid-pill-cyan px-6 py-2 text-xs font-bold text-slate-950 transition-all shadow-md"
                        >
                            Easy
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Flashcard;
