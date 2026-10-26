import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getClassroomStatus, getClassroomCourses } from '../../../services/classroomApi';
import { useClassroomSync } from '../../../shared/hooks/useClassroomSync';

// The backend redirects here after Google consent with ?classroom=connected, or
// with ?classroom=error&reason=... when something went wrong. These are the
// reasons it can send; anything else falls back to the generic message.
const ERROR_MESSAGES = {
    access_denied: 'You declined access to Google Classroom. Nothing was imported.',
    missing_code_or_state: 'Google sent an incomplete response. Please try connecting again.',
    invalid_state: 'That connection link expired. Please start again.',
    state_mismatch: 'That connection link belongs to a different session. Please start again.',
    connect_failed: 'We could not complete the connection with Google. Please try again.'
};

const ConnectClassroomPage = () => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { syncStatus, isStarting, isActive, error: syncError, startSync } = useClassroomSync();

    const [connection, setConnection] = useState(null);
    const [courses, setCourses] = useState([]);
    const [selectedCourseIds, setSelectedCourseIds] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);

    const callbackResult = searchParams.get('classroom');
    const callbackReason = searchParams.get('reason');

    useEffect(() => {
        // The connection is confirmed by asking the backend, not by trusting the
        // query string, so a hand-typed ?classroom=connected proves nothing.
        const load = async () => {
            try {
                const status = await getClassroomStatus();
                setConnection(status);

                if (status.connected) {
                    const availableCourses = await getClassroomCourses();
                    setCourses(availableCourses);
                    // Default to everything selected: importing all courses is
                    // what almost everyone wants on first connect.
                    setSelectedCourseIds(availableCourses.map(course => course.id));
                }
            } catch (requestError) {
                setError(requestError.response?.data?.message || 'Could not read your Google Classroom connection.');
            } finally {
                setIsLoading(false);
            }
        };
        load();
    }, []);

    const toggleCourse = (courseId) => {
        setSelectedCourseIds(previous => previous.includes(courseId)
            ? previous.filter(id => id !== courseId)
            : [...previous, courseId]);
    };

    const handleImport = async () => {
        const started = await startSync(selectedCourseIds);
        if (started) {
            navigate('/dashboard');
        }
    };

    if (isLoading) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center gap-4">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
                <p className="text-on-surface-variant">Loading your Google Classroom courses…</p>
            </div>
        );
    }

    const callbackError = callbackResult === 'error'
        ? (ERROR_MESSAGES[callbackReason] || 'The Google connection did not complete. Please try again.')
        : null;
    const visibleError = callbackError || error || syncError;

    if (!connection?.connected) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center px-6 py-20">
                <div className="w-full max-w-lg bg-white border border-outline-variant rounded-3xl shadow-sm p-10 text-center">
                    <div className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center bg-surface-container text-on-surface-variant">
                        <span className="material-symbols-outlined text-3xl">link_off</span>
                    </div>
                    <h1 className="text-2xl font-bold mt-6">Not connected yet</h1>

                    {visibleError && (
                        <div className="mt-6 flex items-start gap-3 border border-error/40 bg-error-container/10 text-error rounded-xl px-5 py-4 text-sm text-left">
                            <span className="material-symbols-outlined text-[18px]">error</span>
                            <span>{visibleError}</span>
                        </div>
                    )}

                    <button
                        onClick={() => navigate('/google-classroom-sync')}
                        className="w-full mt-8 bg-primary text-white font-bold py-3 rounded-xl shadow-lg hover:bg-primary/90 transition-colors"
                    >
                        Try connecting again
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen p-10 pb-32">
            <h1 className="text-4xl font-bold mb-2">
                {courses.length ? 'We found your courses' : 'No active courses found'}
            </h1>
            <p className="text-on-surface-variant mb-4">
                Connected as <span className="font-bold text-on-surface">{connection.googleEmail}</span>
            </p>

            {visibleError && (
                <div className="mb-8 max-w-2xl flex items-start gap-3 border border-error/40 bg-error-container/10 text-error rounded-xl px-5 py-4 text-sm">
                    <span className="material-symbols-outlined text-[18px]">error</span>
                    <span>{visibleError}</span>
                </div>
            )}

            {isActive && (
                <div className="mb-8 max-w-2xl flex items-center gap-3 border border-outline-variant bg-surface-container-low rounded-xl px-5 py-4 text-sm">
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary"></div>
                    <span>Import in progress — {syncStatus?.progress ?? 0}% complete.</span>
                </div>
            )}

            {courses.length === 0 ? (
                <div className="max-w-2xl border border-outline-variant rounded-2xl p-10 text-center bg-white">
                    <span className="material-symbols-outlined text-4xl text-on-surface-variant">school</span>
                    <p className="mt-4 text-on-surface-variant">
                        Google returned no active courses for this account. Join or activate a
                        course in Google Classroom, then come back and try again.
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-4 gap-gutter">
                    {courses.map(course => {
                        const isSelected = selectedCourseIds.includes(course.id);
                        return (
                            <div
                                key={course.id}
                                onClick={() => toggleCourse(course.id)}
                                className={`p-6 border rounded-2xl bg-white shadow-sm hover:shadow-md transition-all cursor-pointer ${isSelected ? 'border-primary ring-2 ring-primary/20' : 'border-outline-variant opacity-75'}`}
                            >
                                <h3 className="font-bold flex justify-between items-start gap-2">
                                    <span className="min-w-0 truncate" title={course.name}>{course.name}</span>
                                    <span className={`material-symbols-outlined shrink-0 ${isSelected ? 'text-primary' : 'text-outline-variant'}`}>
                                        {isSelected ? 'check_circle' : 'radio_button_unchecked'}
                                    </span>
                                </h3>
                                {course.section && (
                                    <p className="text-xs text-on-surface-variant mt-2">{course.section}</p>
                                )}
                                {course.alreadyImported && (
                                    <p className="text-xs text-primary font-bold mt-3">Already imported</p>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            <div className="fixed bottom-0 left-0 w-full p-8 border-t bg-white flex justify-end gap-4 z-50">
                <button
                    onClick={() => navigate('/dashboard')}
                    className="px-8 py-3 border rounded-xl hover:bg-surface-container-low transition-colors"
                >
                    Skip
                </button>
                <button
                    onClick={handleImport}
                    disabled={selectedCourseIds.length === 0 || isStarting || isActive}
                    className="px-10 py-3 bg-primary text-white rounded-xl shadow-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {isStarting ? 'Starting…' : `Import & Finish (${selectedCourseIds.length})`}
                </button>
            </div>
        </div>
    );
};

export default ConnectClassroomPage;
