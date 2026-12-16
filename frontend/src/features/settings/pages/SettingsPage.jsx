import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    getClassroomStatus,
    disconnectClassroom,
    getSyncHistory
} from '../../../services/classroomApi';
import { useClassroomSync } from '../../../shared/hooks/useClassroomSync';

const SYNC_STATUS_LABELS = {
    queued: 'Queued',
    running: 'Running',
    completed: 'Completed',
    partial: 'Completed with errors',
    failed: 'Failed'
};

const formatWhen = (value) => (value ? new Date(value).toLocaleString() : '—');

/**
 * Settings. For now this holds the one integration StudyMate has: Google
 * Classroom. It replaces the placeholder block that used to sit inline in
 * AppRoutes.jsx.
 */
const SettingsPage = () => {
    const navigate = useNavigate();

    const { syncStatus, isStarting, isActive, error: syncError, startSync } = useClassroomSync();

    const [status, setStatus] = useState(null);
    const [history, setHistory] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isDisconnecting, setIsDisconnecting] = useState(false);
    const [error, setError] = useState(null);

    const loadStatus = async () => {
        try {
            const connection = await getClassroomStatus();
            setStatus(connection);
            setHistory(connection.connected ? await getSyncHistory() : []);
            setError(null);
        } catch (requestError) {
            setError(
                requestError.response?.data?.message
                || 'Could not read your Google Classroom connection.'
            );
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        loadStatus();
    }, []);

    // Refresh the history once a running sync finishes.
    useEffect(() => {
        if (status?.connected && syncStatus && !isActive) {
            getSyncHistory().then(setHistory).catch(() => { /* history is non-critical */ });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isActive, syncStatus?.syncRunId]);

    const handleDisconnect = async () => {
        setIsDisconnecting(true);
        setError(null);
        try {
            await disconnectClassroom();
            await loadStatus();
        } catch (requestError) {
            setError(
                requestError.response?.data?.message
                || 'Could not disconnect Google Classroom. Please try again.'
            );
        } finally {
            setIsDisconnecting(false);
        }
    };

    return (
        <div className="space-y-6">
            <section className="pb-4 border-b border-border-subtle">
                <h2 className="text-2xl font-bold text-on-surface">Settings</h2>
                <p className="text-xs text-on-surface-variant mt-1 font-medium">
                    Academic workspace and integration preferences.
                </p>
            </section>

            <section className="anime-hud-card p-6 md:p-8 max-w-2xl">
                <div className="flex items-start justify-between gap-6">
                    <div className="flex gap-4">
                        <div className="w-12 h-12 bg-lime-500/10 text-lime-600 dark:text-lime-400 border border-lime-500/20 rounded-2xl flex items-center justify-center shrink-0">
                            <span className="material-symbols-outlined text-[24px]">school</span>
                        </div>
                        <div>
                            <h3 className="font-bold text-base text-on-surface">Google Classroom</h3>
                            <p className="text-xs text-on-surface-variant mt-1">
                                Read-only synchronization for courses, coursework, and lecture materials.
                            </p>
                        </div>
                    </div>

                    {!isLoading && (
                        <span className={`text-[10px] font-bold uppercase tracking-wider px-3 py-1 rounded-full shrink-0 border ${
                            status?.connected 
                                ? 'bg-lime-500/10 text-lime-600 dark:text-lime-400 border-lime-500/20' 
                                : 'bg-surface-subtle text-on-surface-variant border-border-subtle'
                        }`}>
                            {status?.connected ? 'Connected' : 'Not connected'}
                        </span>
                    )}
                </div>

                {isLoading && (
                    <p className="text-xs text-on-surface-variant mt-6 font-medium">Loading connection…</p>
                )}

                {!isLoading && status?.connected && (
                    <p className="text-xs text-on-surface-variant mt-6">
                        Connected as <span className="font-bold text-on-surface">{status.googleEmail}</span>
                    </p>
                )}

                {(error || syncError) && (
                    <div className="mt-6 flex items-start gap-3 border border-rose-500/40 bg-rose-500/10 text-rose-500 rounded-xl px-5 py-4 text-xs">
                        <span className="material-symbols-outlined text-[18px]">error</span>
                        <span>{error || syncError}</span>
                    </div>
                )}

                {isActive && (
                    <div className="mt-6">
                        <div className="flex justify-between text-xs text-on-surface-variant mb-2 font-medium">
                            <span>{syncStatus?.stage?.replace(/_/g, ' ') || 'Syncing'}</span>
                            <span className="font-bold text-rose-500">{syncStatus?.progress ?? 0}%</span>
                        </div>
                        <div className="w-full h-2 bg-surface-subtle rounded-full overflow-hidden border border-border-subtle">
                            <div
                                className="h-full bg-gradient-to-r from-rose-500 to-pink-600 transition-all duration-500"
                                style={{ width: `${syncStatus?.progress ?? 0}%` }}
                            ></div>
                        </div>
                    </div>
                )}

                {!isLoading && (
                    <div className="mt-6 flex flex-wrap gap-3">
                        {status?.connected ? (
                            <>
                                <button
                                    onClick={() => startSync()}
                                    disabled={isStarting || isActive}
                                    className="px-6 py-2.5 bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white rounded-xl shadow-md shadow-rose-500/20 text-xs font-bold transition-all disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    {isActive ? 'Syncing…' : isStarting ? 'Starting…' : 'Sync now'}
                                </button>
                                <button
                                    onClick={() => navigate('/connect-classroom')}
                                    className="px-6 py-2.5 border border-border-subtle text-on-surface rounded-xl hover:bg-surface-subtle text-xs font-semibold transition-colors cursor-pointer"
                                >
                                    Choose courses
                                </button>
                                <button
                                    onClick={handleDisconnect}
                                    disabled={isDisconnecting}
                                    className="px-6 py-2.5 border border-rose-500/30 text-rose-500 rounded-xl hover:bg-rose-500/10 text-xs font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    {isDisconnecting ? 'Disconnecting…' : 'Disconnect'}
                                </button>
                            </>
                        ) : (
                            <button
                                onClick={() => navigate('/google-classroom-sync')}
                                className="px-6 py-2.5 bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white rounded-xl shadow-md shadow-rose-500/20 text-xs font-bold transition-all cursor-pointer"
                            >
                                Connect Google Classroom
                            </button>
                        )}
                    </div>
                )}
            </section>

            {status?.connected && (
                <section className="anime-hud-card p-6 md:p-8 max-w-2xl">
                    <h3 className="font-bold text-sm text-on-surface">Sync History</h3>

                    {history.length === 0 ? (
                        <p className="text-xs text-on-surface-variant mt-4 font-medium">
                            No syncs yet. Use “Sync now” to import your courses.
                        </p>
                    ) : (
                        <div className="mt-4 divide-y divide-border-subtle">
                            {history.map(run => (
                                <div key={run.syncRunId} className="py-3 flex items-start justify-between gap-4">
                                    <div className="min-w-0">
                                        <p className="text-xs font-bold text-on-surface">
                                            {SYNC_STATUS_LABELS[run.status] || run.status}
                                        </p>
                                        <p className="text-[11px] text-on-surface-variant mt-1 font-medium">
                                            {run.counts?.coursesSynced ?? 0} courses ·{' '}
                                            {run.counts?.assignmentsSynced ?? 0} assignments ·{' '}
                                            {run.counts?.lecturesCreated ?? 0} materials
                                            {run.errorCount > 0 && ` · ${run.errorCount} error(s)`}
                                        </p>
                                    </div>
                                    <p className="text-[11px] text-on-surface-variant shrink-0 font-medium">
                                        {formatWhen(run.finishedAt || run.startedAt)}
                                    </p>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            )}
        </div>
    );
};

export default SettingsPage;
