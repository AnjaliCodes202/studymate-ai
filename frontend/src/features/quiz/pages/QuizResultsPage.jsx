import { useNavigate, useLocation } from 'react-router-dom';

const QuizResultsPage = () => {
    const navigate = useNavigate();
    const location = useLocation();
    
    // Results payload passed via React Router state
    const resultsData = location.state?.results;

    if (!resultsData) {
        return (
            <div className="min-h-[70vh] flex items-center justify-center p-6">
                <div className="liquid-glass p-10 max-w-md w-full text-center space-y-6">
                    <div className="w-16 h-16 rounded-2xl bg-amber-500/10 text-amber-500 dark:text-amber-400 mx-auto flex items-center justify-center border border-amber-500/20">
                        <span className="material-symbols-outlined text-[32px]">help_outline</span>
                    </div>
                    <div className="space-y-2">
                        <h1 className="font-headline-lg text-2xl font-bold text-on-surface">No Results Found</h1>
                        <p className="text-sm text-on-surface-variant">We couldn't find the results for this quiz session.</p>
                    </div>
                    <button 
                        onClick={() => navigate('/dashboard')} 
                        className="liquid-pill liquid-pill-violet w-full py-3.5 text-sm font-bold text-white shadow-lg"
                    >
                        Return to Dashboard
                    </button>
                </div>
            </div>
        );
    }

    const { score = 0, total = 0, results = [] } = resultsData;
    const percentage = total > 0 ? Math.round((score / total) * 100) : 0;
    const isPassing = percentage >= 70;

    return (
        <div className="max-w-4xl mx-auto space-y-8 py-10 px-4 pb-24">
            {/* Ambient Background Glow */}
            <div className="relative text-center space-y-4 pt-4">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full liquid-glass text-xs font-semibold text-primary dark:text-violet-300 mb-2">
                    <span className="material-symbols-outlined text-[16px] text-amber-400">celebration</span>
                    Active Recall Session Complete
                </div>
                <h1 className="font-headline-lg text-3xl md:text-4xl font-extrabold text-on-surface tracking-tight">
                    Quiz Complete!
                </h1>
                <p className="text-sm text-on-surface-variant max-w-md mx-auto">
                    {isPassing 
                        ? 'Outstanding work! You have demonstrated strong mastery over this lecture material.' 
                        : 'Good effort! Review the explanations below to reinforce key concepts before retrying.'}
                </p>
            </div>
            
            {/* Scorecard Hero */}
            <div className="stagger-enter stagger-1 liquid-glass p-8 md:p-10 flex flex-col md:flex-row items-center justify-around gap-8 relative overflow-hidden">
                <div className="relative flex flex-col items-center justify-center">
                    {/* Glowing Score Ring with celebratory bounce */}
                    <div className={`bounce-in w-44 h-44 rounded-full border-8 ${
                        isPassing ? 'border-emerald-500/80 shadow-[0_0_35px_rgba(16,185,129,0.35)]' : 'border-violet-500/80 shadow-[0_0_35px_rgba(139,92,246,0.35)]'
                    } flex flex-col items-center justify-center bg-surface/50 dark:bg-black/30 backdrop-blur-md`}>
                        <span className="text-5xl font-black text-on-surface tracking-tighter">{percentage}%</span>
                        <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mt-1">Accuracy</span>
                    </div>
                </div>

                {/* Score Summary Metrics */}
                <div className="grid grid-cols-2 gap-4 w-full md:w-auto">
                    <div className="tactile-card liquid-glass p-4 text-center rounded-2xl min-w-[140px]">
                        <span className="text-xs text-on-surface-variant block font-medium">Correct</span>
                        <span className="text-2xl font-extrabold text-emerald-500 mt-0.5 block">{score}</span>
                        <span className="text-[11px] text-on-surface-variant opacity-75">out of {total} questions</span>
                    </div>

                    <div className="tactile-card liquid-glass p-4 text-center rounded-2xl min-w-[140px]">
                        <span className="text-xs text-on-surface-variant block font-medium">Incorrect</span>
                        <span className="text-2xl font-extrabold text-rose-500 mt-0.5 block">{total - score}</span>
                        <span className="text-[11px] text-on-surface-variant opacity-75">needs review</span>
                    </div>

                    <div className="tactile-card liquid-glass p-4 text-center rounded-2xl col-span-2">
                        <span className="text-xs text-on-surface-variant block font-medium">Performance Level</span>
                        <span className="text-base font-bold text-primary dark:text-cyan-400 mt-0.5 block">
                            {percentage >= 90 ? 'Mastery Level ✦✦✦' : percentage >= 70 ? 'Proficient ✦✦' : 'Foundational Practice ✦'}
                        </span>
                    </div>
                </div>
            </div>

            {/* Detailed Review Section */}
            <div className="space-y-6 mt-12">
                <div className="flex items-center justify-between px-2">
                    <h2 className="font-headline-md text-xl font-bold text-on-surface flex items-center gap-2">
                        <span className="material-symbols-outlined text-primary text-[22px]">fact_check</span>
                        Detailed Review
                    </h2>
                    <span className="text-xs font-semibold text-on-surface-variant">
                        {results.length} Questions Answered
                    </span>
                </div>

                <div className="space-y-4">
                    {results.map((result, idx) => (
                        <div 
                            key={result.questionId || idx} 
                            className={`stagger-enter stagger-${Math.min(idx + 1, 5)} tactile-card liquid-glass p-6 transition-all duration-200 border-l-4 ${
                                result.isCorrect 
                                    ? 'border-l-emerald-500/90 shadow-[0_0_15px_rgba(16,185,129,0.08)]' 
                                    : 'border-l-rose-500/90 shadow-[0_0_15px_rgba(244,63,94,0.08)]'
                            }`}
                        >
                            <div className="flex items-start gap-4">
                                <div className="mt-0.5 shrink-0">
                                    {result.isCorrect ? (
                                        <div className="w-8 h-8 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center border border-emerald-500/20">
                                            <span className="material-symbols-outlined text-[20px]">check</span>
                                        </div>
                                    ) : (
                                        <div className="w-8 h-8 rounded-full bg-rose-500/10 text-rose-500 flex items-center justify-center border border-rose-500/20">
                                            <span className="material-symbols-outlined text-[20px]">close</span>
                                        </div>
                                    )}
                                </div>

                                <div className="flex-1 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <p className="font-bold text-sm text-on-surface">Question {idx + 1}</p>
                                        <span className={`text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full ${
                                            result.isCorrect 
                                                ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' 
                                                : 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
                                        }`}>
                                            {result.isCorrect ? 'Correct' : 'Incorrect'}
                                        </span>
                                    </div>

                                    <div className="text-xs text-on-surface-variant space-y-1 font-medium">
                                        <p>Your Answer: <span className="font-bold text-on-surface">Option {String.fromCharCode(65 + result.userAnswer)}</span></p>
                                        {!result.isCorrect && (
                                            <p className="text-emerald-500 dark:text-emerald-400 font-bold">
                                                Correct Answer: Option {String.fromCharCode(65 + result.correctAnswer)}
                                            </p>
                                        )}
                                    </div>
                                    
                                    {result.explanation && (
                                        <div className="mt-3 p-4 rounded-xl bg-surface-container/60 dark:bg-black/30 border border-outline-variant/60 text-xs text-on-surface leading-relaxed">
                                            <div className="flex items-center gap-1.5 font-bold mb-1 text-primary dark:text-cyan-400">
                                                <span className="material-symbols-outlined text-[16px]">lightbulb</span>
                                                AI Explanation
                                            </div>
                                            <p className="text-on-surface-variant">{result.explanation}</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* Bottom Actions */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mt-12 pt-4">
                <button 
                    onClick={() => navigate('/dashboard')} 
                    className="liquid-pill liquid-pill-violet w-full sm:w-auto px-8 py-3.5 font-bold text-sm text-white shadow-lg flex items-center justify-center gap-2"
                >
                    <span className="material-symbols-outlined text-[18px]">dashboard</span>
                    Return to Dashboard
                </button>
            </div>
        </div>
    );
};

export default QuizResultsPage;
