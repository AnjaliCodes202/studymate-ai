import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import useSWR from 'swr';
import { getQuizByLecture, submitQuiz } from '../../../services/quizApi.js';
import { getLecture, isLecturePending } from '../../../services/lectureApi.js';
import QuizQuestion from '../components/QuizQuestion';

const QuizPage = () => {
    const { id: lectureId } = useParams();
    const navigate = useNavigate();
    
    const [quiz, setQuiz] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    const [answers, setAnswers] = useState({}); // Mapping of questionIndex -> optionIndex
    const inFlightRef = useRef(false);
    const loadedRef = useRef(false);

    const { data: lectureData } = useSWR(
        lectureId ? ['lectureDetails', lectureId] : null,
        async ([, fetchId]) => {
            const res = await getLecture(fetchId);
            return res?.success ? res.data : null;
        },
        { refreshInterval: (data) => (isLecturePending(data?.status) ? 5000 : 0) }
    );

    const isLectureProcessing = isLecturePending(lectureData?.status);

    const fetchQuiz = useCallback(async () => {
        if (inFlightRef.current || loadedRef.current) return;
        inFlightRef.current = true;
        try {
            setLoading(true);
            setError(null);
            const data = await getQuizByLecture(lectureId);
            if (data.success) {
                loadedRef.current = true;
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
            if (err?.response?.status === 404 && isLectureProcessing) {
                return;
            }
            setError(err?.response?.data?.message || err.message || 'Error loading quiz');
        } finally {
            inFlightRef.current = false;
            setLoading(false);
        }
    }, [lectureId, isLectureProcessing]);

    useEffect(() => {
        loadedRef.current = false;
        inFlightRef.current = false;
    }, [lectureId]);

    useEffect(() => {
        if (lectureId) fetchQuiz();
    }, [lectureId, lectureData?.status, fetchQuiz]);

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

    if (loading || (isLectureProcessing && !quiz)) {
        return (
            <div className="flex h-96 items-center justify-center">
                <div className="anime-hud-card p-10 text-center flex flex-col items-center gap-4 max-w-sm">
                    <div className="w-10 h-10 rounded-full border-2 border-rose-500 border-t-transparent animate-spin" />
                    <div>
                        <p className="text-lg font-bold text-on-surface">
                            {isLectureProcessing ? 'Processing Lecture PDF…' : 'Synthesizing Adaptive Quiz…'}
                        </p>
                        <p className="text-xs text-on-surface-variant mt-1 font-medium">
                            {isLectureProcessing
                                ? 'Preparing document concepts before generating questions'
                                : 'Extracting core examination questions'}
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    if (error || !quiz) {
        return (
            <div className="text-center p-8 anime-hud-card max-w-lg mx-auto my-12 space-y-4 border-rose-500/40">
                <div className="w-12 h-12 rounded-xl bg-surface-subtle text-rose-500 flex items-center justify-center mx-auto border border-rose-500/25 shadow-xs">
                    <span className="material-symbols-outlined text-2xl">error_outline</span>
                </div>
                <h3 className="text-xl font-bold text-on-surface">Unable to Load Quiz</h3>
                <p className="text-xs text-rose-500 font-medium">{error || 'No quiz available for this lecture.'}</p>
                <button
                    onClick={() => navigate(-1)}
                    className="px-5 py-2.5 rounded-xl border border-border-subtle hover:border-rose-400/40 text-xs font-semibold transition-all cursor-pointer"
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
        <div className="py-4 px-2 sm:px-4 max-w-3xl mx-auto">
            {/* Quiz Container */}
            <div className="anime-hud-card overflow-hidden rounded-2xl shadow-xl">
                {/* Header Bar */}
                <header className="p-6 sm:p-8 border-b border-border-subtle bg-surface-subtle flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3.5">
                            <Link 
                                to={`/lecture/${lectureId}`} 
                                className="w-9 h-9 rounded-xl border border-border-subtle bg-surface-card hover:border-blue-400/50 hover:bg-surface-subtle text-on-surface hover:text-blue-500 transition-colors flex items-center justify-center cursor-pointer shadow-2xs"
                                title="Back to Lecture"
                            >
                                <span className="material-symbols-outlined text-base">arrow_back</span>
                            </Link>
                            <div>
                                <h1 className="text-lg sm:text-xl font-extrabold text-on-surface tracking-tight">
                                    Knowledge Check
                                </h1>
                                <p className="text-xs text-on-surface-variant font-medium">Active recall syllabus evaluation</p>
                            </div>
                        </div>

                        {/* Difficulty Stamp */}
                        <span className="px-3 py-1 rounded-full border border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-bold text-[10px] uppercase tracking-wider">
                            {currentQuestion.difficulty || 'MEDIUM'}
                        </span>
                    </div>

                    {/* Progress Bar */}
                    <div className="space-y-1.5 pt-1">
                        <div className="flex justify-between items-center text-xs">
                            <span className="text-on-surface font-bold">
                                Question {String(currentQuestionIndex + 1).padStart(2, '0')} / {String(quiz.questionCount).padStart(2, '0')}
                            </span>
                            <span className="text-blue-600 dark:text-blue-400 font-bold">
                                {Math.round(progressPercentage)}%
                            </span>
                        </div>

                        <div className="h-2 w-full bg-surface-card rounded-full overflow-hidden border border-border-subtle">
                            <div 
                                className="h-full bg-gradient-to-r from-blue-600 via-blue-500 to-lime-400 transition-all duration-300 rounded-full" 
                                style={{ width: `${progressPercentage}%` }}
                            />
                        </div>
                    </div>
                </header>
                
                {/* Question Body with Fluid Transition */}
                <div key={currentQuestionIndex} className="question-enter p-6 sm:p-8">
                    <QuizQuestion 
                        question={currentQuestion.question} 
                        options={currentQuestion.options} 
                        selected={answers[currentQuestionIndex]} 
                        onSelect={handleSelectOption} 
                    />
                </div>
                
                {/* Footer Controls */}
                <footer className="p-6 sm:p-8 border-t border-border-subtle bg-surface-subtle flex items-center justify-between gap-4">
                    <button 
                        type="button"
                        onClick={handlePrevious} 
                        disabled={currentQuestionIndex === 0}
                        className="px-4 py-2.5 rounded-xl border border-border-subtle bg-surface-card text-xs font-semibold text-on-surface hover:bg-surface-hover disabled:opacity-30 disabled:pointer-events-none transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                        <span className="material-symbols-outlined text-sm">arrow_back</span>
                        <span>Previous</span>
                    </button>

                    {/* Keyboard Tip */}
                    <div className="hidden sm:flex items-center gap-1.5 text-xs text-on-surface-variant font-medium">
                        <span className="material-symbols-outlined text-xs text-blue-500">keyboard</span>
                        <span>Keys: <kbd className="px-1.5 py-0.5 rounded-md bg-surface-card border border-border-subtle font-bold">A</kbd>–<kbd className="px-1.5 py-0.5 rounded-md bg-surface-card border border-border-subtle font-bold">D</kbd></span>
                    </div>
                    
                    {currentQuestionIndex === quiz.questionCount - 1 ? (
                        <button 
                            type="button"
                            onClick={handleSubmit} 
                            disabled={!isAnswered}
                            className={`btn-cobalt text-xs ${
                                !isAnswered ? 'opacity-40 pointer-events-none' : ''
                            }`}
                        >
                            <span>Submit Assessment</span>
                            <span className="material-symbols-outlined text-sm">verified</span>
                        </button>
                    ) : (
                        <button 
                            type="button"
                            onClick={handleNext} 
                            className="btn-cobalt text-xs"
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
