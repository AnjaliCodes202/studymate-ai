import { useNavigate, useLocation } from 'react-router-dom';

const QuizResultsPage = () => {
    const navigate = useNavigate();
    const location = useLocation();
    
    // Results payload passed via React Router state
    const resultsData = location.state?.results;

    if (!resultsData) {
        return (
            <div className="min-h-[70vh] flex items-center justify-center p-6">
                <div className="anime-hud-card p-10 max-w-md w-full text-center space-y-5">
                    <div className="w-14 h-14 rounded-2xl border border-rose-500/30 bg-surface-subtle text-rose-500 mx-auto flex items-center justify-center shadow-xs">
                        <span className="material-symbols-outlined text-[28px]">help_outline</span>
                    </div>
                    <div className="space-y-1">
                        <h1 className="text-2xl font-bold text-on-surface">No Results Found</h1>
                        <p className="text-xs text-on-surface-variant font-medium">We couldn't find the results for this quiz session.</p>
                    </div>
                    <button 
                        onClick={() => navigate('/dashboard')} 
                        className="w-full py-3 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white text-xs font-bold shadow-md shadow-rose-500/20 active:scale-[0.99] transition-all cursor-pointer"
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
        <div className="max-w-4xl mx-auto space-y-8 py-8 px-4 pb-24">
            {/* Session Header */}
            <div className="text-center space-y-3">
                <span className="inline-block px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-500/10 text-rose-500 dark:text-rose-400 border border-rose-500/25">
                    Session Complete
                </span>
                <h1 className="text-3xl md:text-4xl font-extrabold text-on-surface tracking-tight">
                    Assessment Evaluation
                </h1>
                <p className="text-xs sm:text-sm text-on-surface-variant max-w-md mx-auto leading-relaxed font-normal">
                    {isPassing 
                        ? 'Demonstrated strong retention over the synthesized lecture framework.' 
                        : 'Review the explanations below to reinforce key concepts before retrying.'}
                </p>
            </div>
            
            {/* Scorecard Hero */}
            <div className="anime-hud-card p-8 md:p-10 flex flex-col md:flex-row items-center justify-around gap-8">
                <div className="relative flex flex-col items-center justify-center">
                    <div className="w-36 h-36 rounded-full border-4 border-blue-500/40 flex flex-col items-center justify-center bg-surface-subtle shadow-inner">
                        <span className="text-4xl font-extrabold text-on-surface">{percentage}%</span>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant mt-1">Accuracy</span>
                    </div>
                </div>

                {/* Score Summary Metrics */}
                <div className="grid grid-cols-2 gap-4 w-full md:w-auto">
                    <div className="p-4 rounded-xl border border-border-subtle bg-surface-subtle text-center min-w-[130px]">
                        <span className="text-[11px] font-bold text-on-surface-variant block uppercase">Correct</span>
                        <span className="text-2xl font-extrabold text-lime-600 dark:text-lime-400 mt-0.5 block">{score}</span>
                        <span className="text-[10px] text-on-surface-variant font-medium">out of {total}</span>
                    </div>

                    <div className="p-4 rounded-xl border border-border-subtle bg-surface-subtle text-center min-w-[130px]">
                        <span className="text-[11px] font-bold text-on-surface-variant block uppercase">Incorrect</span>
                        <span className="text-2xl font-extrabold text-red-500 mt-0.5 block">{total - score}</span>
                        <span className="text-[10px] text-on-surface-variant font-medium">needs review</span>
                    </div>

                    <div className="p-3.5 rounded-xl border border-border-subtle bg-surface-subtle text-center col-span-2">
                        <span className="text-[11px] font-bold text-on-surface-variant block uppercase">Proficiency</span>
                        <span className="text-xs font-bold text-on-surface mt-0.5 block">
                            {percentage >= 90 ? 'Mastery Level' : percentage >= 70 ? 'Proficient' : 'Foundational Practice'}
                        </span>
                    </div>
                </div>
            </div>

            {/* Detailed Review Section */}
            <div className="space-y-4 mt-8">
                <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
                    <h2 className="text-base font-bold text-on-surface flex items-center gap-2">
                        <span className="material-symbols-outlined text-[18px] text-blue-500">fact_check</span>
                        Detailed Review
                    </h2>
                    <span className="text-xs font-semibold text-on-surface-variant">
                        {results.length} Questions Answered
                    </span>
                </div>

                <div className="space-y-3">
                    {results.map((result, idx) => (
                        <div 
                            key={result.questionId || idx} 
                            className={`anime-hud-card p-5 ${
                                result.isCorrect 
                                    ? 'border-l-4 border-l-lime-500' 
                                    : 'border-l-4 border-l-red-500'
                            }`}
                        >
                            <div className="flex items-start gap-4">
                                <div className="mt-0.5 shrink-0">
                                    {result.isCorrect ? (
                                        <div className="w-6 h-6 rounded-lg bg-lime-500/10 text-lime-600 dark:text-lime-400 flex items-center justify-center">
                                            <span className="material-symbols-outlined text-[16px]">check</span>
                                        </div>
                                    ) : (
                                        <div className="w-6 h-6 rounded-lg bg-red-500/10 text-red-500 flex items-center justify-center">
                                            <span className="material-symbols-outlined text-[16px]">close</span>
                                        </div>
                                    )}
                                </div>

                                <div className="flex-1 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <p className="font-bold text-sm text-on-surface">Question {idx + 1}</p>
                                        <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                                            result.isCorrect 
                                                ? 'bg-lime-500/10 text-lime-600 dark:text-lime-400 border-lime-500/20' 
                                                : 'bg-red-500/10 text-red-500 border-red-500/20'
                                        }`}>
                                            {result.isCorrect ? 'Correct' : 'Incorrect'}
                                        </span>
                                    </div>

                                    <div className="text-xs text-on-surface-variant space-y-0.5 font-medium">
                                        <p>Your Answer: <span className="font-bold text-on-surface">Option {String.fromCharCode(65 + result.userAnswer)}</span></p>
                                        {!result.isCorrect && (
                                            <p className="text-lime-600 dark:text-lime-400 font-bold">
                                                Correct Answer: Option {String.fromCharCode(65 + result.correctAnswer)}
                                            </p>
                                        )}
                                    </div>
                                    
                                    {result.explanation && (
                                        <div className="mt-2 p-3.5 rounded-xl bg-surface-subtle border border-border-subtle text-xs text-on-surface leading-relaxed">
                                            <div className="flex items-center gap-1 text-[11px] font-bold mb-1 text-on-surface">
                                                <span className="material-symbols-outlined text-[14px] text-amber-500">lightbulb</span>
                                                Explanation
                                            </div>
                                            <p className="text-on-surface-variant font-normal">{result.explanation}</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* Bottom Actions */}
            <div className="flex justify-center mt-8">
                <button 
                    onClick={() => navigate('/dashboard')} 
                    className="btn-cobalt text-xs px-8 py-3"
                >
                    <span className="material-symbols-outlined text-[16px]">dashboard</span>
                    Return to Dashboard
                </button>
            </div>
        </div>
    );
};

export default QuizResultsPage;
