import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTheme } from '../context/ThemeContext';

const WORKFLOW_STEPS = [
    {
        id: 'connect',
        step: '01',
        title: 'Connect Classroom',
        tag: 'Instant Sync',
        desc: 'One-click OAuth integration with Google Classroom imports all active course syllabi, assignments, and lecture materials automatically.',
        icon: 'hub',
        color: 'from-blue-500 to-cyan-400',
        badgeColor: 'bg-blue-500/10 text-blue-300 border-blue-500/30',
        mockup: {
            title: 'Google Classroom Synced',
            subtitle: '4 Courses • 28 Lectures detected',
            items: [
                { name: 'CS201: Data Structures & Algorithms', status: 'Live Sync', icon: 'school', date: 'Fall 2026' },
                { name: 'MATH302: Linear Algebra & Tensors', status: 'Updated 2h ago', icon: 'functions', date: 'Fall 2026' },
                { name: 'PHYS101: Quantum Mechanics Basics', status: 'Live Sync', icon: 'science', date: 'Fall 2026' }
            ]
        }
    },
    {
        id: 'select',
        step: '02',
        title: 'Select Lecture',
        tag: 'Multi-Modal Ingest',
        desc: 'Choose any recorded lecture, uploaded slide deck, syllabus PDF, or live document with zero manual transcript cleaning required.',
        icon: 'folder_open',
        color: 'from-cyan-400 to-teal-400',
        badgeColor: 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30',
        mockup: {
            title: 'Lecture Ingest Queue',
            subtitle: 'Audio, PDF, and Video Stream Support',
            items: [
                { name: 'Lecture 14: AVL Trees & Double Rotations.pdf', status: 'Selected', icon: 'description', date: '42 pages' },
                { name: 'Lecture 15: B-Trees & Disk Storage.mp4', status: 'Ready to Process', icon: 'video_file', date: '58 mins' },
                { name: 'Midterm Study Guide 2026.docx', status: 'Ready', icon: 'article', date: '18 pages' }
            ]
        }
    },
    {
        id: 'summary',
        step: '03',
        title: 'Generate Summary',
        tag: 'Deep Cognitive AI',
        desc: 'Multi-layer neural synthesis structures dense concepts into clean hierarchies, core formulas, key exam traps, and actionable insights.',
        icon: 'auto_awesome',
        color: 'from-violet-500 to-purple-400',
        badgeColor: 'bg-violet-500/10 text-violet-300 border-violet-500/30',
        mockup: {
            title: 'Deconstructed Executive Summary',
            subtitle: 'Synthesized in 1.4 seconds with zero hallucination',
            items: [
                { name: 'Core Law: Balance Factor (BF) must strictly fall in {-1, 0, +1}', status: 'Key Formula', icon: 'verified', date: 'High Priority' },
                { name: 'Four Rotation Cases: Single (LL/RR) & Double (LR/RL)', status: 'Exam Pattern', icon: 'psychology', date: '95% Probable' },
                { name: 'Guaranteed Lookup: Bounded at strict O(log n) worst-case', status: 'Complexity', icon: 'speed', date: 'Proof Included' }
            ]
        }
    },
    {
        id: 'quiz',
        step: '04',
        title: 'Create Quiz',
        tag: 'Adaptive Testing',
        desc: 'Simulate midterm exams with automatically generated multiple-choice and conceptual tests featuring detailed feedback on every answer.',
        icon: 'quiz',
        color: 'from-amber-400 to-orange-400',
        badgeColor: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
        mockup: {
            title: 'Midterm Simulation Quiz',
            subtitle: '10 Questions • Adaptive Difficulty',
            items: [
                { name: 'Q1: Which rotation fixes right-heavy insertion on left child?', status: 'Correct (+10 pts)', icon: 'check_circle', date: 'Double LR' },
                { name: 'Q2: What is the maximum height of an AVL tree with n nodes?', status: 'Answered', icon: 'timer', date: '1.44 log2(n)' },
                { name: 'Q3: Deletion rebalancing requires at most how many rotations?', status: 'In Progress', icon: 'pending', date: 'O(log n)' }
            ]
        }
    },
    {
        id: 'flashcards',
        step: '05',
        title: 'Revise with Flashcards',
        tag: 'Active Recall 3D',
        desc: 'Master definitions and formulas with tactile perspective-flipping 3D flashcards backed by spaced repetition intervals.',
        icon: 'style',
        color: 'from-emerald-400 to-teal-400',
        badgeColor: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
        mockup: {
            title: 'Spaced Repetition Deck',
            subtitle: '12 Active Recall Cards Due Today',
            items: [
                { name: 'Front: What is an AVL Tree Balance Factor?', status: 'Mastered', icon: 'style', date: 'Interval: 4 days' },
                { name: 'Back: Height(Left) - Height(Right) ∈ {-1, 0, 1}', status: 'Reviewing', icon: 'flip', date: 'Tap to flip' },
                { name: 'Front: Worst case time for AVL tree rotation?', status: 'Due Today', icon: 'alarm', date: 'Interval: 1 day' }
            ]
        }
    }
];

const LandingPage = () => {
    const navigate = useNavigate();
    const { isDark, toggleTheme } = useTheme();

    // Interactive Demo state right on landing page
    const [demoCardFlipped, setDemoCardFlipped] = useState(false);
    const [demoQuizSelected, setDemoQuizSelected] = useState(null);
    const [activeTab, setActiveTab] = useState('summary'); // 'summary' | 'flashcard' | 'quiz'

    // Interactive Storytelling 5-Step Workflow
    const [activeStep, setActiveStep] = useState(0);
    const [heroTransformationTab, setHeroTransformationTab] = useState(0); // 0: Summary, 1: Flashcards, 2: Quiz

    // Auto-advance hero transformation tabs softly if user is not hovering
    useEffect(() => {
        const interval = setInterval(() => {
            setHeroTransformationTab((prev) => (prev + 1) % 3);
        }, 5500);
        return () => clearInterval(interval);
    }, []);

    return (
        <div className="min-h-screen flex flex-col bg-[#07060c] text-[#f3effc] font-sans relative overflow-x-hidden selection:bg-primary selection:text-white">
            {/* Ambient Background Atmospheric Gradients & Cosmic Dust */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1200px] h-[650px] bg-gradient-to-b from-primary/30 via-violet-600/10 to-transparent blur-[160px] pointer-events-none" />
            <div className="absolute top-[800px] -left-40 w-[600px] h-[600px] bg-cyan-500/10 rounded-full blur-[160px] pointer-events-none" />
            <div className="absolute top-[1800px] -right-40 w-[700px] h-[700px] bg-amber-500/10 rounded-full blur-[170px] pointer-events-none" />
            <div className="absolute top-[2800px] left-1/4 w-[500px] h-[500px] bg-emerald-500/10 rounded-full blur-[160px] pointer-events-none" />

            {/* Navigation Bar */}
            <header className="w-full py-3.5 sm:py-4 px-4 sm:px-6 md:px-12 flex items-center justify-between sticky top-0 z-50 liquid-glass border-b border-white/[0.08] backdrop-blur-2xl">
                <div className="flex items-center gap-2.5 sm:gap-3 cursor-pointer shrink-0" onClick={() => navigate('/')}>
                    <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-primary via-violet-400 to-amber-300 p-[1.5px] shadow-lg shadow-primary/30">
                        <div className="w-full h-full bg-[#0d0b18] rounded-[14px] flex items-center justify-center">
                            <span className="material-symbols-outlined text-amber-300 text-lg">auto_awesome</span>
                        </div>
                    </div>
                    <span className="font-headline-sm font-black text-white text-base sm:text-lg tracking-tight">StudyMate AI</span>
                </div>

                <nav className="hidden md:flex items-center gap-8 text-xs font-semibold text-[#a4a0ba]">
                    <a href="#transformation-engine" className="hover:text-white transition-colors">AI Engine</a>
                    <a href="#how-it-works" className="hover:text-white transition-colors">5-Step Journey</a>
                    <a href="#interactive-demo" className="hover:text-white transition-colors">Live Demo</a>
                    <a href="#features" className="hover:text-white transition-colors">Toolkit</a>
                </nav>

                <div className="flex items-center gap-2 sm:gap-3">
                    <button
                        type="button"
                        onClick={toggleTheme}
                        aria-label="Toggle Theme"
                        className="p-1.5 sm:p-2 rounded-full hover:bg-white/10 text-on-surface-variant transition-colors"
                    >
                        <span className="material-symbols-outlined text-[18px]">
                            {isDark ? 'light_mode' : 'dark_mode'}
                        </span>
                    </button>

                    <Link
                        to="/login"
                        className="text-xs font-bold text-white/80 hover:text-white transition-colors px-2.5 sm:px-3 py-1.5"
                    >
                        Sign In
                    </Link>

                    <button
                        onClick={() => navigate('/signup')}
                        className="liquid-pill liquid-pill-amber px-4 sm:px-5 py-2 text-xs font-bold text-slate-950 shadow-md cursor-pointer whitespace-nowrap"
                    >
                        Get Started<span className="hidden sm:inline"> Free</span>
                    </button>
                </div>
            </header>

            {/* Hero Section */}
            <main className="flex-1 flex flex-col items-center justify-center pt-14 md:pt-20 pb-20 px-4 sm:px-6 relative z-10">
                <div className="max-w-5xl w-full flex flex-col items-center text-center">
                    
                    {/* Floating Status Pill */}
                    <div className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-white/[0.05] border border-white/10 backdrop-blur-xl mb-7 shadow-inner animate-in fade-in duration-700">
                        <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                        <span className="text-xs font-medium text-amber-200">Autonomous Academic Synthesis & Recall Engine</span>
                        <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30">
                            v2.5
                        </span>
                    </div>

                    {/* Headline */}
                    <h1 className="text-4xl sm:text-6xl md:text-7xl font-black tracking-tight leading-[1.08] text-white max-w-4xl mb-6">
                        From Raw Lecture to <br />
                        <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-violet-300 to-cyan-300">
                            Deep Academic Mastery.
                        </span>
                    </h1>

                    {/* Subheading */}
                    <p className="text-base sm:text-lg text-[#a4a0ba] max-w-2xl mb-10 leading-relaxed font-normal">
                        Seamlessly sync university lectures, decompose complex recordings into structured summaries, and reinforce retention with tactile 3D flashcards and AI midterm simulations.
                    </p>

                    {/* Action Buttons */}
                    <div className="flex flex-col sm:flex-row items-center gap-4 mb-16 w-full justify-center">
                        <button
                            onClick={() => navigate('/signup')}
                            className="w-full sm:w-auto liquid-pill liquid-pill-amber px-9 py-4 text-xs font-bold text-slate-950 uppercase tracking-wider flex items-center justify-center gap-3 shadow-2xl cursor-pointer hover:scale-[1.02] transition-transform"
                        >
                            <span>Launch Your Workspace</span>
                            <span className="material-symbols-outlined text-sm">arrow_forward</span>
                        </button>

                        <button
                            onClick={() => {
                                const el = document.getElementById('how-it-works');
                                el?.scrollIntoView({ behavior: 'smooth' });
                            }}
                            className="w-full sm:w-auto liquid-pill px-8 py-4 text-xs font-bold text-white hover:text-white flex items-center justify-center gap-2 cursor-pointer"
                        >
                            <span className="material-symbols-outlined text-[18px] text-cyan-300">explore</span>
                            <span>Explore 5-Step Workflow</span>
                        </button>
                    </div>

                    {/* Trust Banner */}
                    <div className="flex flex-wrap items-center justify-center gap-6 text-xs text-[#7c7893] mb-16">
                        <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-emerald-400 text-sm">check_circle</span>
                            <span>Google Classroom API Certified</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-cyan-400 text-sm">check_circle</span>
                            <span>Multi-Format: PDF, Slides, Audio & Video</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-amber-400 text-sm">check_circle</span>
                            <span>Zero Hallucination Retrieval</span>
                        </div>
                    </div>
                </div>

                {/* 1. HERO EXPERIENCE: Animated Transformation Engine Diagram */}
                <section id="transformation-engine" className="w-full max-w-5xl liquid-glass rounded-3xl p-6 sm:p-10 border border-white/[0.12] shadow-2xl relative mb-24 overflow-hidden">
                    {/* Top Specular Rim */}
                    <div className="absolute -top-px left-1/4 right-1/4 h-px bg-gradient-to-r from-transparent via-cyan-400/80 to-transparent" />
                    
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-8 border-b border-white/10">
                        <div>
                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/10 border border-violet-500/20 text-violet-300 text-[11px] font-bold uppercase tracking-wider mb-2">
                                <span className="material-symbols-outlined text-sm">auto_fix_high</span>
                                Neural Synthesis Engine
                            </div>
                            <h2 className="text-xl sm:text-2xl font-black text-white">How Raw Lecture Content Becomes Learning Gold</h2>
                        </div>

                        {/* Interactive Mode Selector */}
                        <div className="flex items-center gap-1.5 bg-white/[0.04] p-1.5 rounded-2xl border border-white/10">
                            {[
                                { label: 'Summary', icon: 'description', color: 'text-violet-300' },
                                { label: '3D Flashcards', icon: 'style', color: 'text-cyan-300' },
                                { label: 'Adaptive Quiz', icon: 'quiz', color: 'text-amber-300' }
                            ].map((tab, idx) => (
                                <button
                                    key={idx}
                                    type="button"
                                    onClick={() => setHeroTransformationTab(idx)}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                                        heroTransformationTab === idx
                                            ? 'bg-white/15 text-white shadow-md border border-white/20'
                                            : 'text-[#8f8aa7] hover:text-white'
                                    }`}
                                >
                                    <span className={`material-symbols-outlined text-sm ${tab.color}`}>{tab.icon}</span>
                                    <span>{tab.label}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Visual 3-Stage Transformation Stream */}
                    <div className="py-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                        {/* Stage 1: Raw Ingest Stream */}
                        <div className="lg:col-span-4 p-5 rounded-2xl bg-white/[0.03] border border-white/10 relative">
                            <div className="flex items-center justify-between mb-4">
                                <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-400 font-bold">Input Stream</span>
                                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                            </div>
                            <div className="p-3.5 rounded-xl bg-slate-950/60 border border-white/5 space-y-2">
                                <div className="flex items-center gap-2">
                                    <span className="material-symbols-outlined text-amber-300 text-base">video_file</span>
                                    <span className="text-xs font-bold text-white truncate">CS201_Lecture_14.mp4</span>
                                </div>
                                <div className="space-y-1">
                                    <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                                        <div className="h-full bg-gradient-to-r from-cyan-400 to-violet-500 rounded-full w-4/5 animate-pulse" />
                                    </div>
                                    <div className="flex justify-between text-[10px] text-[#8f8aa7]">
                                        <span>48.2 MB Ingested</span>
                                        <span>Audio Waveforms Parsed</span>
                                    </div>
                                </div>
                                <div className="pt-2 border-t border-white/5 text-[11px] text-[#a4a0ba] font-mono leading-relaxed line-clamp-3">
                                    "Today we examine balanced binary search trees, specifically AVL rotation invariants when insertions disrupt balance factor -1 or +1..."
                                </div>
                            </div>
                        </div>

                        {/* Central Neural Core Bridge */}
                        <div className="lg:col-span-4 flex flex-col items-center justify-center text-center px-4 py-2 relative">
                            <div className="relative w-24 h-24 flex items-center justify-center">
                                {/* Orbiting Rings */}
                                <div className="absolute inset-0 rounded-full border border-violet-500/30 animate-spin" style={{ animationDuration: '10s' }} />
                                <div className="absolute inset-2 rounded-full border-dashed border border-cyan-400/40 animate-spin" style={{ animationDirection: 'reverse', animationDuration: '7s' }} />
                                <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-primary via-violet-600 to-cyan-400 p-[1.5px] shadow-xl shadow-primary/40 flex items-center justify-center">
                                    <div className="w-full h-full bg-[#0e0c1a] rounded-[14px] flex items-center justify-center">
                                        <span className="material-symbols-outlined text-2xl text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-cyan-300 to-white">
                                            psychology
                                        </span>
                                    </div>
                                </div>
                            </div>
                            <h4 className="text-xs font-bold text-white mt-3">Synthesizing Concepts</h4>
                            <p className="text-[11px] text-[#8f8aa7] mt-1 max-w-[200px]">
                                Extracting hierarchical definitions, formulas & recall vectors
                            </p>
                            <div className="mt-3 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-400/10 text-cyan-300 border border-cyan-400/20 text-[10px] font-mono">
                                <span>Confidence: 99.4%</span>
                            </div>
                        </div>

                        {/* Stage 3: Synthesized Output (Dynamic by Tab) */}
                        <div className="lg:col-span-4 p-5 rounded-2xl bg-white/[0.03] border border-white/10 relative transition-all">
                            <div className="flex items-center justify-between mb-4">
                                <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300 font-bold">
                                    Target Artifact: {heroTransformationTab === 0 ? 'Summary' : heroTransformationTab === 1 ? '3D Flashcard' : 'Practice Quiz'}
                                </span>
                                <span className="material-symbols-outlined text-amber-300 text-sm">verified</span>
                            </div>

                            {heroTransformationTab === 0 && (
                                <div className="p-3.5 rounded-xl bg-violet-950/20 border border-violet-500/20 space-y-2 animate-in fade-in duration-300">
                                    <div className="flex items-center gap-2">
                                        <span className="material-symbols-outlined text-violet-400 text-base">summarize</span>
                                        <span className="text-xs font-bold text-white">Executive Tree Deconstruct</span>
                                    </div>
                                    <p className="text-[11px] text-[#d3cfe6] leading-relaxed">
                                        • Guaranteed O(log n) worst-case search lookup.<br />
                                        • Balance factor invariant: |h_L - h_R| ≤ 1.<br />
                                        • 4 rebalancing rotations (LL, RR, LR, RL).
                                    </p>
                                    <span className="text-[10px] font-mono text-violet-300 block pt-1">Parsed into 5 core points</span>
                                </div>
                            )}

                            {heroTransformationTab === 1 && (
                                <div className="p-3.5 rounded-xl bg-cyan-950/20 border border-cyan-500/20 space-y-2 animate-in fade-in duration-300">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-bold text-white">Active Recall Card #1</span>
                                        <span className="text-[10px] text-cyan-300 font-mono">3D Perspective</span>
                                    </div>
                                    <p className="text-xs font-bold text-cyan-200">
                                        "What condition triggers a double Left-Right (LR) rotation?"
                                    </p>
                                    <p className="text-[11px] text-[#a4a0ba] italic">
                                        Answer: An insertion into the right subtree of the left child.
                                    </p>
                                    <div className="flex gap-1.5 pt-1">
                                        <span className="px-2 py-0.5 rounded bg-white/10 text-[9px] text-white">Spaced Spacing: 3 Days</span>
                                    </div>
                                </div>
                            )}

                            {heroTransformationTab === 2 && (
                                <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/20 space-y-2 animate-in fade-in duration-300">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-bold text-white">Adaptive Exam Question</span>
                                        <span className="text-[10px] text-amber-300 font-mono">Exam Probability: 95%</span>
                                    </div>
                                    <p className="text-xs text-[#e5e0f5]">
                                        Can an AVL tree contain duplicate keys without violating invariants?
                                    </p>
                                    <div className="p-2 rounded-lg bg-emerald-500/20 border border-emerald-500/30 text-[11px] text-emerald-200 flex items-center gap-1.5">
                                        <span className="material-symbols-outlined text-xs">check</span>
                                        <span>Yes, using node counters or subtree rules</span>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </section>

                {/* 5. SCROLL STORYTELLING: 5-Step Learning Journey Workflow */}
                <section id="how-it-works" className="w-full max-w-5xl mb-28">
                    <div className="text-center mb-14">
                        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-cyan-400/10 border border-cyan-400/20 text-cyan-300 text-xs font-bold uppercase tracking-wider mb-3">
                            <span className="material-symbols-outlined text-sm">route</span>
                            End-to-End Workflow Story
                        </div>
                        <h2 className="text-3xl sm:text-4xl font-black text-white">
                            From Lecture Hall to Exam High Honors
                        </h2>
                        <p className="text-sm text-[#a4a0ba] mt-3 max-w-xl mx-auto">
                            Step through the 5 autonomous phases that turn dense lecture hours into effortless retention.
                        </p>
                    </div>

                    {/* Step Navigation Pill Strip */}
                    <div className="flex items-center justify-start md:justify-center gap-2 overflow-x-auto pb-4 mb-8 no-scrollbar">
                        {WORKFLOW_STEPS.map((step, idx) => {
                            const isActive = activeStep === idx;
                            return (
                                <button
                                    key={step.id}
                                    type="button"
                                    onClick={() => setActiveStep(idx)}
                                    className={`px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2.5 shrink-0 transition-all border ${
                                        isActive
                                            ? 'bg-white/15 border-white/30 text-white shadow-xl shadow-primary/20 scale-105'
                                            : 'bg-white/[0.03] border-white/5 text-[#8f8aa7] hover:text-white hover:border-white/15'
                                    }`}
                                >
                                    <span className={`w-5 h-5 rounded-full text-[10px] font-mono flex items-center justify-center ${
                                        isActive ? 'bg-primary text-white font-bold' : 'bg-white/10 text-slate-400'
                                    }`}>
                                        {step.step}
                                    </span>
                                    <span>{step.title}</span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Active Step Story Stage Card */}
                    <div className="liquid-glass rounded-3xl p-6 sm:p-10 border border-white/[0.12] shadow-2xl relative">
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
                            {/* Step Description */}
                            <div className="md:col-span-5 space-y-4">
                                <div className="flex items-center gap-2">
                                    <span className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${WORKFLOW_STEPS[activeStep].badgeColor}`}>
                                        {WORKFLOW_STEPS[activeStep].tag}
                                    </span>
                                    <span className="text-xs font-mono text-[#8f8aa7]">
                                        Phase {WORKFLOW_STEPS[activeStep].step} of 05
                                    </span>
                                </div>

                                <h3 className="text-2xl sm:text-3xl font-black text-white">
                                    {WORKFLOW_STEPS[activeStep].title}
                                </h3>

                                <p className="text-sm text-[#a4a0ba] leading-relaxed">
                                    {WORKFLOW_STEPS[activeStep].desc}
                                </p>

                                <div className="pt-2 flex items-center gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setActiveStep((prev) => (prev > 0 ? prev - 1 : WORKFLOW_STEPS.length - 1))}
                                        className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white border border-white/10 transition-colors"
                                        aria-label="Previous Step"
                                    >
                                        <span className="material-symbols-outlined text-sm">arrow_back</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setActiveStep((prev) => (prev < WORKFLOW_STEPS.length - 1 ? prev + 1 : 0))}
                                        className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-bold flex items-center gap-2 transition-colors"
                                    >
                                        <span>Next: {WORKFLOW_STEPS[(activeStep + 1) % WORKFLOW_STEPS.length].title}</span>
                                        <span className="material-symbols-outlined text-sm">arrow_forward</span>
                                    </button>
                                </div>
                            </div>

                            {/* Simulated Live Stage Canvas */}
                            <div className="md:col-span-7 bg-[#0b0914] rounded-2xl p-5 sm:p-6 border border-white/10 shadow-inner">
                                <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
                                    <div>
                                        <h4 className="text-xs font-bold text-white">{WORKFLOW_STEPS[activeStep].mockup.title}</h4>
                                        <p className="text-[10px] text-[#8f8aa7]">{WORKFLOW_STEPS[activeStep].mockup.subtitle}</p>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
                                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80" />
                                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
                                    </div>
                                </div>

                                <div className="space-y-2.5">
                                    {WORKFLOW_STEPS[activeStep].mockup.items.map((item, idx) => (
                                        <div
                                            key={idx}
                                            className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 hover:border-white/15 transition-all flex items-center justify-between group"
                                        >
                                            <div className="flex items-center gap-3">
                                                <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-amber-300 group-hover:bg-primary/20 transition-colors">
                                                    <span className="material-symbols-outlined text-base">{item.icon}</span>
                                                </div>
                                                <div>
                                                    <p className="text-xs font-semibold text-white group-hover:text-primary transition-colors">
                                                        {item.name}
                                                    </p>
                                                    <p className="text-[10px] text-[#8f8aa7]">{item.date}</p>
                                                </div>
                                            </div>
                                            <span className="px-2.5 py-1 rounded-full bg-white/[0.04] text-[10px] font-mono text-cyan-300 border border-white/5">
                                                {item.status}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Section: Interactive Live Product Showcase */}
                <div id="interactive-demo" className="w-full max-w-5xl liquid-glass rounded-3xl p-6 sm:p-10 border border-white/[0.12] shadow-2xl relative mb-28">
                    {/* Specular Top Rim Shine */}
                    <div className="absolute -top-px left-1/4 right-1/4 h-px bg-gradient-to-r from-transparent via-cyan-400/80 to-transparent" />

                    {/* Feature Tabs */}
                    <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-white/10 mb-8">
                        <div>
                            <span className="text-xs font-bold uppercase tracking-wider text-amber-400">Live Interactive Preview</span>
                            <h2 className="text-xl font-bold text-white">Experience AI Study Buddy in Action</h2>
                        </div>

                        <div className="flex items-center gap-2 bg-white/[0.04] p-1.5 rounded-full border border-white/10">
                            <button
                                type="button"
                                onClick={() => setActiveTab('summary')}
                                className={`px-4 py-2 rounded-full text-xs font-bold transition-all ${
                                    activeTab === 'summary'
                                        ? 'bg-primary text-white shadow-md'
                                        : 'text-[#a4a0ba] hover:text-white'
                                }`}
                            >
                                📝 Smart Summary
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('flashcard')}
                                className={`px-4 py-2 rounded-full text-xs font-bold transition-all ${
                                    activeTab === 'flashcard'
                                        ? 'bg-cyan-500 text-slate-950 font-black shadow-md'
                                        : 'text-[#a4a0ba] hover:text-white'
                                }`}
                            >
                                🎴 3D Flashcard
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('quiz')}
                                className={`px-4 py-2 rounded-full text-xs font-bold transition-all ${
                                    activeTab === 'quiz'
                                        ? 'bg-amber-400 text-slate-950 font-black shadow-md'
                                        : 'text-[#a4a0ba] hover:text-white'
                                }`}
                            >
                                🎯 Quiz Engine
                            </button>
                        </div>
                    </div>

                    {/* Interactive Tab Content */}
                    {activeTab === 'summary' && (
                        <div className="space-y-6 text-left animate-in fade-in duration-300">
                            <div className="flex items-center justify-between pb-4 border-b border-white/5">
                                <div className="flex items-center gap-3">
                                    <span className="px-2.5 py-1 rounded-lg bg-primary/20 text-primary border border-primary/30 text-[10px] font-bold uppercase">
                                        CS201 • Data Structures
                                    </span>
                                    <h3 className="text-base font-bold text-white">Lecture 14: Self-Balancing Binary Search Trees (AVL Trees)</h3>
                                </div>
                                <span className="text-[11px] text-[#8f8aa7]">Generated in 1.4s</span>
                            </div>

                            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/5 space-y-2">
                                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                                    <span className="material-symbols-outlined text-sm">lightbulb</span>
                                    Core Concept Overview
                                </h4>
                                <p className="text-xs text-[#d3cfe6] leading-relaxed">
                                    An AVL tree is a self-balancing binary search tree where the difference between the heights of left and right subtrees (the balance factor) cannot be more than 1 for all nodes. Rebalancing is performed through four rotation cases: Left-Left, Right-Right, Left-Right, and Right-Left.
                                </p>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/5">
                                    <span className="text-[10px] font-bold uppercase text-cyan-300">Key Formula</span>
                                    <p className="text-xs font-mono font-bold text-white mt-1">BF = Height(Left) - Height(Right)</p>
                                    <p className="text-[11px] text-[#8f8aa7] mt-0.5">Valid range: -1, 0, +1</p>
                                </div>
                                <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/5">
                                    <span className="text-[10px] font-bold uppercase text-violet-300">Search Time</span>
                                    <p className="text-xs font-mono font-bold text-white mt-1">O(log n) Guaranteed</p>
                                    <p className="text-[11px] text-[#8f8aa7] mt-0.5">Worst-case lookup is bounded</p>
                                </div>
                                <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/5">
                                    <span className="text-[10px] font-bold uppercase text-amber-300">Exam Probability</span>
                                    <p className="text-xs font-bold text-white mt-1">High (95%)</p>
                                    <p className="text-[11px] text-[#8f8aa7] mt-0.5">Rotation questions frequent</p>
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'flashcard' && (
                        <div className="flex flex-col items-center py-4 text-center animate-in fade-in duration-300">
                            <p className="text-xs text-[#a4a0ba] mb-4">
                                Click or tap the card to flip between Question and Answer (Live 3D Test):
                            </p>

                            <div
                                onClick={() => setDemoCardFlipped(!demoCardFlipped)}
                                className="w-full max-w-lg min-h-[230px] sm:min-h-[250px] sm:aspect-[16/9] perspective-1000 cursor-pointer select-none my-2"
                            >
                                <div className={`flashcard-inner relative w-full h-full rounded-3xl ${demoCardFlipped ? 'flashcard-flip' : ''}`}>
                                    {/* Front */}
                                    <div className="flashcard-face absolute inset-0 liquid-glass rounded-3xl p-8 flex flex-col justify-between items-center text-center border border-cyan-400/30 shadow-xl shadow-cyan-500/10">
                                        <div className="flex items-center justify-between w-full">
                                            <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-cyan-400/10 text-cyan-300 border border-cyan-400/20">
                                                Algorithms • Question
                                            </span>
                                            <span className="text-xs text-[#8f8aa7]">Card 1 of 12</span>
                                        </div>
                                        <p className="text-lg font-bold text-white max-w-md">
                                            What is the worst-case search complexity of a balanced AVL tree compared to a degenerate BST?
                                        </p>
                                        <span className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                                            <span className="material-symbols-outlined text-sm">touch_app</span>
                                            Click to reveal answer
                                        </span>
                                    </div>

                                    {/* Back */}
                                    <div className="flashcard-face flashcard-back absolute inset-0 liquid-glass rounded-3xl p-8 flex flex-col justify-between items-center text-center border border-amber-400/30 bg-[#151224] shadow-xl shadow-amber-500/10">
                                        <div className="flex items-center justify-between w-full">
                                            <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-400/10 text-amber-300 border border-amber-400/20">
                                                Verified Explanation
                                            </span>
                                            <span className="text-xs text-emerald-400 font-semibold">Active Recall</span>
                                        </div>
                                        <p className="text-base text-[#e5e0f5] max-w-md leading-relaxed">
                                            AVL tree guarantees <strong className="text-white font-mono">O(log n)</strong> worst-case due to balance factor constraints, whereas a degenerate BST degenerates into a linked list with <strong className="text-rose-400 font-mono">O(n)</strong> lookup.
                                        </p>
                                        <div className="flex items-center gap-3">
                                            <button className="px-4 py-1.5 rounded-full bg-rose-500/20 text-rose-300 text-xs font-bold border border-rose-500/30">Hard</button>
                                            <button className="px-4 py-1.5 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold border border-amber-500/30">Good</button>
                                            <button className="px-4 py-1.5 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold border border-emerald-500/30">Easy</button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'quiz' && (
                        <div className="space-y-6 text-left animate-in fade-in duration-300">
                            <div className="flex items-center justify-between pb-3 border-b border-white/5">
                                <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">Question 3 of 10</span>
                                <span className="text-xs text-slate-400 font-mono">Score: 2/2</span>
                            </div>

                            <p className="text-base font-bold text-white">
                                When a node is inserted into the right subtree of the right child causing an AVL tree imbalance, which rotation fixes it?
                            </p>

                            <div className="space-y-2.5">
                                {[
                                    { text: "Left-Right Double Rotation", correct: false },
                                    { text: "Single Left Rotation (LL)", correct: true },
                                    { text: "Single Right Rotation (RR)", correct: false },
                                    { text: "Right-Left Double Rotation", correct: false }
                                ].map((opt, idx) => {
                                    const isChosen = demoQuizSelected === idx;
                                    return (
                                        <button
                                            key={idx}
                                            type="button"
                                            onClick={() => setDemoQuizSelected(idx)}
                                            className={`w-full p-4 rounded-2xl text-left text-xs font-semibold transition-all border flex items-center justify-between ${
                                                isChosen
                                                    ? opt.correct
                                                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200'
                                                        : 'bg-rose-500/20 border-rose-500 text-rose-200'
                                                    : 'bg-white/[0.03] border-white/10 hover:border-white/20 text-white'
                                            }`}
                                        >
                                            <span>{String.fromCharCode(65 + idx)}. {opt.text}</span>
                                            {isChosen && (
                                                <span className="material-symbols-outlined text-sm">
                                                    {opt.correct ? 'check_circle' : 'cancel'}
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>

                            {demoQuizSelected !== null && (
                                <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-[#d3cfe6] flex items-center gap-2">
                                    <span className="material-symbols-outlined text-amber-300 text-base">info</span>
                                    <span>
                                        Single Left Rotation restores the balance factor across the pivot node with O(1) pointers update.
                                    </span>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Section: Main Features Grid */}
                <section id="features" className="w-full max-w-5xl mb-24">
                    <div className="text-center mb-16">
                        <span className="text-xs font-bold uppercase tracking-wider text-amber-400">Supercharged Toolkit</span>
                        <h2 className="text-3xl sm:text-4xl font-black text-white mt-2">Everything You Need for Academic Excellence</h2>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="liquid-glass rounded-2xl p-6 border border-white/5 hover:border-white/20 transition-all">
                            <span className="material-symbols-outlined text-amber-300 text-2xl mb-3">calendar_month</span>
                            <h4 className="text-sm font-bold text-white mb-1">Deadline Radar</h4>
                            <p className="text-xs text-[#a4a0ba]">Color-coded calendar highlighting assignments due in 2 days with hover previews.</p>
                        </div>

                        <div className="liquid-glass rounded-2xl p-6 border border-white/5 hover:border-white/20 transition-all">
                            <span className="material-symbols-outlined text-cyan-300 text-2xl mb-3">forum</span>
                            <h4 className="text-sm font-bold text-white mb-1">Assignment AI Tutor</h4>
                            <p className="text-xs text-[#a4a0ba]">Interactive chat assistant embedded in your assignment workspace to explain questions.</p>
                        </div>

                        <div className="liquid-glass rounded-2xl p-6 border border-white/5 hover:border-white/20 transition-all">
                            <span className="material-symbols-outlined text-violet-300 text-2xl mb-3">video_library</span>
                            <h4 className="text-sm font-bold text-white mb-1">Lecture Video AI</h4>
                            <p className="text-xs text-[#a4a0ba]">Transcribe, search moments, and ask questions across recorded lecture streams.</p>
                        </div>

                        <div className="liquid-glass rounded-2xl p-6 border border-white/5 hover:border-white/20 transition-all">
                            <span className="material-symbols-outlined text-emerald-300 text-2xl mb-3">dark_mode</span>
                            <h4 className="text-sm font-bold text-white mb-1">Bioluminescent Themes</h4>
                            <p className="text-xs text-[#a4a0ba]">Sleek deep indigo dark mode and refined light mode tailored for long study hours.</p>
                        </div>
                    </div>
                </section>

                {/* Final Call to Action */}
                <section className="w-full max-w-4xl liquid-glass rounded-3xl p-10 sm:p-14 border border-white/10 text-center relative overflow-hidden">
                    <div className="absolute inset-0 bg-gradient-to-r from-primary/10 via-amber-500/10 to-cyan-500/10 blur-xl pointer-events-none" />
                    <div className="relative z-10 space-y-6">
                        <span className="text-xs font-bold uppercase tracking-wider text-amber-300">Ready to Elevate Your GPA?</span>
                        <h2 className="text-3xl sm:text-5xl font-black text-white">Join the New Era of Autonomous Learning</h2>
                        <p className="text-sm text-[#a4a0ba] max-w-lg mx-auto">
                            Set up your free student account in 30 seconds. No credit card required.
                        </p>
                        <div className="pt-2">
                            <button
                                onClick={() => navigate('/signup')}
                                className="liquid-pill liquid-pill-amber px-10 py-4 text-xs font-bold text-slate-950 uppercase tracking-wider shadow-2xl cursor-pointer hover:scale-105"
                            >
                                Start Learning Now — It's Free
                            </button>
                        </div>
                    </div>
                </section>
            </main>

            {/* Footer */}
            <footer className="w-full py-8 px-6 md:px-12 border-t border-white/5 bg-[#050409] flex flex-col sm:flex-row items-center justify-between text-xs text-[#797591]">
                <div className="flex items-center gap-2 mb-4 sm:mb-0">
                    <span className="material-symbols-outlined text-amber-300 text-sm">auto_awesome</span>
                    <span className="font-bold text-white">StudyMate AI</span>
                    <span>• Built for Academic Excellence</span>
                </div>
                <div className="flex items-center gap-6">
                    <a href="#" className="hover:text-white transition-colors">Privacy</a>
                    <a href="#" className="hover:text-white transition-colors">Terms</a>
                    <a href="#" className="hover:text-white transition-colors">Google Classroom Integration</a>
                </div>
            </footer>
        </div>
    );
};

export default LandingPage;
