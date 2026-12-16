import { useEffect, useState, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getClassroomStatus, getClassroomCourses } from '../../../services/classroomApi';
import { getSemesters, createSemester } from '../../../services/semesterApi';
import { useClassroomSync } from '../../../shared/hooks/useClassroomSync';

const ERROR_MESSAGES = {
    access_denied: 'You declined access to Google Classroom. Nothing was imported.',
    missing_code_or_state: 'Google sent an incomplete response. Please try connecting again.',
    invalid_state: 'That connection link expired. Please start again.',
    state_mismatch: 'That connection link belongs to a different session. Please start again.',
    connect_failed: 'We could not complete the connection with Google. Please try again.'
};

/**
 * Attempts to detect a semester number (1-8) from course title or section.
 * Handles patterns like "DM-IV" (4), "CSE 3 Th" (3), "Sem 5", "6th Sem", etc.
 */
const detectSemester = (course) => {
    const text = `${course.name || ''} ${course.section || ''} ${course.descriptionHeading || ''}`.toUpperCase();

    // Check for explicit "SEM 4", "SEMESTER 4", "4TH SEM", etc.
    const explicitMatch = text.match(/(?:SEM(?:ESTER)?[\s_-]*([1-8])|([1-8])(?:ST|ND|RD|TH)?[\s_-]*SEM)/);
    if (explicitMatch) {
        return parseInt(explicitMatch[1] || explicitMatch[2], 10);
    }

    // Check Roman numerals common in curriculum (e.g. DM-IV -> 4, DAA-V -> 5)
    if (/\b(?:VIII|8TH)\b/.test(text)) return 8;
    if (/\b(?:VII|7TH)\b/.test(text)) return 7;
    if (/\b(?:VI|6TH)\b/.test(text)) return 6;
    if (/\b(?:V|5TH)\b/.test(text)) return 5;
    if (/\b(?:IV|4TH)\b/.test(text)) return 4;
    if (/\b(?:III|3RD)\b/.test(text)) return 3;
    if (/\b(?:II|2ND)\b/.test(text)) return 2;
    if (/\b(?:I|1ST)\b/.test(text)) return 1;

    // Check single digit after department / section (e.g. "CSE 3", "CS-4")
    const deptMatch = text.match(/\b(?:CSE|CS|IT|ECE|EE|ME|CE)[\s_-]*([1-8])\b/);
    if (deptMatch) {
        return parseInt(deptMatch[1], 10);
    }

    return null;
};

const ConnectClassroomPage = () => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { syncStatus, isStarting, isActive, error: syncError, startSync } = useClassroomSync();

    const [connection, setConnection] = useState(null);
    const [courses, setCourses] = useState([]);
    // Default to deselected per user request: user selects courses according to their semester
    const [selectedCourseIds, setSelectedCourseIds] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);

    // Semester state
    const [semesters, setSemesters] = useState([]);
    const [activeSemesterNumber, setActiveSemesterNumber] = useState(1);
    const [isSwitchingSemester, setIsSwitchingSemester] = useState(false);

    // Filtering & search
    const [searchQuery, setSearchQuery] = useState('');
    const [semesterFilter, setSemesterFilter] = useState('all'); // 'all' | 1..8

    const callbackResult = searchParams.get('classroom');
    const callbackReason = searchParams.get('reason');

    useEffect(() => {
        const load = async () => {
            try {
                // Load classroom status
                const status = await getClassroomStatus();
                setConnection(status);

                // Load user's semesters
                try {
                    const existingSemesters = await getSemesters();
                    if (existingSemesters && existingSemesters.length > 0) {
                        setSemesters(existingSemesters);
                        const currentActive = existingSemesters.find(s => s.isActive) || existingSemesters[0];
                        setActiveSemesterNumber(currentActive.number);
                    } else {
                        // Create default semester 1 if none exists so sync never fails with 409
                        const created = await createSemester(1);
                        setSemesters([created]);
                        setActiveSemesterNumber(1);
                    }
                } catch {
                    // Fallback default
                    setActiveSemesterNumber(1);
                }

                if (status.connected) {
                    const availableCourses = await getClassroomCourses();
                    setCourses(availableCourses);
                    // Start deselected as requested by the user
                    setSelectedCourseIds([]);
                }
            } catch (requestError) {
                setError(requestError.response?.data?.message || 'Could not read your Google Classroom connection.');
            } finally {
                setIsLoading(false);
            }
        };
        load();
    }, []);

    // Change target semester for import
    const handleSelectSemester = async (num) => {
        if (num === activeSemesterNumber && semesters.some(s => s.number === num && s.isActive)) {
            setSemesterFilter(num);
            return;
        }

        setIsSwitchingSemester(true);
        try {
            const updated = await createSemester(num);
            const all = await getSemesters();
            setSemesters(all.length ? all : [updated]);
            setActiveSemesterNumber(num);
            setSemesterFilter(num);
        } catch (semError) {
            setError(semError.response?.data?.message || 'Could not switch active semester.');
        } finally {
            setIsSwitchingSemester(false);
        }
    };

    const toggleCourse = (courseId) => {
        setSelectedCourseIds(previous => previous.includes(courseId)
            ? previous.filter(id => id !== courseId)
            : [...previous, courseId]);
    };

    // Filter courses based on search query and selected semester filter
    const filteredCourses = useMemo(() => {
        return courses.filter(course => {
            const detectedSem = detectSemester(course);

            // Filter by semester if tab selected
            if (semesterFilter !== 'all') {
                if (detectedSem !== null && detectedSem !== semesterFilter) {
                    return false;
                }
            }

            // Filter by search query
            if (searchQuery.trim()) {
                const query = searchQuery.toLowerCase().trim();
                const name = (course.name || '').toLowerCase();
                const section = (course.section || '').toLowerCase();
                const heading = (course.descriptionHeading || '').toLowerCase();
                return name.includes(query) || section.includes(query) || heading.includes(query);
            }

            return true;
        });
    }, [courses, semesterFilter, searchQuery]);

    // Select all currently visible / filtered courses
    const handleSelectAllFiltered = () => {
        const filteredIds = filteredCourses.map(c => c.id);
        setSelectedCourseIds(prev => Array.from(new Set([...prev, ...filteredIds])));
    };

    // Deselect all currently visible / filtered courses
    const handleDeselectAllFiltered = () => {
        const filteredIds = new Set(filteredCourses.map(c => c.id));
        setSelectedCourseIds(prev => prev.filter(id => !filteredIds.has(id)));
    };

    const handleImport = async () => {
        const started = await startSync(selectedCourseIds);
        if (started) {
            navigate('/dashboard');
        }
    };

    if (isLoading) {
        return (
            <div className="min-h-screen bg-bg-app flex flex-col items-center justify-center gap-4">
                <div className="animate-spin rounded-full h-10 w-10 border-2 border-violet-500 border-t-transparent"></div>
                <p className="text-on-surface-variant text-sm font-medium">Loading your Google Classroom courses…</p>
            </div>
        );
    }

    const callbackError = callbackResult === 'error'
        ? (ERROR_MESSAGES[callbackReason] || 'The Google connection did not complete. Please try again.')
        : null;
    const visibleError = callbackError || error || syncError;

    if (!connection?.connected) {
        return (
            <div className="min-h-screen bg-bg-app flex flex-col items-center justify-center px-6 py-20">
                <div className="w-full max-w-lg bw-card p-8 sm:p-10 text-center">
                    <div className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center bg-violet-500/10 text-violet-500 border border-violet-500/20">
                        <span className="material-symbols-outlined text-3xl">link_off</span>
                    </div>
                    <h1 className="text-2xl font-bold mt-6 text-on-surface">Not Connected Yet</h1>

                    {visibleError && (
                        <div className="mt-6 flex items-start gap-3 border border-rose-500/40 bg-rose-500/10 text-rose-400 rounded-xl px-5 py-4 text-xs text-left">
                            <span className="material-symbols-outlined text-[18px]">error</span>
                            <span>{visibleError}</span>
                        </div>
                    )}

                    <button
                        onClick={() => navigate('/google-classroom-sync')}
                        className="w-full mt-8 btn-cobalt py-3.5 text-sm"
                    >
                        Try Connecting Again
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-bg-app p-6 sm:p-10 pb-36">
            <div className="max-w-6xl mx-auto space-y-6">
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div>
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-mono font-semibold uppercase tracking-wider bg-violet-500/10 border border-violet-500/20 text-violet-600 dark:text-violet-300 mb-3">
                            <span className="material-symbols-outlined text-[14px]">school</span>
                            Course Selection
                        </div>
                        <h1 className="text-3xl sm:text-4xl font-bold text-on-surface tracking-tight">
                            {courses.length ? 'We Found Your Courses' : 'No Active Courses Found'}
                        </h1>
                        <p className="text-xs sm:text-sm text-on-surface-variant mt-2 font-medium">
                            Connected as <span className="font-bold text-on-surface">{connection.googleEmail}</span>
                        </p>
                    </div>

                    {/* Quick Selection Status */}
                    <div className="flex items-center gap-3">
                        <div className="px-4 py-2 rounded-xl bw-card text-xs font-semibold text-on-surface flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-violet-500"></span>
                            <span>Selected: <strong className="text-violet-500">{selectedCourseIds.length}</strong> of {courses.length}</span>
                        </div>
                    </div>
                </div>

                {/* Step 1: Target Semester Selector */}
                <div className="bw-card p-5 sm:p-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="material-symbols-outlined text-violet-500 text-[18px]">calendar_month</span>
                                <h2 className="text-sm font-bold text-on-surface">Target Semester for Import</h2>
                            </div>
                            <p className="text-xs text-on-surface-variant mt-0.5">
                                Select which semester these chosen courses belong to:
                            </p>
                        </div>
                        {isSwitchingSemester && (
                            <span className="text-[11px] font-semibold text-violet-400 animate-pulse">
                                Updating active semester…
                            </span>
                        )}
                    </div>

                    {/* Semester Number Buttons (1 to 8) */}
                    <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                        {[1, 2, 3, 4, 5, 6, 7, 8].map(num => {
                            const isCurrent = activeSemesterNumber === num;
                            return (
                                <button
                                    key={num}
                                    type="button"
                                    onClick={() => handleSelectSemester(num)}
                                    className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                                        isCurrent
                                            ? 'bg-gradient-to-r from-[#8942E5] to-[#AC6AFF] text-white shadow-md shadow-[#8942E5]/25'
                                            : 'bg-surface-subtle text-on-surface-variant hover:text-on-surface hover:bg-surface-hover border border-border-subtle'
                                    }`}
                                >
                                    <span>Sem {num}</span>
                                    {isCurrent && (
                                        <span className="text-[9px] uppercase tracking-wider font-semibold opacity-90">Active</span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Search & Filter Controls */}
                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                    {/* Search Input */}
                    <div className="relative flex-1 max-w-md">
                        <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]">
                            search
                        </span>
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Filter by course name or section (e.g. OS, DM-IV, CS-21)…"
                            className="w-full pl-10 pr-4 py-2.5 bg-surface-subtle border border-border-subtle rounded-xl text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-violet-500/60 transition-colors"
                        />
                        {searchQuery && (
                            <button
                                onClick={() => setSearchQuery('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
                            >
                                <span className="material-symbols-outlined text-[16px]">close</span>
                            </button>
                        )}
                    </div>

                    {/* Semester Filter Tabs & Bulk Select Actions */}
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
                        <button
                            type="button"
                            onClick={() => setSemesterFilter(semesterFilter === activeSemesterNumber ? 'all' : activeSemesterNumber)}
                            className={`px-3 py-2 rounded-xl text-xs font-semibold transition-all shrink-0 cursor-pointer flex items-center gap-1.5 ${
                                semesterFilter === activeSemesterNumber
                                    ? 'bg-violet-500/15 border border-violet-500/35 text-violet-600 dark:text-violet-300'
                                    : 'bg-surface-subtle text-on-surface-variant hover:text-on-surface border border-border-subtle'
                            }`}
                        >
                            <span className="material-symbols-outlined text-[15px]">filter_alt</span>
                            <span>Sem {activeSemesterNumber} Only</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setSemesterFilter('all')}
                            className={`px-3 py-2 rounded-xl text-xs font-semibold transition-all shrink-0 cursor-pointer ${
                                semesterFilter === 'all'
                                    ? 'bg-violet-500/15 border border-violet-500/35 text-violet-600 dark:text-violet-300'
                                    : 'bg-surface-subtle text-on-surface-variant hover:text-on-surface border border-border-subtle'
                            }`}
                        >
                            All ({courses.length})
                        </button>

                        <div className="h-5 w-[1px] bg-border-subtle mx-1"></div>

                        <button
                            type="button"
                            onClick={handleSelectAllFiltered}
                            className="px-3 py-2 rounded-xl text-xs font-semibold bg-surface-subtle hover:bg-surface-hover border border-border-subtle text-on-surface transition-all shrink-0 cursor-pointer flex items-center gap-1"
                            title="Select all currently visible courses"
                        >
                            <span className="material-symbols-outlined text-[15px]">done_all</span>
                            <span>Select All</span>
                        </button>

                        <button
                            type="button"
                            onClick={handleDeselectAllFiltered}
                            className="px-3 py-2 rounded-xl text-xs font-semibold bg-surface-subtle hover:bg-surface-hover border border-border-subtle text-on-surface-variant hover:text-on-surface transition-all shrink-0 cursor-pointer flex items-center gap-1"
                            title="Deselect all currently visible courses"
                        >
                            <span className="material-symbols-outlined text-[15px]">remove_done</span>
                            <span>Deselect</span>
                        </button>
                    </div>
                </div>

                {visibleError && (
                    <div className="max-w-2xl flex items-start gap-3 border border-rose-500/40 bg-rose-500/10 text-rose-400 rounded-xl px-5 py-4 text-xs">
                        <span className="material-symbols-outlined text-[18px]">error</span>
                        <span>{visibleError}</span>
                    </div>
                )}

                {isActive && (
                    <div className="max-w-2xl flex items-center gap-3 border border-border-subtle bg-surface-subtle rounded-xl px-5 py-4 text-xs font-medium text-on-surface">
                        <div className="animate-spin rounded-full h-4 w-4 border-2 border-violet-500 border-t-transparent"></div>
                        <span>Import in progress — {syncStatus?.progress ?? 0}% complete.</span>
                    </div>
                )}

                {/* Courses Grid */}
                {courses.length === 0 ? (
                    <div className="max-w-2xl bw-card p-10 text-center">
                        <span className="material-symbols-outlined text-4xl text-on-surface-variant">school</span>
                        <p className="mt-4 text-xs sm:text-sm text-on-surface-variant">
                            Google returned no active courses for this account. Join or activate a
                            course in Google Classroom, then come back and try again.
                        </p>
                    </div>
                ) : filteredCourses.length === 0 ? (
                    <div className="bw-card p-10 text-center">
                        <span className="material-symbols-outlined text-3xl text-on-surface-variant">filter_list_off</span>
                        <p className="mt-2 text-xs sm:text-sm font-semibold text-on-surface">No courses match this filter</p>
                        <p className="text-xs text-on-surface-variant mt-1">Try switching to &quot;All&quot; or clearing the search query.</p>
                        <button
                            type="button"
                            onClick={() => { setSearchQuery(''); setSemesterFilter('all'); }}
                            className="mt-4 px-4 py-1.5 rounded-xl text-xs font-semibold bg-violet-500/10 text-violet-400 border border-violet-500/20 hover:bg-violet-500/20 cursor-pointer"
                        >
                            Reset Filters
                        </button>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        {filteredCourses.map(course => {
                            const isSelected = selectedCourseIds.includes(course.id);
                            const detectedSem = detectSemester(course);

                            return (
                                <div
                                    key={course.id}
                                    onClick={() => toggleCourse(course.id)}
                                    className={`p-5 rounded-2xl transition-all duration-150 cursor-pointer flex flex-col justify-between border ${
                                        isSelected 
                                            ? 'border-violet-500 bg-violet-500/[0.08] shadow-sm' 
                                            : 'border-border-subtle bg-surface-card hover:border-violet-500/40 hover:bg-surface-subtle'
                                    }`}
                                >
                                    <div>
                                        <div className="flex justify-between items-start gap-2">
                                            <h3 className="font-semibold text-sm text-on-surface min-w-0 line-clamp-2 leading-snug" title={course.name}>
                                                {course.name}
                                            </h3>
                                            <span className={`material-symbols-outlined shrink-0 text-[20px] transition-transform ${
                                                isSelected ? 'text-violet-500 scale-110' : 'text-on-surface-variant'
                                            }`}>
                                                {isSelected ? 'check_circle' : 'radio_button_unchecked'}
                                            </span>
                                        </div>

                                        {course.section && (
                                            <p className="text-xs text-on-surface-variant mt-2 truncate font-medium">
                                                {course.section}
                                            </p>
                                        )}
                                    </div>

                                    {/* Badges footer */}
                                    <div className="mt-4 pt-3 border-t border-border-subtle/60 flex items-center justify-between gap-2">
                                        {detectedSem ? (
                                            <span className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md ${
                                                detectedSem === activeSemesterNumber
                                                    ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
                                                    : 'bg-surface-subtle text-on-surface-variant'
                                            }`}>
                                                Sem {detectedSem}
                                            </span>
                                        ) : (
                                            <span className="text-[10px] text-on-surface-variant font-medium">
                                                Course
                                            </span>
                                        )}

                                        {course.alreadyImported && (
                                            <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-500 font-semibold">
                                                Imported
                                            </span>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Bottom Sticky Action Bar */}
            <div className="fixed bottom-0 left-0 w-full p-4 sm:p-5 border-t border-border-subtle bg-surface-card/90 backdrop-blur-md flex flex-col sm:flex-row items-center justify-between gap-3 z-50">
                <div className="text-xs text-on-surface-variant text-center sm:text-left">
                    Importing <strong className="text-violet-500 font-bold">{selectedCourseIds.length}</strong> selected courses into <strong className="text-on-surface font-bold">Semester {activeSemesterNumber}</strong>
                </div>

                <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                    <button
                        onClick={() => navigate('/dashboard')}
                        className="flex-1 sm:flex-initial px-5 py-2.5 border border-border-subtle text-on-surface text-xs font-semibold rounded-xl hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                        Skip
                    </button>
                    <button
                        onClick={handleImport}
                        disabled={selectedCourseIds.length === 0 || isStarting || isActive}
                        className="flex-1 sm:flex-initial px-7 py-2.5 btn-cobalt disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {isStarting ? (
                            <>
                                <div className="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white border-t-transparent"></div>
                                <span>Starting Import…</span>
                            </>
                        ) : (
                            <>
                                <span className="material-symbols-outlined text-[16px]">download</span>
                                <span>Import Selected ({selectedCourseIds.length})</span>
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ConnectClassroomPage;
