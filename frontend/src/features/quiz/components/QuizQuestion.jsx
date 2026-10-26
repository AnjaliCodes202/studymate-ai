import React, { useEffect } from 'react';

const QuizQuestion = ({ question, options = [], selected, onSelect }) => {
    // Keyboard navigation: press A, B, C, D or 1, 2, 3, 4 to select options
    useEffect(() => {
        const handleKeyDown = (e) => {
            // Don't trigger if user is typing in an input
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

            const key = e.key.toUpperCase();
            if (['A', '1'].includes(key) && options.length > 0) onSelect(0);
            else if (['B', '2'].includes(key) && options.length > 1) onSelect(1);
            else if (['C', '3'].includes(key) && options.length > 2) onSelect(2);
            else if (['D', '4'].includes(key) && options.length > 3) onSelect(3);
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [options, onSelect]);

    return (
        <div className="space-y-8 select-none">
            {/* Question Text */}
            <div className="relative">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-400/10 border border-cyan-400/20 text-cyan-300 text-[11px] font-mono font-bold uppercase tracking-wider mb-3 shadow-[0_0_12px_rgba(0,210,255,0.15)]">
                    <span className="material-symbols-outlined text-sm">psychology</span>
                    <span>Concept Evaluation</span>
                </div>
                <h3 className="font-headline-lg text-xl sm:text-2xl md:text-3xl font-black text-white leading-snug tracking-tight">
                    {question}
                </h3>
            </div>

            {/* Futuristic 3D Glass Options Grid */}
            <div className="grid gap-3.5 sm:gap-4">
                {options.map((opt, i) => {
                    const isSelected = selected === i;
                    const letter = String.fromCharCode(65 + i);

                    return (
                        <button
                            key={i}
                            type="button"
                            onClick={() => onSelect(i)}
                            className={`group relative text-left p-4 sm:p-5 rounded-2xl border transition-all duration-200 cursor-pointer overflow-hidden active:scale-[0.985] transform-gpu ${
                                isSelected
                                    ? 'bg-gradient-to-r from-primary/30 via-cyan-500/15 to-white/[0.04] border-cyan-400/90 shadow-[0_0_25px_rgba(0,210,255,0.22),inset_0_1px_1px_rgba(255,255,255,0.4)] ring-1 ring-cyan-400/50 -translate-y-0.5'
                                    : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 hover:border-cyan-400/40 hover:shadow-lg hover:shadow-cyan-500/10 hover:-translate-y-0.5'
                            }`}
                        >
                            {/* Top Specular Rim */}
                            <div className={`absolute -top-px left-8 right-8 h-px bg-gradient-to-r from-transparent via-cyan-400/60 to-transparent transition-opacity duration-300 ${
                                isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'
                            }`} />

                            <div className="flex items-center gap-4 relative z-10">
                                {/* Option Letter Orb */}
                                <div
                                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border text-xs sm:text-sm font-black font-mono flex items-center justify-center shrink-0 transition-all duration-200 shadow-sm ${
                                        isSelected
                                            ? 'bg-gradient-to-tr from-cyan-400 to-violet-400 text-slate-950 border-cyan-200 shadow-[0_0_16px_rgba(0,210,255,0.6)] scale-105'
                                            : 'bg-white/5 border-white/15 text-white/80 group-hover:text-cyan-300 group-hover:border-cyan-400/50 group-hover:bg-cyan-500/10'
                                    }`}
                                >
                                    {letter}
                                </div>

                                {/* Option Text (High-contrast, crystal-clear white) */}
                                <span className={`text-xs sm:text-sm md:text-base font-semibold flex-1 leading-relaxed transition-colors ${
                                    isSelected ? 'text-white font-bold' : 'text-slate-100 group-hover:text-white'
                                }`}>
                                    {opt}
                                </span>

                                {/* Keyboard Shortcut Badge (Desktop) */}
                                <kbd className="hidden md:inline-block px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-[10px] font-mono text-[#a4a0ba] group-hover:text-cyan-300 group-hover:border-cyan-400/30 transition-colors">
                                    {letter}
                                </kbd>

                                {/* Selected Checkmark with Glow */}
                                {isSelected && (
                                    <span className="bounce-in material-symbols-outlined text-cyan-300 text-2xl shrink-0 drop-shadow-[0_0_10px_rgba(0,210,255,0.8)]">
                                        check_circle
                                    </span>
                                )}
                            </div>
                        </button>
                    );
                })}
            </div>
        </div>
    );
};

export default QuizQuestion;
