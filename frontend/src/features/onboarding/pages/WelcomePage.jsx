import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { createSemester } from '../../../services/semesterApi';

const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8];

const INTRO_FEATURES = [
    {
        icon: 'auto_stories',
        badge: 'Synthesis Engine',
        title: 'Multi-Modal Slide Deconstruction',
        desc: 'Upload lecture PDFs, video recordings, or sync Google Classroom to automatically generate structured concept notes and formula sheets.'
    },
    {
        icon: 'style',
        badge: 'Active Recall',
        title: '3D Tactile Flashcard Decks',
        desc: 'Spaced repetition decks with 3D flip physics that combat the forgetting curve before your midterms and finals.'
    },
    {
        icon: 'psychology',
        badge: 'Zero Hallucination',
        title: 'Document-Grounded Q&A',
        desc: 'Ask complex syllabus questions and inspect answers backed by exact line numbers, formulas, and slide citations.'
    },
    {
        icon: 'assignment_turned_in',
        badge: 'Adaptive Scoring',
        title: 'Exam Readiness Simulators',
        desc: 'Generate interactive practice quizzes with comprehensive proof rationales and misconception breakdowns.'
    }
];

const WelcomePage = () => {
    const navigate = useNavigate();
    const [selected, setSelected] = useState(null);
    const [error, setError] = useState('');
    const [step, setStep] = useState(1); // 1: Stylish Intro Tour, 2: Semester Selection

    const chooseSemester = async (number) => {
        setSelected(number);
        setError('');
        try {
            await createSemester(number);
            navigate('/connect-classroom');
        } catch (requestError) {
            setSelected(null);
            setError(
                requestError.response?.data?.message
                || 'Could not save your semester. Please try again.'
            );
        }
    };

    return (
        <div className="min-h-screen flex flex-col bg-[#0E0C15] text-white font-sans relative overflow-x-hidden">
            {/* Subtle Brainwave Radial Glow & Hairline Grid */}
            <div className="fixed inset-0 bw-grid-bg pointer-events-none opacity-60 z-0" />
            <div className="absolute inset-0 pointer-events-none z-0">
                <div className="absolute -top-32 -left-32 w-[500px] h-[500px] rounded-full bg-[#8942E5]/18 blur-[160px]" />
                <div className="absolute bottom-0 right-0 w-[500px] h-[500px] rounded-full bg-[#AC6AFF]/12 blur-[180px]" />
            </div>

            {/* Header */}
            <header className="px-6 py-4 sm:px-12 flex justify-between items-center border-b border-[#262335] bg-[#0E0C15]/85 backdrop-blur-md relative z-20">
                <Link to="/" className="flex items-center gap-3 group">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#8942E5] to-[#AC6AFF] text-white font-bold flex items-center justify-center text-xs shadow-md shadow-[#8942E5]/25">
                        SM
                    </div>
                    <div>
                        <span className="font-bold text-white text-base tracking-tight block leading-none">StudyMate</span>
                        <span className="text-[10px] font-mono uppercase tracking-widest text-[#AC6AFF] font-semibold">Onboarding</span>
                    </div>
                </Link>

                <div className="flex items-center gap-3">
                    <Link
                        to="/"
                        className="text-xs font-medium text-[#CAC6DD] hover:text-white px-3 py-1.5 rounded-xl border border-[#262335] bg-[#15131D] hover:bg-[#1B1826] transition-colors flex items-center gap-1.5"
                    >
                        <span className="material-symbols-outlined text-[15px]">home</span>
                        <span>View Public Landing Page</span>
                    </Link>
                    <span className="text-[11px] font-mono font-semibold px-3 py-1 rounded-full bg-[#AC6AFF]/15 text-[#D6B8FF] border border-[#AC6AFF]/30">
                        {step === 1 ? 'Introduction' : 'Semester Setup'}
                    </span>
                </div>
            </header>

            {/* Main Content */}
            <main className="flex-1 flex flex-col items-center justify-center p-6 sm:p-12 relative z-20 max-w-5xl mx-auto w-full">
                
                {/* STEP 1: APPLICATION INTRODUCTION */}
                {step === 1 && (
                    <div className="w-full space-y-8 animate-fadeIn">
                        {/* Hero Header */}
                        <div className="text-center space-y-3 max-w-2xl mx-auto">
                            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-[11px] font-mono font-semibold uppercase tracking-wider bg-[#15131D] border border-[#262335] text-[#CAC6DD]">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#7ADB78]" />
                                Welcome to Your Study Workspace
                            </div>
                            <h1 className="text-3xl sm:text-5xl font-bold text-white tracking-tight leading-tight">
                                Transform your courses into{' '}
                                <span className="bg-gradient-to-r from-[#AC6AFF] via-[#C59BFF] to-[#FFC876] bg-clip-text text-transparent">
                                    interactive mastery.
                                </span>
                            </h1>
                            <p className="text-xs sm:text-sm text-[#ADA8C3] leading-relaxed max-w-xl mx-auto">
                                Here is a quick overview of how StudyMate organizes your university semesters, slides, and lectures.
                            </p>
                        </div>

                        {/* 4 Feature Capability Cards */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                            {INTRO_FEATURES.map((feat, idx) => (
                                <div
                                    key={idx}
                                    className="rounded-2xl p-6 bg-[#15131D] border border-[#262335] hover:border-[#AC6AFF]/45 flex flex-col justify-between space-y-4 transition-colors group"
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="w-10 h-10 rounded-xl bg-[#AC6AFF]/12 border border-[#AC6AFF]/25 text-[#AC6AFF] flex items-center justify-center">
                                            <span className="material-symbols-outlined text-[20px]">{feat.icon}</span>
                                        </div>
                                        <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[#757185]">
                                            {feat.badge}
                                        </span>
                                    </div>
                                    <div>
                                        <h3 className="font-bold text-sm sm:text-base text-white tracking-tight">
                                            {feat.title}
                                        </h3>
                                        <p className="text-xs text-[#ADA8C3] mt-1.5 leading-relaxed">
                                            {feat.desc}
                                        </p>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* Bottom Actions */}
                        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                            <button
                                type="button"
                                onClick={() => setStep(2)}
                                className="w-full sm:w-auto px-7 py-3 rounded-xl text-xs font-bold uppercase tracking-wider text-white bg-gradient-to-r from-[#8942E5] to-[#AC6AFF] hover:from-[#9855F0] hover:to-[#B980FF] shadow-[0_8px_24px_rgba(137,66,229,0.3)] flex items-center justify-center gap-2 cursor-pointer transition-all"
                            >
                                <span>Get Started &amp; Choose Semester</span>
                                <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                            </button>

                            <Link
                                to="/"
                                className="w-full sm:w-auto px-6 py-3 rounded-xl text-xs font-semibold text-[#CAC6DD] hover:text-white bg-[#15131D] hover:bg-[#1B1826] border border-[#262335] transition-colors text-center"
                            >
                                Explore Public Landing Page
                            </Link>
                        </div>
                    </div>
                )}

                {/* STEP 2: SEMESTER SELECTION */}
                {step === 2 && (
                    <div className="bw-gradient-border rounded-2xl max-w-2xl w-full shadow-2xl animate-fadeIn">
                        <div className="rounded-[15px] p-8 sm:p-11 bg-[#15131D] text-center space-y-6">
                            <div>
                                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-mono font-semibold uppercase tracking-wider bg-[#AC6AFF]/12 border border-[#AC6AFF]/25 text-[#D6B8FF] mb-3">
                                    <span className="material-symbols-outlined text-[15px]">school</span>
                                    Academic Profile Setup
                                </div>
                                <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                                    Which semester are you in?
                                </h2>
                                <p className="text-xs text-[#ADA8C3] mt-1.5 max-w-md mx-auto">
                                    We will organize your curriculum, course materials, and assignment deadlines accordingly.
                                </p>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full">
                                {SEMESTERS.map(s => (
                                    <button
                                        key={s}
                                        disabled={selected !== null}
                                        onClick={() => chooseSemester(s)}
                                        className={`p-5 rounded-xl font-bold text-base transition-all duration-200 border cursor-pointer ${
                                            s === selected
                                                ? 'border-[#AC6AFF] bg-gradient-to-tr from-[#8942E5] to-[#AC6AFF] text-white shadow-lg shadow-[#8942E5]/30 scale-[1.03]'
                                                : 'border-[#262335] bg-[#1B1826] hover:border-[#AC6AFF]/50 hover:bg-[#252134] text-white'
                                        } disabled:opacity-60 disabled:cursor-not-allowed`}
                                    >
                                        Sem {s}
                                    </button>
                                ))}
                            </div>

                            {error && (
                                <div className="p-3 rounded-xl bg-[#FF776F]/15 border border-[#FF776F]/35 text-[#FFB4AF] text-xs">
                                    {error}
                                </div>
                            )}

                            <div className="flex items-center justify-between pt-4 border-t border-[#262335] text-xs text-[#ADA8C3] font-medium">
                                <button
                                    type="button"
                                    onClick={() => setStep(1)}
                                    className="hover:text-white transition-colors cursor-pointer flex items-center gap-1"
                                >
                                    <span className="material-symbols-outlined text-[15px]">arrow_back</span>
                                    <span>Back to Intro</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => navigate('/dashboard')}
                                    className="hover:text-[#AC6AFF] transition-colors cursor-pointer"
                                >
                                    Skip to Dashboard →
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
};

export default WelcomePage;
