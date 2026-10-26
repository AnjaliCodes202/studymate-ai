import { useState, useEffect } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { getQuizByLecture, submitQuiz } from '../../../services/quizApi.js';
import QuizQuestion from '../components/QuizQuestion';

const QuizPage = () => {
    const { id: lectureId } = useParams();
    const navigate = useNavigate();
    
    const [quiz, setQuiz] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    const [answers, setAnswers] = useState({}); // Mapping of questionIndex -> optionIndex

    useEffect(() => {
        const fetchQuiz = async () => {
            try {
                setLoading(true);
                const data = await getQuizByLecture(lectureId);
                if (data.success) {
                    setQuiz(data.data);
                    
                    // Initialize answers state with nulls
                    const initialAnswers = {};
                    data.data.questions.forEach((_, idx) => {
                        initialAnswers[idx] = null;
                    });
                    setAnswers(initialAnswers);
                } else {
                    setError('Failed to load quiz');
                }
            } catch (err) {
                setError(err.message || 'Error loading quiz');
            } finally {
                setLoading(false);
            }
        };

        if (lectureId) fetchQuiz();
    }, [lectureId]);

    const handleSelectOption = (optionIndex) => {
        setAnswers((prev) => ({
            ...prev,
            [currentQuestionIndex]: optionIndex
        }));
    };

    const handleNext = () => {
        if (currentQuestionIndex < quiz.questionCount - 1) {
            setCurrentQuestionIndex((prev) => prev + 1);
        }
    };

    const handlePrevious = () => {
        if (currentQuestionIndex > 0) {
            setCurrentQuestionIndex((prev) => prev - 1);
        }
    };

    const handleSubmit = async () => {
        try {
            // Convert answers map to array
            const answersArray = [];
            for (let i = 0; i < quiz.questionCount; i++) {
                if (answers[i] === null || answers[i] === undefined) {
                    alert('Please answer all questions before submitting.');
                    return;
                }
                answersArray.push(answers[i]);
            }

            const data = await submitQuiz(quiz.quizId, answersArray);

            if (data.success) {
                // Pass results to Results page via state
                navigate(`/quiz-results/${quiz.quizId}`, { state: { results: data.data } });
            }
        } catch (err) {
            alert('Failed to submit quiz.');
            console.error(err);
        }
    };

    if (loading) {
        return (
            <div className="flex h-96 items-center justify-center relative">
                <div className="absolute inset-0 bg-gradient-to-r from-primary/10 via-cyan-500/10 to-transparent blur-3xl pointer-events-none" />
                <div className="flex flex-col items-center gap-5 p-8 rounded-3xl liquid-glass border border-white/10 shadow-2xl relative z-10">
                    <div className="relative w-14 h-14 flex items-center justify-center">
                        <div className="absolute inset-0 rounded-full border border-cyan-400/30 animate-spin" />
                        <div className="w-10 h-10 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                    </div>
                    <div className="text-center space-y-1">
                        <p className="text-white text-sm font-bold">Synthesizing Adaptive Quiz...</p>
                        <p className="text-[#a4a0ba] text-xs">Extracting exam-probability questions with AI</p>
                    </div>
                </div>
            </div>
        );
    }

    if (error || !quiz) {
        return (
            <div className="text-center p-8 liquid-glass rounded-3xl border border-rose-500/30 max-w-lg mx-auto my-12 space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-400 flex items-center justify-center mx-auto border border-rose-500/20">
                    <span className="material-symbols-outlined text-2xl">error_outline</span>
                </div>
                <h3 className="text-white font-bold text-base">Unable to Load Quiz</h3>
                <p className="text-xs text-rose-300">{error || 'No quiz available for this lecture.'}</p>
                <button
                    onClick={() => navigate(-1)}
                    className="liquid-pill px-6 py-2.5 text-xs font-bold text-white hover:text-white"
                >
                    Return to Lecture
                </button>
            </div>
        );
    }

    const currentQuestion = quiz.questions[currentQuestionIndex];
    const progressPercentage = ((currentQuestionIndex + 1) / quiz.questionCount) * 100;
    const isAnswered = answers[currentQuestionIndex] !== null && answers[currentQuestionIndex] !== undefined;

    return (
        <div className="relative py-4 px-2 sm:px-4 max-w-4xl mx-auto selection:bg-cyan-500 selection:text-slate-950">
            {/* Atmospheric Ambient Lighting Glows */}
            <div className="absolute -top-20 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-gradient-to-b from-primary/25 via-cyan-500/15 to-transparent blur-[140px] pointer-events-none -z-10" />
            <div className="absolute top-1/2 -right-40 w-[400px] h-[400px] bg-violet-600/10 rounded-full blur-[140px] pointer-events-none -z-10" />

            {/* Futuristic Glass Container */}
            <div className="relative liquid-glass rounded-3xl border border-white/[0.14] shadow-[0_20px_60px_-15px_rgba(0,0,0,0.7),0_0_40px_rgba(124,101,255,0.12)] overflow-hidden backdrop-blur-2xl">
                {/* Top Specular Rim Shine */}
                <div className="absolute -top-px left-1/6 right-1/6 h-px bg-gradient-to-r from-transparent via-cyan-400 to-transparent opacity-90" />

                {/* Header Bar */}
                <header className="p-6 sm:p-8 border-b border-white/[0.08] bg-white/[0.02] flex flex-col gap-5">
                    <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3.5">
                            <Link 
                                to={`/lecture/${lectureId}`} 
                                className="w-10 h-10 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-white transition-all flex items-center justify-center hover:scale-105 active:scale-95 shadow-sm"
                                title="Back to Lecture"
                            >
                                <span className="material-symbols-outlined text-lg">arrow_back</span>
                            </Link>
                            <div>
                                <div className="flex items-center gap-2 mb-0.5">
                                    <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                                    <h1 className="font-headline-lg text-lg sm:text-xl font-black text-white tracking-tight">
                                        Knowledge Check
                                    </h1>
                                </div>
                                <p className="text-xs text-[#a4a0ba]">Adaptive active-recall simulation engine</p>
                            </div>
                        </div>

                        {/* Difficulty & Status Pill */}
                        <div className="flex items-center gap-2">
                            <span className="px-3.5 py-1 rounded-full border border-cyan-400/40 bg-cyan-400/10 text-cyan-300 font-mono font-bold text-[10px] sm:text-xs uppercase tracking-widest shadow-[0_0_15px_rgba(0,210,255,0.2)]">
                                {currentQuestion.difficulty || 'MEDIUM'}
                            </span>
                        </div>
                    </div>

                    {/* Futuristic Laser Progress Track */}
                    <div className="space-y-2">
                        <div className="flex justify-between items-center text-xs font-mono font-bold">
                            <div className="flex items-center gap-2 text-white">
                                <span className="text-cyan-300">Phase {String(currentQuestionIndex + 1).padStart(2, '0')}</span>
                                <span className="text-white/40">/</span>
                                <span className="text-[#8f8aa7]">{String(quiz.questionCount).padStart(2, '0')}</span>
                            </div>
                            <span className="text-cyan-300 font-mono drop-shadow-[0_0_8px_rgba(0,210,255,0.6)]">
                                {Math.round(progressPercentage)}%
                            </span>
                        </div>

                        <div className="h-2 w-full bg-white/[0.06] rounded-full overflow-hidden p-[1px] border border-white/10 shadow-inner">
                            <div 
                                className="h-full bg-gradient-to-r from-primary via-violet-400 to-cyan-400 transition-all duration-500 ease-out rounded-full shadow-[0_0_14px_rgba(0,210,255,0.7)] relative" 
                                style={{ width: `${progressPercentage}%` }}
                            >
                                {/* Glowing leading tip spark */}
                                <div className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white shadow-[0_0_8px_#ffffff]" />
                            </div>
                        </div>
                    </div>
                </header>
                
                {/* Question Body with Fluid 3D Transition */}
                <div key={currentQuestionIndex} className="question-enter p-6 sm:p-10">
                    <QuizQuestion 
                        question={currentQuestion.question} 
                        options={currentQuestion.options} 
                        selected={answers[currentQuestionIndex]} 
                        onSelect={handleSelectOption} 
                    />
                </div>
                
                {/* Footer Controls with Futuristic Liquid Glass Buttons */}
                <footer className="p-6 sm:p-8 border-t border-white/[0.08] bg-white/[0.02] flex items-center justify-between gap-4">
                    <button 
                        type="button"
                        onClick={handlePrevious} 
                        disabled={currentQuestionIndex === 0}
                        className="px-5 py-2.5 rounded-2xl border border-white/10 bg-white/[0.04] text-xs font-bold text-white hover:bg-white/[0.08] hover:border-white/20 disabled:opacity-30 disabled:cursor-not-allowed transition-all active:scale-95 flex items-center gap-2 shadow-xs cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-sm">arrow_back</span>
                        <span>Previous</span>
                    </button>

                    {/* Keyboard Nav Tip (Hidden on mobile) */}
                    <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-[#8f8aa7] font-mono">
                        <span className="material-symbols-outlined text-xs text-cyan-300">keyboard</span>
                        <span>Press <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/10 text-white font-bold">A</kbd>–<kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/10 text-white font-bold">D</kbd> to pick</span>
                    </div>
                    
                    {currentQuestionIndex === quiz.questionCount - 1 ? (
                        <button 
                            type="button"
                            onClick={handleSubmit} 
                            disabled={!isAnswered}
                            className={`liquid-pill liquid-pill-amber px-8 py-3 text-xs font-black text-slate-950 uppercase tracking-wider transition-all shadow-xl flex items-center gap-2.5 cursor-pointer hover:scale-105 active:scale-95 ${
                                !isAnswered ? 'opacity-50 cursor-not-allowed' : ''
                            }`}
                        >
                            <span>Submit Final Test</span>
                            <span className="material-symbols-outlined text-sm">verified</span>
                        </button>
                    ) : (
                        <button 
                            type="button"
                            onClick={handleNext} 
                            className="liquid-pill liquid-pill-cyan px-8 py-2.5 text-xs font-bold text-slate-950 transition-all shadow-lg flex items-center gap-2 cursor-pointer hover:scale-105 active:scale-95"
                        >
                            <span>Next Question</span>
                            <span className="material-symbols-outlined text-sm">arrow_forward</span>
                        </button>
                    )}
                </footer>
            </div>
        </div>
    );
};

export default QuizPage;
