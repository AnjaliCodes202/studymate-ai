import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/context/useAuth';
import { useClassroomSync } from '../../../shared/hooks/useClassroomSync';
import DeadlineCalendar from '../components/DeadlineCalendar';

const DashboardPage = () => {
    const navigate = useNavigate();
    const { user } = useAuth();
    const { syncStatus, isActive } = useClassroomSync();

    return (
        <div className="space-y-8 animate-in fade-in duration-300">
            {/* Classroom sync active/error banners */}
            {isActive && (
                <div
                    onClick={() => navigate('/settings')}
                    className="flex items-center gap-4 border border-violet-500/30 bg-violet-500/10 rounded-2xl px-5 py-4 cursor-pointer hover:bg-violet-500/15 transition-colors"
                >
                    <div className="animate-spin rounded-full h-4 w-4 border-2 border-violet-500 border-t-transparent shrink-0"></div>
                    <p className="text-sm min-w-0 flex-1 font-semibold text-on-surface">
                        Importing from Google Classroom — {syncStatus?.progress ?? 0}% complete.
                    </p>
                    <span className="material-symbols-outlined text-violet-400">chevron_right</span>
                </div>
            )}

            {!isActive && syncStatus?.status === 'partial' && (
                <div
                    onClick={() => navigate('/settings')}
                    className="flex items-center gap-4 border border-rose-500/40 bg-rose-500/10 text-rose-400 rounded-2xl px-5 py-4 cursor-pointer hover:bg-rose-500/15 transition-colors"
                >
                    <span className="material-symbols-outlined shrink-0 text-xl">error</span>
                    <p className="text-sm min-w-0 flex-1 font-semibold">
                        The last Classroom sync finished with {syncStatus.errorCount} error(s).
                    </p>
                    <span className="material-symbols-outlined">chevron_right</span>
                </div>
            )}

            {/* Welcome Header & Quick Actions */}
            <section className="stagger-enter stagger-1 flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-border-subtle">
                <div className="space-y-2">
                    <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-violet-400" />
                        <span className="text-[11px] font-mono font-semibold tracking-wider uppercase text-violet-500 dark:text-violet-400">Academic Briefing</span>
                        <span className="text-on-surface-variant/40">•</span>
                        <span className="text-[11px] font-medium text-on-surface-variant">Active Term</span>
                    </div>
                    <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-on-surface tracking-tight">
                        Good morning{user?.name ? `, ${user.name}` : ''} 👋
                    </h2>
                    <p className="text-xs sm:text-sm text-on-surface-variant max-w-xl font-normal">
                        Upload a lecture recording, review active recall flashcards, or connect Google Classroom to synchronize your courses.
                    </p>
                </div>

                {/* Quick Action Controls */}
                <div className="flex flex-wrap items-center gap-2.5">
                    <button
                        type="button"
                        onClick={() => navigate('/videos')}
                        className="px-4 py-2.5 rounded-xl bg-surface-card border border-border-subtle hover:border-violet-500/40 hover:bg-surface-subtle text-xs font-semibold text-on-surface flex items-center gap-2 cursor-pointer transition-colors"
                    >
                        <span className="material-symbols-outlined text-[17px] text-violet-400">upload_file</span>
                        <span>Upload Lecture</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => navigate('/semester')}
                        className="px-4 py-2.5 rounded-xl bg-surface-card border border-border-subtle hover:border-violet-500/40 hover:bg-surface-subtle text-xs font-semibold text-on-surface flex items-center gap-2 cursor-pointer transition-colors"
                    >
                        <span className="material-symbols-outlined text-[17px] text-emerald-400">style</span>
                        <span>Flashcards</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => navigate('/connect-classroom')}
                        className="btn-cobalt text-xs"
                    >
                        <span className="material-symbols-outlined text-[17px]">hub</span>
                        <span>Sync Classroom</span>
                    </button>
                </div>
            </section>

            {/* Metrics Strip */}
            <div className="stagger-enter stagger-2 grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bw-card p-5">
                    <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-on-surface-variant block mb-1.5">
                        Active Courses
                    </span>
                    <p className="text-xl sm:text-2xl font-bold text-on-surface tracking-tight">Semester 1</p>
                    <p className="text-[11px] text-violet-500 dark:text-violet-400 font-medium mt-1">Enrolled &amp; Synchronized</p>
                </div>

                <div className="bw-card p-5">
                    <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-on-surface-variant block mb-1.5">
                        Study Streak
                    </span>
                    <p className="text-xl sm:text-2xl font-bold text-on-surface tracking-tight">{user?.streak || 1} Days</p>
                    <p className="text-[11px] text-amber-500 dark:text-amber-300 font-medium mt-1 flex items-center gap-1">
                        <span className="material-symbols-outlined text-[14px]">local_fire_department</span>
                        Active Daily Recall
                    </p>
                </div>

                <div className="bw-card p-5">
                    <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-on-surface-variant block mb-1.5">
                        Classroom Sync
                    </span>
                    <p className="text-xl sm:text-2xl font-bold text-on-surface tracking-tight">
                        {user?.classroomConnected ? 'Connected' : 'Ready'}
                    </p>
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-1 flex items-center gap-1">
                        <span className="material-symbols-outlined text-[14px]">check_circle</span>
                        {user?.classroomConnected ? 'Realtime Grounded' : 'Auto-import Ready'}
                    </p>
                </div>

                <div className="bw-card p-5">
                    <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-on-surface-variant block mb-1.5">
                        Cognitive Engine
                    </span>
                    <p className="text-xl sm:text-2xl font-bold text-on-surface tracking-tight">Online</p>
                    <p className="text-[11px] text-sky-500 dark:text-sky-400 font-medium mt-1">Zero Hallucinations</p>
                </div>
            </div>

            {/* Main Grid: Study Progress & Deadline Calendar */}
            <div className="stagger-enter stagger-3 grid grid-cols-12 gap-6">
                {/* Study Progress Card */}
                <div className="bw-card col-span-12 lg:col-span-7 xl:col-span-8 p-8 text-center flex flex-col items-center justify-center min-h-[320px]">
                    <div className="w-12 h-12 rounded-2xl bg-violet-500/10 text-violet-500 dark:text-violet-400 flex items-center justify-center mb-4">
                        <span className="material-symbols-outlined text-[24px]">insights</span>
                    </div>
                    <h3 className="text-lg font-bold text-on-surface">Study Progress</h3>
                    <p className="text-sm text-on-surface-variant mt-1.5 max-w-sm">
                        Progress tracking is not available yet.
                    </p>
                    <p className="text-xs text-on-surface-variant/80 mt-2 max-w-md">
                        Complete quizzes and review flashcard decks to generate your real-time cognitive metrics.
                    </p>
                </div>

                {/* Deadlines Calendar Column */}
                <div className="col-span-12 lg:col-span-5 xl:col-span-4">
                    <DeadlineCalendar />
                </div>
            </div>

            {/* Subjects Overview */}
            <div className="stagger-enter stagger-4 bw-card p-8 text-center">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-500 dark:text-emerald-400 flex items-center justify-center mb-4 mx-auto">
                    <span className="material-symbols-outlined text-[24px]">book_2</span>
                </div>
                <h3 className="text-lg font-bold text-on-surface">Subjects</h3>
                <p className="text-sm text-on-surface-variant mt-1.5 max-w-md mx-auto">
                    Your subjects are not available yet.
                </p>
                <div className="flex items-center justify-center gap-3 mt-6">
                    <button
                        onClick={() => navigate('/settings')}
                        className="px-5 py-2.5 border border-border-subtle rounded-xl text-xs font-semibold text-on-surface hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                        Go to settings
                    </button>
                    <button
                        onClick={() => navigate('/connect-classroom')}
                        className="btn-cobalt text-xs"
                    >
                        Connect Classroom
                    </button>
                </div>
            </div>
        </div>
    );
};

export default DashboardPage;
