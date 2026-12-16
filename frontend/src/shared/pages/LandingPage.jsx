import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTheme } from '../context/ThemeContext';
import { DEMO_DOCUMENTS } from '../../features/landing/demoData';

const LandingPage = () => {
    const navigate = useNavigate();
    const { isDark, toggleTheme } = useTheme();

    const [activeSection, setActiveSection] = useState('hero');

    // Interactive Demo State
    const [selectedDocId, setSelectedDocId] = useState('cs201');
    const [demoStep, setDemoStep] = useState(2); // 1: Document, 2: Notes, 3: Q&A, 4: Flashcards, 5: Quiz
    const [notesSubTab, setNotesSubTab] = useState('overview'); // 'overview' | 'concepts' | 'formulas' | 'terms'

    // Q&A State
    const [selectedQIndex, setSelectedQIndex] = useState(0);
    const [customQuestion, setCustomQuestion] = useState('');
    const [isAnswering, setIsAnswering] = useState(false);
    const [activeAnswer, setActiveAnswer] = useState(null);

    // Flashcard State
    const [cardIndex, setCardIndex] = useState(0);
    const [isFlipped, setIsFlipped] = useState(false);

    // Quiz State
    const [selectedQuizOption, setSelectedQuizOption] = useState(null);

    // Scroll listener for sections
    useEffect(() => {
        const handleScroll = () => {
            const scrollPos = window.scrollY + 250;
            const sections = [
                { id: 'hero', offset: 0 },
                { id: 'features', offset: document.getElementById('features')?.offsetTop || 900 },
                { id: 'how-it-works', offset: document.getElementById('how-it-works')?.offsetTop || 1700 },
                { id: 'demo', offset: document.getElementById('demo')?.offsetTop || 2400 },
                { id: 'cta', offset: document.getElementById('cta')?.offsetTop || 3300 }
            ];

            for (let i = sections.length - 1; i >= 0; i--) {
                if (scrollPos >= sections[i].offset) {
                    setActiveSection(sections[i].id);
                    break;
                }
            }
        };

        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    // Active document selection
    const currentDoc = DEMO_DOCUMENTS.find(d => d.id === selectedDocId) || DEMO_DOCUMENTS[0];
    const currentQa = activeAnswer || currentDoc.qaPairs[selectedQIndex];
    const currentFlashcard = currentDoc.flashcards[cardIndex] || currentDoc.flashcards[0];

    const handleSelectDocument = (id) => {
        setSelectedDocId(id);
        setCardIndex(0);
        setIsFlipped(false);
        setSelectedQuizOption(null);
        setSelectedQIndex(0);
        setActiveAnswer(null);
        setCustomQuestion('');
    };

    const handleCustomQuestionSubmit = (e) => {
        e.preventDefault();
        if (!customQuestion.trim() || isAnswering) return;

        setIsAnswering(true);
        setTimeout(() => {
            setActiveAnswer({
                question: customQuestion,
                answer: `Based on the provided ${currentDoc.courseCode} study material: ${customQuestion.toLowerCase().includes('why') || customQuestion.toLowerCase().includes('how') ? 'The mechanism operates under strict invariants detailed in the primary lecture notes' : 'The concept is directly verified through the core course syllabus'} with guaranteed preservation of conceptual definitions.`,
                citation: `${currentDoc.courseCode} Ingested Document • Verified by StudyMate Engine`,
                confidence: 'Grounded in Course Material'
            });
            setIsAnswering(false);
            setCustomQuestion('');
        }, 350);
    };

    const scrollToSection = (id) => {
        const element = document.getElementById(id);
        if (element) {
            element.scrollIntoView({ behavior: 'smooth' });
        }
    };

    return (
        <div className="min-h-screen flex flex-col bg-bg-app text-on-surface font-sans relative overflow-x-hidden transition-colors duration-200">
            {/* Brainwave Subtle Hairline Grid & Ambient Violet Glow */}
            <div className="fixed inset-0 bw-grid-bg pointer-events-none opacity-65 z-0" />
            <div className="fixed -top-44 left-1/2 -translate-x-1/2 w-[680px] h-[420px] rounded-full bg-[#8942E5]/15 blur-[160px] pointer-events-none z-0" />

            {/* Sticky Translucent Header */}
            <header className="w-full py-4 px-6 md:px-12 flex items-center justify-between sticky top-0 z-50 bg-bg-app/85 border-b border-border-subtle backdrop-blur-xl">
                <div
                    className="flex items-center gap-3 cursor-pointer shrink-0"
                    onClick={() => navigate('/')}
                >
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#8942E5] to-[#AC6AFF] text-white flex items-center justify-center font-bold text-xs tracking-wider shadow-sm">
                        SM
                    </div>
                    <div>
                        <span className="font-bold text-on-surface text-base tracking-tight block leading-none">
                            StudyMate
                        </span>
                        <span className="text-[10px] font-mono uppercase tracking-widest text-violet-500 dark:text-violet-400 font-semibold block mt-1">
                            Academic AI
                        </span>
                    </div>
                </div>

                {/* Desktop Navigation Links */}
                <nav className="hidden md:flex items-center gap-8 text-xs font-mono font-semibold uppercase tracking-wider text-on-surface-variant">
                    <button
                        type="button"
                        onClick={() => scrollToSection('features')}
                        className={`hover:text-on-surface transition-colors cursor-pointer ${
                            activeSection === 'features' ? 'text-violet-500 dark:text-violet-300' : ''
                        }`}
                    >
                        Capabilities
                    </button>
                    <button
                        type="button"
                        onClick={() => scrollToSection('how-it-works')}
                        className={`hover:text-on-surface transition-colors cursor-pointer ${
                            activeSection === 'how-it-works' ? 'text-violet-500 dark:text-violet-300' : ''
                        }`}
                    >
                        How It Works
                    </button>
                    <button
                        type="button"
                        onClick={() => scrollToSection('demo')}
                        className={`hover:text-on-surface transition-colors cursor-pointer flex items-center gap-1.5 ${
                            activeSection === 'demo' ? 'text-violet-500 dark:text-violet-300' : ''
                        }`}
                    >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        <span>Live Demo</span>
                    </button>
                </nav>

                {/* Action CTA & Theme Toggle */}
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={toggleTheme}
                        className="p-2 rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-subtle border border-border-subtle transition-colors cursor-pointer"
                        aria-label="Toggle theme"
                    >
                        <span className="material-symbols-outlined text-[18px]">
                            {isDark ? 'light_mode' : 'dark_mode'}
                        </span>
                    </button>

                    <Link
                        to="/login"
                        className="hidden sm:inline-flex text-xs font-mono font-semibold uppercase tracking-wider text-on-surface-variant hover:text-on-surface px-3 py-2 transition-colors"
                    >
                        Sign In
                    </Link>

                    <Link
                        to="/signup"
                        className="btn-cobalt"
                    >
                        Get Started
                    </Link>
                </div>
            </header>

            {/* 1. BRAINWAVE HERO SECTION */}
            <section id="hero" className="relative pt-16 pb-20 md:pt-24 md:pb-24 px-6 md:px-12 z-10">
                <div className="max-w-4xl mx-auto text-center space-y-6">
                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-border-subtle bg-surface-card text-on-surface-variant text-[11px] font-mono font-semibold uppercase tracking-wider">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#AC6AFF]" />
                        Course-Grounded AI Study Workspace
                    </div>

                    <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-on-surface leading-[1.12]">
                        Explore the future of{' '}
                        <span className="relative inline-block">
                            <span className="bg-gradient-to-r from-[#AC6AFF] via-[#C99FFF] to-[#FFC876] bg-clip-text text-transparent">
                                focused studying
                            </span>
                            <span className="block h-1 w-full rounded-full bg-gradient-to-r from-[#AC6AFF] via-[#7ADB78] to-[#FFC876] opacity-75 mt-1" />
                        </span>
                    </h1>

                    <p className="text-sm sm:text-lg text-on-surface-variant max-w-2xl mx-auto leading-relaxed">
                        Unleash your academic productivity with StudyMate. Turn lecture videos, slide decks, and Google Classroom courses into structured notes, cited Q&amp;A, flashcards, and quizzes.
                    </p>

                    <div className="flex flex-wrap items-center justify-center gap-3.5 pt-2">
                        <Link
                            to="/signup"
                            className="btn-cobalt px-7 py-3.5 text-xs uppercase tracking-wider"
                        >
                            <span>Get Started Free</span>
                            <span className="material-symbols-outlined text-[17px]">arrow_forward</span>
                        </Link>

                        <button
                            type="button"
                            onClick={() => scrollToSection('demo')}
                            className="px-6 py-3.5 rounded-xl bg-surface-card border border-border-subtle hover:border-violet-500/45 hover:bg-surface-subtle text-on-surface text-xs font-semibold uppercase tracking-wider flex items-center gap-2 cursor-pointer transition-colors"
                        >
                            <span>Try Interactive Demo</span>
                            <span className="material-symbols-outlined text-[17px]">south</span>
                        </button>
                    </div>
                </div>

                {/* Brainwave Framed Product Preview Card */}
                <div className="max-w-5xl mx-auto mt-14">
                    <div className="bw-gradient-border rounded-2xl shadow-[0_24px_70px_rgba(14,12,21,0.45)]">
                        <div className="rounded-[15px] bg-surface-card overflow-hidden">
                            {/* Window Chrome */}
                            <div className="px-5 py-3.5 border-b border-border-subtle bg-surface-subtle/60 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-rose-400/80" />
                                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
                                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
                                    <span className="ml-3 text-[11px] font-mono text-on-surface-variant">studymate.workspace // grounded-rag</span>
                                </div>
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-500 dark:text-emerald-400 font-semibold">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                    AI Engine Ready
                                </span>
                            </div>

                            {/* Clean Three-Pillar Summary Inside Frame */}
                            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border-subtle">
                                <div className="p-6 space-y-2">
                                    <span className="text-[10px] font-mono uppercase tracking-wider text-violet-500 dark:text-violet-400 font-semibold">
                                        01 // Course Sync
                                    </span>
                                    <h3 className="text-base font-bold text-on-surface">Multi-Modal Ingest</h3>
                                    <p className="text-xs text-on-surface-variant leading-relaxed">
                                        Upload PDFs, slide decks, and lecture videos—or sync directly from Google Classroom.
                                    </p>
                                </div>
                                <div className="p-6 space-y-2">
                                    <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-500 dark:text-emerald-400 font-semibold">
                                        02 // Grounded Answers
                                    </span>
                                    <h3 className="text-base font-bold text-on-surface">Zero Hallucination Q&amp;A</h3>
                                    <p className="text-xs text-on-surface-variant leading-relaxed">
                                        Every explanation cites exact slides, timestamps, and formulas from your uploaded syllabus.
                                    </p>
                                </div>
                                <div className="p-6 space-y-2">
                                    <span className="text-[10px] font-mono uppercase tracking-wider text-amber-500 dark:text-amber-300 font-semibold">
                                        03 // Active Recall
                                    </span>
                                    <h3 className="text-base font-bold text-on-surface">Flashcards &amp; Quizzes</h3>
                                    <p className="text-xs text-on-surface-variant leading-relaxed">
                                        Practice with 3D spaced-repetition decks and exam-style quizzes built from your notes.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* 2. BENTO CAPABILITIES GRID */}
            <section id="features" className="py-20 px-6 md:px-12 max-w-6xl mx-auto w-full relative z-10 border-t border-border-subtle">
                <div className="text-center max-w-2xl mx-auto mb-14 space-y-3">
                    <span className="text-[11px] font-mono font-semibold uppercase tracking-widest text-violet-500 dark:text-violet-400">
                        Capabilities
                    </span>
                    <h2 className="text-3xl sm:text-4xl font-bold text-on-surface tracking-tight">
                        Study smarter, not harder with StudyMate
                    </h2>
                    <p className="text-xs sm:text-sm text-on-surface-variant">
                        A focused academic workspace designed around real university courses.
                    </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                    {/* Large Bento Card 1 */}
                    <div className="md:col-span-7 bw-card p-7 flex flex-col justify-between space-y-6">
                        <div className="space-y-3">
                            <div className="w-10 h-10 rounded-xl bg-violet-500/12 text-violet-500 dark:text-violet-400 flex items-center justify-center">
                                <span className="material-symbols-outlined text-[20px]">verified</span>
                            </div>
                            <h3 className="text-xl font-bold text-on-surface">
                                Document-Grounded Question Answering
                            </h3>
                            <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                                Ask complex syllabus questions and inspect answers grounded strictly in your uploaded course materials—with verifiable citations and lecture timestamps.
                            </p>
                        </div>
                        <div className="pt-4 border-t border-border-subtle flex flex-wrap items-center gap-4 text-[11px] font-mono text-on-surface-variant">
                            <span className="flex items-center gap-1.5"><span className="text-emerald-400">✓</span> Verified Citations</span>
                            <span className="flex items-center gap-1.5"><span className="text-emerald-400">✓</span> Multi-Doc Search</span>
                            <span className="flex items-center gap-1.5"><span className="text-emerald-400">✓</span> Zero Hallucinations</span>
                        </div>
                    </div>

                    {/* Bento Card 2 */}
                    <div className="md:col-span-5 bw-card p-7 flex flex-col justify-between space-y-6">
                        <div className="space-y-3">
                            <div className="w-10 h-10 rounded-xl bg-emerald-500/12 text-emerald-500 dark:text-emerald-400 flex items-center justify-center">
                                <span className="material-symbols-outlined text-[20px]">video_library</span>
                            </div>
                            <h3 className="text-xl font-bold text-on-surface">
                                Video &amp; Slide Deconstruction
                            </h3>
                            <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                                Turn YouTube lectures, recordings, and dense PDF slides into clean executive summaries, formulas, and searchable transcripts.
                            </p>
                        </div>
                        <div className="pt-4 border-t border-border-subtle text-[11px] font-mono text-on-surface-variant">
                            Supports PDF, Slides, Audio &amp; Video
                        </div>
                    </div>

                    {/* Bento Card 3 */}
                    <div className="md:col-span-5 bw-card p-7 flex flex-col justify-between space-y-6">
                        <div className="space-y-3">
                            <div className="w-10 h-10 rounded-xl bg-sky-500/12 text-sky-500 dark:text-sky-400 flex items-center justify-center">
                                <span className="material-symbols-outlined text-[20px]">style</span>
                            </div>
                            <h3 className="text-xl font-bold text-on-surface">
                                3D Active Recall Flashcards
                            </h3>
                            <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                                Interactive spaced-repetition decks calibrated with Hard, Good, and Easy intervals so high-yield concepts stick before finals.
                            </p>
                        </div>
                        <div className="pt-4 border-t border-border-subtle text-[11px] font-mono text-on-surface-variant">
                            Spaced Repetition Intervals
                        </div>
                    </div>

                    {/* Large Bento Card 4 */}
                    <div className="md:col-span-7 bw-card p-7 flex flex-col justify-between space-y-6">
                        <div className="space-y-3">
                            <div className="w-10 h-10 rounded-xl bg-amber-500/12 text-amber-500 dark:text-amber-300 flex items-center justify-center">
                                <span className="material-symbols-outlined text-[20px]">assignment_turned_in</span>
                            </div>
                            <h3 className="text-xl font-bold text-on-surface">
                                Adaptive Quizzes &amp; Classroom Sync
                            </h3>
                            <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                                Generate practice quizzes with step-by-step rationales from your syllabus, and keep courses and assignment deadlines synced from Google Classroom.
                            </p>
                        </div>
                        <div className="pt-4 border-t border-border-subtle flex flex-wrap items-center gap-4 text-[11px] font-mono text-on-surface-variant">
                            <span>Instant Rationale</span>
                            <span>•</span>
                            <span>Google Classroom OAuth</span>
                            <span>•</span>
                            <span>Deadline Tracking</span>
                        </div>
                    </div>
                </div>
            </section>

            {/* 3. HOW IT WORKS */}
            <section id="how-it-works" className="py-20 px-6 md:px-12 max-w-6xl mx-auto w-full relative z-10 border-t border-border-subtle">
                <div className="text-center max-w-2xl mx-auto mb-14 space-y-3">
                    <span className="text-[11px] font-mono font-semibold uppercase tracking-widest text-violet-500 dark:text-violet-400">
                        3-Step Workflow
                    </span>
                    <h2 className="text-3xl sm:text-4xl font-bold text-on-surface tracking-tight">
                        From raw lecture to exam readiness
                    </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    <div className="bw-card p-7 space-y-4">
                        <div className="flex items-center justify-between">
                            <span className="text-2xl font-mono font-bold text-violet-400">01</span>
                            <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-1 rounded-full bg-surface-subtle text-on-surface-variant">
                                Ingest
                            </span>
                        </div>
                        <h3 className="text-base font-bold text-on-surface">Add your study material</h3>
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                            Connect Google Classroom or upload lecture PDFs, slides, and video recordings directly into your semester workspace.
                        </p>
                    </div>

                    <div className="bw-card p-7 space-y-4">
                        <div className="flex items-center justify-between">
                            <span className="text-2xl font-mono font-bold text-emerald-400">02</span>
                            <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-1 rounded-full bg-surface-subtle text-on-surface-variant">
                                Synthesize
                            </span>
                        </div>
                        <h3 className="text-base font-bold text-on-surface">Review notes &amp; ask questions</h3>
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                            Browse structured concept summaries, formulas, and definitions—and ask questions backed by source citations.
                        </p>
                    </div>

                    <div className="bw-card p-7 space-y-4">
                        <div className="flex items-center justify-between">
                            <span className="text-2xl font-mono font-bold text-amber-400">03</span>
                            <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-1 rounded-full bg-surface-subtle text-on-surface-variant">
                                Practice
                            </span>
                        </div>
                        <h3 className="text-base font-bold text-on-surface">Master with cards &amp; quizzes</h3>
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                            Reinforce recall with 3D flashcards and test yourself with adaptive practice quizzes before exams.
                        </p>
                    </div>
                </div>
            </section>

            {/* 4. INTERACTIVE WORKBENCH DEMO */}
            <section id="demo" className="py-20 px-6 md:px-12 max-w-6xl mx-auto w-full relative z-10 border-t border-border-subtle">
                <div className="text-center max-w-2xl mx-auto mb-10 space-y-3">
                    <span className="text-[11px] font-mono font-semibold uppercase tracking-widest text-violet-500 dark:text-violet-400">
                        Interactive Preview
                    </span>
                    <h2 className="text-3xl sm:text-4xl font-bold text-on-surface tracking-tight">
                        Try the study workbench
                    </h2>
                    <p className="text-xs sm:text-sm text-on-surface-variant">
                        Switch between sample courses and test notes, Q&amp;A citations, flashcards, and quizzes right here.
                    </p>
                </div>

                {/* Course Switcher Bar */}
                <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-2xl bg-surface-card border border-border-subtle mb-5">
                    <div className="flex items-center gap-3 flex-wrap">
                        <span className="text-[11px] font-mono uppercase tracking-wider text-on-surface-variant">Course:</span>
                        <div className="flex flex-wrap gap-2">
                            {DEMO_DOCUMENTS.map(doc => (
                                <button
                                    key={doc.id}
                                    type="button"
                                    onClick={() => handleSelectDocument(doc.id)}
                                    className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                                        selectedDocId === doc.id
                                            ? 'bg-gradient-to-r from-[#8942E5] to-[#AC6AFF] text-white'
                                            : 'bg-surface-subtle text-on-surface hover:bg-surface-hover'
                                    }`}
                                >
                                    <span className="material-symbols-outlined text-[14px]">
                                        {doc.id === 'cs201' ? 'terminal' : 'biotech'}
                                    </span>
                                    <span>{doc.courseCode}: {doc.courseName}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-medium text-on-surface-variant">
                        <span className="px-2.5 py-1 rounded-lg bg-surface-subtle text-[11px] font-mono">
                            {currentDoc.fileType}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/12 text-emerald-500 dark:text-emerald-400 font-semibold text-[11px] flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
                            {currentDoc.status}
                        </span>
                    </div>
                </div>

                {/* Interactive Demo Terminal Container */}
                <div className="bw-card rounded-2xl overflow-hidden shadow-xl">
                    {/* Step Navigation Bar */}
                    <div className="flex items-center overflow-x-auto border-b border-border-subtle bg-surface-subtle/50 px-4">
                        {[
                            { step: 1, label: '1. Document', icon: 'description' },
                            { step: 2, label: '2. Structured Notes', icon: 'auto_stories' },
                            { step: 3, label: '3. Grounded Q&A', icon: 'forum' },
                            { step: 4, label: '4. Flashcards', icon: 'style' },
                            { step: 5, label: '5. Practice Quiz', icon: 'assignment_turned_in' }
                        ].map(item => (
                            <button
                                key={item.step}
                                type="button"
                                onClick={() => setDemoStep(item.step)}
                                className={`px-4 py-3.5 text-xs font-semibold flex items-center gap-2 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                                    demoStep === item.step
                                        ? 'border-violet-500 text-violet-500 dark:text-violet-300 bg-surface-card'
                                        : 'border-transparent text-on-surface-variant hover:text-on-surface'
                                }`}
                            >
                                <span className="material-symbols-outlined text-[16px]">{item.icon}</span>
                                <span>{item.label}</span>
                            </button>
                        ))}
                    </div>

                    {/* Step Content */}
                    <div className="p-6 sm:p-8">
                        {/* 1. Ingested Document Preview */}
                        {demoStep === 1 && (
                            <div className="space-y-4">
                                <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
                                    <div>
                                        <h4 className="font-bold text-base text-on-surface">{currentDoc.title}</h4>
                                        <span className="text-xs text-on-surface-variant">{currentDoc.instructor} • {currentDoc.semester}</span>
                                    </div>
                                    <span className="text-xs font-mono text-on-surface-variant px-3 py-1 rounded-lg bg-surface-subtle">
                                        Decomposed in {currentDoc.ingestTime}
                                    </span>
                                </div>
                                <div className="p-5 rounded-xl bg-surface-subtle font-mono text-xs text-on-surface leading-relaxed max-h-80 overflow-y-auto whitespace-pre-line border border-border-subtle">
                                    {currentDoc.rawExcerpt}
                                </div>
                            </div>
                        )}

                        {/* 2. Structured Notes */}
                        {demoStep === 2 && (
                            <div className="space-y-6">
                                <div className="flex items-center justify-between flex-wrap gap-3 pb-3 border-b border-border-subtle">
                                    <div className="flex flex-wrap gap-2">
                                        {[
                                            { id: 'overview', label: 'Executive Summary' },
                                            { id: 'concepts', label: 'Key Concepts' },
                                            { id: 'formulas', label: 'Formulas & Invariants' },
                                            { id: 'terms', label: 'Terminologies' }
                                        ].map(tab => (
                                            <button
                                                key={tab.id}
                                                type="button"
                                                onClick={() => setNotesSubTab(tab.id)}
                                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                                    notesSubTab === tab.id
                                                        ? 'bg-violet-500/15 text-violet-500 dark:text-violet-300'
                                                        : 'text-on-surface-variant hover:text-on-surface'
                                                }`}
                                            >
                                                {tab.label}
                                            </button>
                                        ))}
                                    </div>
                                    <span className="text-xs text-on-surface-variant font-mono">Synthesized in {currentDoc.ingestTime}</span>
                                </div>

                                {notesSubTab === 'overview' && (
                                    <div className="space-y-4">
                                        <div className="p-5 rounded-xl bg-surface-subtle border border-border-subtle">
                                            <span className="text-[10px] font-mono uppercase tracking-wider text-on-surface-variant block mb-1">Executive Overview</span>
                                            <p className="text-xs sm:text-sm text-on-surface leading-relaxed">{currentDoc.summary.overview}</p>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            <div className="p-4 rounded-xl bg-surface-subtle">
                                                <span className="text-[10px] font-mono uppercase text-on-surface-variant block">Course</span>
                                                <span className="text-xs font-bold text-on-surface block mt-1">{currentDoc.courseCode}</span>
                                            </div>
                                            <div className="p-4 rounded-xl bg-surface-subtle">
                                                <span className="text-[10px] font-mono uppercase text-on-surface-variant block">Cognitive Yield</span>
                                                <span className="text-xs font-bold text-on-surface block mt-1">High Yield / Exam Critical</span>
                                            </div>
                                            <div className="p-4 rounded-xl bg-surface-subtle">
                                                <span className="text-[10px] font-mono uppercase text-on-surface-variant block">Grounding</span>
                                                <span className="text-xs font-bold text-emerald-500 dark:text-emerald-400 block mt-1">Ingest Validated</span>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {notesSubTab === 'concepts' && (
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        {currentDoc.summary.keyConcepts.map((c, i) => (
                                            <div key={i} className="p-4 rounded-xl bg-surface-subtle border border-border-subtle space-y-2">
                                                <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-violet-500 dark:text-violet-400">{c.tag}</span>
                                                <h5 className="font-bold text-xs text-on-surface">{c.title}</h5>
                                                <p className="text-xs text-on-surface-variant leading-relaxed">{c.desc}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {notesSubTab === 'formulas' && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {currentDoc.summary.formulas.map((f, i) => (
                                            <div key={i} className="p-4 rounded-xl bg-surface-subtle border border-border-subtle space-y-2">
                                                <h5 className="font-bold text-xs text-on-surface">{f.name}</h5>
                                                <div className="p-3 rounded-lg bg-surface-card border border-border-subtle font-mono text-xs font-semibold text-on-surface">
                                                    {f.equation}
                                                </div>
                                                <p className="text-[11px] text-on-surface-variant">{f.note}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {notesSubTab === 'terms' && (
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                        {currentDoc.summary.terminologies.map((t, i) => (
                                            <div key={i} className="p-4 rounded-xl bg-surface-subtle border border-border-subtle space-y-1">
                                                <h5 className="font-bold text-xs text-violet-500 dark:text-violet-300">{t.term}</h5>
                                                <p className="text-xs text-on-surface-variant leading-relaxed">{t.def}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* 3. Grounded Q&A */}
                        {demoStep === 3 && (
                            <div className="space-y-6">
                                <div className="space-y-2">
                                    <span className="text-[11px] font-mono uppercase tracking-wider text-on-surface-variant block">Select Sample Question or Ask Your Own:</span>
                                    <div className="flex flex-wrap gap-2">
                                        {currentDoc.qaPairs.map((qa, i) => (
                                            <button
                                                key={i}
                                                type="button"
                                                onClick={() => { setSelectedQIndex(i); setActiveAnswer(null); }}
                                                className={`px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer text-left ${
                                                    selectedQIndex === i && !activeAnswer
                                                        ? 'bg-gradient-to-r from-[#8942E5] to-[#AC6AFF] text-white'
                                                        : 'bg-surface-subtle text-on-surface hover:bg-surface-hover border border-border-subtle'
                                                }`}
                                            >
                                                {qa.question}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <form onSubmit={handleCustomQuestionSubmit} className="flex gap-2">
                                    <input
                                        type="text"
                                        placeholder={`Ask anything about ${currentDoc.courseCode}…`}
                                        value={customQuestion}
                                        onChange={(e) => setCustomQuestion(e.target.value)}
                                        className="flex-1 px-4 py-2.5 rounded-xl bg-surface-subtle border border-border-subtle text-xs text-on-surface placeholder:text-on-surface-variant outline-none focus:border-violet-500"
                                    />
                                    <button
                                        type="submit"
                                        disabled={isAnswering}
                                        className="btn-cobalt"
                                    >
                                        Ask Engine
                                    </button>
                                </form>

                                <div className="p-5 rounded-xl bg-surface-subtle border border-border-subtle space-y-3">
                                    <div className="flex items-center justify-between pb-2 border-b border-border-subtle gap-2">
                                        <h5 className="font-bold text-xs sm:text-sm text-on-surface flex items-center gap-2">
                                            <span className="material-symbols-outlined text-violet-400 text-[18px]">psychology</span>
                                            {currentQa.question}
                                        </h5>
                                        <span className="text-[10px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-500 dark:text-emerald-400 shrink-0">
                                            {currentQa.confidence}
                                        </span>
                                    </div>
                                    <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                                        {currentQa.answer}
                                    </p>
                                    <div className="pt-2 text-[11px] font-mono text-violet-500 dark:text-violet-400 flex items-center gap-1.5">
                                        <span className="material-symbols-outlined text-[14px]">link</span>
                                        <span>Citation: {currentQa.citation}</span>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* 4. 3D Flashcards */}
                        {demoStep === 4 && (
                            <div className="flex flex-col items-center max-w-md mx-auto space-y-6">
                                <div className="text-center">
                                    <span className="text-xs font-mono text-on-surface-variant font-medium">
                                        Card {cardIndex + 1} of {currentDoc.flashcards.length}
                                    </span>
                                </div>

                                <div
                                    onClick={() => setIsFlipped(!isFlipped)}
                                    className="w-full h-64 rounded-2xl p-6 border border-border-subtle bg-surface-subtle shadow-lg flex flex-col justify-between cursor-pointer transition-colors hover:border-violet-500/50"
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-violet-400">
                                            {currentFlashcard.badge}
                                        </span>
                                        <span className="text-[10px] text-on-surface-variant font-mono">
                                            {isFlipped ? 'Answer' : 'Question'}
                                        </span>
                                    </div>

                                    <div className="text-center my-auto">
                                        <p className="text-sm font-semibold text-on-surface leading-snug">
                                            {isFlipped ? currentFlashcard.back : currentFlashcard.front}
                                        </p>
                                    </div>

                                    <div className="pt-2 border-t border-border-subtle flex items-center justify-between text-[10px] text-on-surface-variant font-medium">
                                        <span>Click card to flip</span>
                                        <span className="text-emerald-500 dark:text-emerald-400 font-semibold">{currentFlashcard.interval}</span>
                                    </div>
                                </div>

                                <div className="flex items-center gap-3">
                                    <button
                                        type="button"
                                        disabled={cardIndex === 0}
                                        onClick={() => { setCardIndex(cardIndex - 1); setIsFlipped(false); }}
                                        className="px-4 py-2 rounded-xl text-xs font-semibold border border-border-subtle hover:bg-surface-subtle disabled:opacity-30 cursor-pointer"
                                    >
                                        Previous
                                    </button>
                                    <button
                                        type="button"
                                        disabled={cardIndex >= currentDoc.flashcards.length - 1}
                                        onClick={() => { setCardIndex(cardIndex + 1); setIsFlipped(false); }}
                                        className="btn-cobalt disabled:opacity-30"
                                    >
                                        Next Card
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* 5. Practice Quiz */}
                        {demoStep === 5 && (
                            <div className="max-w-xl mx-auto space-y-6">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-mono font-semibold uppercase tracking-wider text-violet-400">
                                        {currentDoc.quiz.difficulty} Level
                                    </span>
                                    <span className="text-xs text-on-surface-variant font-mono">
                                        Question 1 of 1
                                    </span>
                                </div>

                                <div className="space-y-4">
                                    <h4 className="font-bold text-sm sm:text-base text-on-surface leading-snug">
                                        {currentDoc.quiz.question}
                                    </h4>

                                    <div className="space-y-2">
                                        {currentDoc.quiz.options.map((opt, i) => {
                                            const isSelected = selectedQuizOption === i;
                                            const isCorrect = i === currentDoc.quiz.correctIndex;
                                            return (
                                                <button
                                                    key={i}
                                                    type="button"
                                                    onClick={() => setSelectedQuizOption(i)}
                                                    className={`w-full p-3.5 rounded-xl text-xs font-medium text-left transition-colors border cursor-pointer flex items-center justify-between ${
                                                        selectedQuizOption !== null
                                                            ? isCorrect
                                                                ? 'bg-emerald-500/15 border-emerald-500 text-emerald-600 dark:text-emerald-300'
                                                                : isSelected
                                                                    ? 'bg-rose-500/15 border-rose-500 text-rose-600 dark:text-rose-300'
                                                                    : 'bg-surface-subtle border-border-subtle text-on-surface-variant opacity-60'
                                                            : 'bg-surface-subtle border-border-subtle text-on-surface hover:border-violet-500/50'
                                                    }`}
                                                >
                                                    <span>{opt}</span>
                                                    {selectedQuizOption !== null && isCorrect && (
                                                        <span className="material-symbols-outlined text-emerald-500 text-[18px]">check_circle</span>
                                                    )}
                                                    {selectedQuizOption !== null && isSelected && !isCorrect && (
                                                        <span className="material-symbols-outlined text-rose-500 text-[18px]">cancel</span>
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {selectedQuizOption !== null && (
                                        <div className="p-4 rounded-xl bg-surface-subtle border border-border-subtle space-y-1">
                                            <span className="text-[10px] font-mono uppercase tracking-wider text-on-surface-variant block">
                                                Exam Rationale &amp; Proof
                                            </span>
                                            <p className="text-xs text-on-surface-variant leading-relaxed">
                                                {currentDoc.quiz.explanation}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Bottom Workbench Link */}
                    <div className="p-4 bg-surface-subtle/60 border-t border-border-subtle flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-on-surface-variant">
                        <span>Ready to upload your university course syllabi and lecture slides?</span>
                        <div className="flex items-center gap-3">
                            <Link to="/login" className="font-semibold text-on-surface hover:underline">
                                Sign In
                            </Link>
                            <Link to="/signup" className="btn-cobalt">
                                Create Free Student Account
                            </Link>
                        </div>
                    </div>
                </div>
            </section>

            {/* 5. FINAL CALL TO ACTION */}
            <section id="cta" className="py-20 px-6 md:px-12 max-w-4xl mx-auto w-full text-center relative z-10">
                <div className="bw-gradient-border rounded-2xl">
                    <div className="rounded-[15px] bg-surface-card p-10 md:p-14 space-y-6">
                        <span className="text-[11px] font-mono font-semibold uppercase tracking-widest text-violet-500 dark:text-violet-400">
                            Initialize Your Workspace
                        </span>
                        <h2 className="text-3xl sm:text-5xl font-bold tracking-tight text-on-surface">
                            Make your study time count.
                        </h2>
                        <p className="text-xs sm:text-sm text-on-surface-variant max-w-md mx-auto">
                            Bring your course material together and build a calmer, more effective study routine with StudyMate.
                        </p>
                        <div className="flex items-center justify-center gap-3 pt-2">
                            <Link
                                to="/signup"
                                className="btn-cobalt px-7 py-3"
                            >
                                Get Started
                            </Link>
                            <Link
                                to="/login"
                                className="px-6 py-3 rounded-xl border border-border-subtle bg-surface-subtle hover:bg-surface-hover text-on-surface font-semibold text-xs uppercase tracking-wider transition-colors"
                            >
                                Sign In
                            </Link>
                        </div>
                    </div>
                </div>
            </section>

            {/* Footer */}
            <footer className="w-full py-8 px-6 md:px-12 border-t border-border-subtle flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-on-surface-variant font-medium relative z-10">
                <div className="flex items-center gap-2">
                    <span className="font-bold text-on-surface">StudyMate</span>
                    <span>•</span>
                    <span>Academic Intelligence System</span>
                </div>
                <div className="flex items-center gap-6">
                    <button type="button" onClick={() => scrollToSection('demo')} className="hover:text-on-surface transition-colors cursor-pointer">
                        Interactive Demo
                    </button>
                    <Link to="/login" className="hover:text-on-surface transition-colors">
                        Sign In
                    </Link>
                    <Link to="/signup" className="hover:text-on-surface transition-colors">
                        Create Account
                    </Link>
                    <span>© 2026 StudyMate</span>
                </div>
            </footer>
        </div>
    );
};

export default LandingPage;
