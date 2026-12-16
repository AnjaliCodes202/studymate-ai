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
        <div className="space-y-6 select-none">
            {/* Question Text */}
            <div className="space-y-2">
                <span className="inline-block px-2.5 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider bg-surface-subtle text-on-surface-variant border border-border-subtle">
                    Question Evaluation
                </span>
                <h3 className="font-serif text-xl sm:text-2xl md:text-3xl font-semibold text-on-surface leading-snug tracking-tight">
                    {question}
                </h3>
            </div>

            {/* Editorial Options List */}
            <div className="grid gap-3">
                {options.map((opt, i) => {
                    const isSelected = selected === i;
                    const letter = String.fromCharCode(65 + i);

                    return (
                        <button
                            key={i}
                            type="button"
                            onClick={() => onSelect(i)}
                            className={`group relative text-left p-4 sm:p-5 rounded-lg border transition-all duration-150 cursor-pointer ${
                                isSelected
                                    ? 'bg-surface-subtle border-text-ink ring-1 ring-text-ink'
                                    : 'bg-surface-card border-border-subtle hover:border-text-ink/60 hover:bg-surface-subtle'
                            }`}
                        >
                            <div className="flex items-center gap-4">
                                {/* Option Letter Badge */}
                                <div
                                    className={`w-8 h-8 rounded border text-xs font-mono font-bold flex items-center justify-center shrink-0 transition-colors ${
                                        isSelected
                                            ? 'bg-text-ink text-surface-card border-text-ink'
                                            : 'bg-surface-subtle border-border-subtle text-on-surface group-hover:border-text-ink'
                                    }`}
                                >
                                    {letter}
                                </div>

                                {/* Option Text */}
                                <span className={`text-xs sm:text-sm font-sans flex-1 leading-relaxed ${
                                    isSelected ? 'text-on-surface font-semibold' : 'text-on-surface'
                                }`}>
                                    {opt}
                                </span>

                                {/* Keyboard Shortcut Key (Desktop) */}
                                <kbd className="hidden md:inline-block px-1.5 py-0.5 rounded bg-surface-subtle border border-border-subtle text-[10px] font-mono text-on-surface-variant">
                                    {letter}
                                </kbd>

                                {/* Selected Checkmark */}
                                {isSelected && (
                                    <span className="material-symbols-outlined text-on-surface text-xl shrink-0">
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
