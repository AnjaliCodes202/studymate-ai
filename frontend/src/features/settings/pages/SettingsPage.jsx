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
        <div className="space-y-gutter">
            <section className="pb-4 border-b border-outline-variant">
                <h2 className="font-headline-lg text-headline-lg text-on-surface">Settings</h2>
                <p className="font-body-md text-body-md text-on-surface-variant mt-1">
                    Academic and integration preferences.
                </p>
            </section>

            <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-6 shadow-sm max-w-2xl">
                <div className="flex items-start justify-between gap-6">
                    <div className="flex gap-4">
                        <div className="w-12 h-12 bg-[#1FA463]/10 text-[#1FA463] rounded-xl flex items-center justify-center shrink-0">
                            <span className="material-symbols-outlined">school</span>
                        </div>
                        <div>
                            <h3 className="font-bold">Google Classroom</h3>
                            <p className="text-sm text-on-surface-variant mt-1">
                                Read-only access to your courses, coursework and announcements.
                            </p>
                        </div>
                    </div>

                    {!isLoading && (
                        <span className={`text-xs font-bold px-3 py-1 rounded-full shrink-0 ${status?.connected ? 'bg-primary/10 text-primary' : 'bg-surface-container text-on-surface-variant'}`}>
                            {status?.connected ? 'Connected' : 'Not connected'}
                        </span>
                    )}
                </div>

                {isLoading && (
                    <p className="text-sm text-on-surface-variant mt-6">Loading connection…</p>
                )}

                {!isLoading && status?.connected && (
                    <p className="text-sm text-on-surface-variant mt-6">
                        Connected as <span className="font-bold text-on-surface">{status.googleEmail}</span>
                    </p>
                )}

                {(error || syncError) && (
                    <div className="mt-6 flex items-start gap-3 border border-error/40 bg-error-container/10 text-error rounded-xl px-5 py-4 text-sm">
                        <span className="material-symbols-outlined text-[18px]">error</span>
                        <span>{error || syncError}</span>
                    </div>
                )}

                {isActive && (
                    <div className="mt-6">
                        <div className="flex justify-between text-xs text-on-surface-variant mb-2">
                            <span>{syncStatus?.stage?.replace(/_/g, ' ') || 'Syncing'}</span>
                            <span>{syncStatus?.progress ?? 0}%</span>
                        </div>
                        <div className="w-full h-2 bg-surface-container rounded-full overflow-hidden">
                            <div
                                className="h-full bg-primary transition-all duration-500"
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
                                    className="px-6 py-2.5 bg-primary text-white rounded-xl shadow-sm hover:bg-primary/90 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                    {isActive ? 'Syncing…' : isStarting ? 'Starting…' : 'Sync now'}
                                </button>
                                <button
                                    onClick={() => navigate('/connect-classroom')}
                                    className="px-6 py-2.5 border border-outline-variant rounded-xl hover:bg-surface-container-low transition-colors"
                                >
                                    Choose courses
                                </button>
                                <button
                                    onClick={handleDisconnect}
                                    disabled={isDisconnecting}
                                    className="px-6 py-2.5 border border-error/40 text-error rounded-xl hover:bg-error-container/10 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                    {isDisconnecting ? 'Disconnecting…' : 'Disconnect'}
                                </button>
                            </>
                        ) : (
                            <button
                                onClick={() => navigate('/google-classroom-sync')}
                                className="px-6 py-2.5 bg-primary text-white rounded-xl shadow-sm hover:bg-primary/90 transition-colors"
                            >
                                Connect Google Classroom
                            </button>
                        )}
                    </div>
                )}
            </section>

            {status?.connected && (
                <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-6 shadow-sm max-w-2xl">
                    <h3 className="font-bold">Sync history</h3>

                    {history.length === 0 ? (
                        <p className="text-sm text-on-surface-variant mt-4">
                            No syncs yet. Use “Sync now” to import your courses.
                        </p>
                    ) : (
                        <div className="mt-4 divide-y divide-outline-variant">
                            {history.map(run => (
                                <div key={run.syncRunId} className="py-3 flex items-start justify-between gap-4">
                                    <div className="min-w-0">
                                        <p className="text-sm font-bold">
                                            {SYNC_STATUS_LABELS[run.status] || run.status}
                                        </p>
                                        <p className="text-xs text-on-surface-variant mt-1">
                                            {run.counts?.coursesSynced ?? 0} courses ·{' '}
                                            {run.counts?.assignmentsSynced ?? 0} assignments ·{' '}
                                            {run.counts?.lecturesCreated ?? 0} materials
                                            {run.errorCount > 0 && ` · ${run.errorCount} error(s)`}
                                        </p>
                                    </div>
                                    <p className="text-xs text-on-surface-variant shrink-0">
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
