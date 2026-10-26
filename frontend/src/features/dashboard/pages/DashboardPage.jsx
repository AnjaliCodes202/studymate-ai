import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/context/useAuth';
import { useClassroomSync } from '../../../shared/hooks/useClassroomSync';
import DeadlineCalendar from '../components/DeadlineCalendar';

const DashboardPage = () => {
    const navigate = useNavigate();
    const { user } = useAuth();
    const { syncStatus, isActive } = useClassroomSync();

    return (
        <div className="space-y-6 animate-in fade-in duration-300">
            {/* Classroom sync active/error banners */}
            {isActive && (
                <div
                    onClick={() => navigate('/settings')}
                    className="flex items-center gap-4 border border-primary/30 bg-primary/10 rounded-2xl px-5 py-4 cursor-pointer hover:bg-primary/15 transition-all shadow-sm"
                >
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary shrink-0"></div>
                    <p className="text-sm min-w-0 flex-1 font-medium text-on-surface">
                        Importing from Google Classroom — {syncStatus?.progress ?? 0}% complete.
                    </p>
                    <span className="material-symbols-outlined text-primary">chevron_right</span>
                </div>
            )}

            {!isActive && syncStatus?.status === 'partial' && (
                <div
                    onClick={() => navigate('/settings')}
                    className="flex items-center gap-4 border border-rose-500/40 bg-rose-500/10 text-rose-500 rounded-2xl px-5 py-4 cursor-pointer hover:bg-rose-500/15 transition-all shadow-sm"
                >
                    <span className="material-symbols-outlined shrink-0 text-xl">error</span>
                    <p className="text-sm min-w-0 flex-1 font-medium">
                        The last Classroom sync finished with {syncStatus.errorCount} error(s).
                    </p>
                    <span className="material-symbols-outlined">chevron_right</span>
                </div>
            )}

            {/* Welcome Header & Quick Action Pills */}
            <section className="stagger-enter stagger-1 flex flex-col md:flex-row md:items-center justify-between gap-5 pb-6 border-b border-outline-variant/60 dark:border-white/10">
                <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-semibold">
                        <span className="material-symbols-outlined text-sm">auto_awesome</span>
                        <span>AI Autonomous Learning Platform</span>
                    </div>
                    <h2 className="font-headline-lg text-2xl md:text-3xl font-bold text-on-surface tracking-tight">
                        Good morning{user?.name ? `, ${user.name}` : ''} 👋
                    </h2>
                    <p className="font-body-md text-sm text-on-surface-variant">
                        Upload a lecture or connect Google Classroom to get started.
                    </p>
                </div>

                {/* Quick Action Liquid Pills */}
                <div className="flex flex-wrap items-center gap-2.5">
                    <button
                        type="button"
                        onClick={() => navigate('/videos')}
                        className="liquid-pill px-4 py-2.5 text-xs font-bold text-on-surface hover:text-primary flex items-center gap-2 cursor-pointer shadow-xs transition-all hover:scale-[1.02] active:scale-[0.98]"
                    >
                        <span className="material-symbols-outlined text-base text-primary">upload_file</span>
                        <span>Upload Lecture</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => navigate('/semester')}
                        className="liquid-pill px-4 py-2.5 text-xs font-bold text-on-surface hover:text-cyan-500 flex items-center gap-2 cursor-pointer shadow-xs transition-all hover:scale-[1.02] active:scale-[0.98]"
                    >
                        <span className="material-symbols-outlined text-base text-cyan-500">style</span>
                        <span>Practice Flashcards</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => navigate('/connect-classroom')}
                        className="liquid-pill liquid-pill-violet px-4 py-2.5 text-xs font-bold text-white flex items-center gap-2 cursor-pointer shadow-md transition-all hover:scale-[1.02] active:scale-[0.98]"
                    >
                        <span className="material-symbols-outlined text-base">hub</span>
                        <span>Sync Classroom</span>
                    </button>
                </div>
            </section>

            {/* Quick Metrics Bar: Streak, Courses, Sync, AI Mode (Liquid Glass Cards) */}
            <div className="stagger-enter stagger-2 grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div className="tactile-card p-4 rounded-2xl liquid-glass border border-outline-variant/60 dark:border-white/10 hover:border-primary/40 transition-all duration-200">
                    <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">Active Courses</span>
                        <div className="w-7 h-7 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                            <span className="material-symbols-outlined text-base">school</span>
                        </div>
                    </div>
                    <p className="text-xl font-black text-on-surface tracking-tight">Semester 1</p>
                    <p className="text-[10px] text-on-surface-variant mt-0.5">Enrolled</p>
                </div>

                <div className="tactile-card p-4 rounded-2xl liquid-glass border border-outline-variant/60 dark:border-white/10 hover:border-amber-400/40 transition-all duration-200">
                    <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">Study Streak</span>
                        <div className="w-7 h-7 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-500">
                            <span className="material-symbols-outlined text-base">local_fire_department</span>
                        </div>
                    </div>
                    <p className="text-xl font-black text-on-surface tracking-tight">{user?.streak || 1} Days</p>
                    <p className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold mt-0.5">Keep it up! 🔥</p>
                </div>

                <div className="tactile-card p-4 rounded-2xl liquid-glass border border-outline-variant/60 dark:border-white/10 hover:border-emerald-400/40 transition-all duration-200">
                    <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">Classroom Sync</span>
                        <div className="w-7 h-7 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-500">
                            <span className="material-symbols-outlined text-base">cloud_done</span>
                        </div>
                    </div>
                    <p className="text-xl font-black text-on-surface tracking-tight">
                        {user?.classroomConnected ? 'Connected' : 'Ready'}
                    </p>
                    <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">Auto-import active</p>
                </div>

                <div className="tactile-card p-4 rounded-2xl liquid-glass border border-outline-variant/60 dark:border-white/10 hover:border-cyan-400/40 transition-all duration-200">
                    <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">AI Tutor Mode</span>
                        <div className="w-7 h-7 rounded-xl bg-cyan-500/10 flex items-center justify-center text-cyan-400">
                            <span className="material-symbols-outlined text-base">psychology</span>
                        </div>
                    </div>
                    <p className="text-xl font-black text-on-surface tracking-tight">Active</p>
                    <p className="text-[10px] text-cyan-600 dark:text-cyan-400 font-semibold mt-0.5">Ready for Q&A</p>
                </div>
            </div>

            {/* Main Grid: Study Progress & Deadline Calendar */}
            <div className="stagger-enter stagger-3 grid grid-cols-12 gap-6">
                {/* Study Progress Card */}
                <div className="tactile-card col-span-12 lg:col-span-7 xl:col-span-8 bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 shadow-sm text-center flex flex-col items-center justify-center min-h-[320px] relative overflow-hidden transition-all duration-200">
                    <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-3 border border-primary/20 shadow-xs">
                        <span className="material-symbols-outlined text-[30px]">insights</span>
                    </div>
                    <h3 className="font-headline-sm text-lg font-bold text-on-surface">Study progress</h3>
                    <p className="font-body-md text-sm text-on-surface-variant mt-1 max-w-sm">
                        Progress tracking is not available yet.
                    </p>
                    <p className="text-xs text-on-surface-variant/70 mt-2">
                        Complete quizzes and review flashcard decks to generate your mastery metrics.
                    </p>
                </div>

                {/* Deadlines Calendar Column */}
                <div className="col-span-12 lg:col-span-5 xl:col-span-4">
                    <DeadlineCalendar />
                </div>
            </div>

            {/* Subjects Overview */}
            <div className="stagger-enter stagger-4 tactile-card bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 shadow-sm text-center relative overflow-hidden transition-all duration-200">
                <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-3 mx-auto border border-primary/20 shadow-xs">
                    <span className="material-symbols-outlined text-[30px]">book_2</span>
                </div>
                <h3 className="font-headline-sm text-lg font-bold text-on-surface">Subjects</h3>
                <p className="font-body-md text-sm text-on-surface-variant mt-1 max-w-md mx-auto">
                    Your subjects are not available yet.
                </p>
                <div className="flex items-center justify-center gap-3 mt-5">
                    <button
                        onClick={() => navigate('/settings')}
                        className="px-5 py-2.5 border border-outline-variant rounded-xl text-xs font-bold hover:bg-surface-container-low transition-colors shadow-xs"
                    >
                        Go to settings
                    </button>
                    <button
                        onClick={() => navigate('/connect-classroom')}
                        className="liquid-pill liquid-pill-cyan px-5 py-2.5 rounded-xl text-xs font-bold text-slate-950 transition-all shadow-sm"
                    >
                        Connect Classroom
                    </button>
                </div>
            </div>
        </div>
    );
};

export default DashboardPage;
