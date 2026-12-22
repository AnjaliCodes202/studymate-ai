// FE-10: this page used to render an invented coursework workspace. The list
// held four made-up assignments, one at `progress: 35` and one already "Graded:
// 98/100". The detail column described a specific assignment — "Neural Network
// Implementation", CS501 Module 4, due Oct 24 2023, 150 points, with a question
// worth 20 of them. The assistant column claimed the student "previously
// struggled with partial derivatives in Quiz 2" and offered two library items
// that do not exist.
//
// The register entry named the list and the progress value; the rest was found
// while fixing it and is the same defect, so it went too. A fabricated claim
// about a student's own past performance is the most misleading item here — it
// invites them to act on a result they never got.
//
// The same decision as FE-7 applies: there is no route that lists assignments
// (API-3), this page is mounted at `/assignments` with no id to fetch a single
// one with, and `progress` is never computed anywhere (PROG-1). So the honest
// state is to say the data is not available.

import { useState, useEffect, useRef, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import useSWR from 'swr';
import { getAssignments, getAssignment } from '../../../services/assignmentApi';
import { getSemesters } from '../../../services/semesterApi';
import { resolveUploadUrl } from '../../../services/apiConfig';
import { useSidebar } from '../../../shared/context/SidebarContext';
import AssignmentCard from '../components/AssignmentCard';
import ChatRoom from '../../lecture/components/chat/ChatRoom';

const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '—';

const ASSIGNMENT_QUICK_PROMPTS = [
    'Solve all assignment questions correctly',
    'Explain Q3 step-by-step',
    'Check MCQ answers',
];

const AssignmentWorkspace = () => {
    const location = useLocation();
    const { isCollapsed: isNavCollapsed } = useSidebar();
    const { data: semesters, isLoading: isSemestersLoading } = useSWR('semesters', getSemesters);

    const activeSemester = semesters?.find((s) => s.isActive) || semesters?.[0];

    const [selectedSemesterId, setSelectedSemesterId] = useState(
        location.state?.semesterId || null
    );
    const [isShelfOpen, setIsShelfOpen] = useState(false);
    const [paneMode, setPaneMode] = useState('split'); // 'split' | 'questions' | 'assistant'

    useEffect(() => {
        if (!selectedSemesterId && activeSemester?._id) {
            setSelectedSemesterId(activeSemester._id);
        }
    }, [activeSemester, selectedSemesterId]);

    const effectiveSemesterId = selectedSemesterId || activeSemester?._id;

    const {
        data: assignments,
        error,
        isLoading: isAssignmentsLoading,
        mutate: mutateAssignments,
    } = useSWR(
        effectiveSemesterId ? ['assignments', effectiveSemesterId] : 'assignments',
        () => getAssignments(effectiveSemesterId)
    );

    const [selectedId, setSelectedId] = useState(location.state?.selectedId || null);
    const [extractingId, setExtractingId] = useState(null);
    const requestedExtractIdsRef = useRef(new Set());

    useEffect(() => {
        if (location.state?.selectedId) {
            setSelectedId(location.state.selectedId);
        }
    }, [location.state?.selectedId]);

    const filterSubjectId = location.state?.subjectId;
    const safeAssignments = useMemo(() => {
        const list = assignments || [];
        if (filterSubjectId) {
            return list.filter(
                (a) => String(a.subjectId?._id || a.subjectId) === String(filterSubjectId)
            );
        }
        if (effectiveSemesterId) {
            return list.filter((a) => {
                const semId = a.subjectId?.semesterId || a.subjectId?.semester;
                return !semId || String(semId) === String(effectiveSemesterId);
            });
        }
        return list;
    }, [assignments, filterSubjectId, effectiveSemesterId]);

    useEffect(() => {
        if (safeAssignments.length > 0) {
            if (!selectedId || !safeAssignments.some((a) => a._id === selectedId)) {
                setSelectedId(safeAssignments[0]._id);
            }
        } else {
            setSelectedId(null);
        }
    }, [safeAssignments, selectedId]);

    const selectedAssignment = safeAssignments.find((a) => a._id === selectedId);
    const isLoading = isAssignmentsLoading || isSemestersLoading;
    const currentSemesterObj = semesters?.find((s) => s._id === effectiveSemesterId);

    // Automatically parse the opened assignment's PDF & extract images on demand if not yet checked.
    useEffect(() => {
        const targetId = selectedAssignment?._id;
        if (!targetId) return;
        const alreadyHasContent =
            selectedAssignment.status === 'parsed' &&
            (Boolean(selectedAssignment.extractedText) || selectedAssignment.questions?.length > 0) &&
            Boolean(selectedAssignment.extractionMetadata?.imagesChecked) &&
            selectedAssignment.extractionMetadata?.parserVersion === '1.5';
        if (alreadyHasContent || !selectedAssignment.fileUrl) {
            setExtractingId((cur) => (cur === targetId ? null : cur));
            return;
        }
        if (requestedExtractIdsRef.current.has(targetId)) return;

        requestedExtractIdsRef.current.add(targetId);
        let active = true;
        setExtractingId(targetId);

        getAssignment(targetId)
            .then((res) => {
                if (!active || !res?.success || !res?.data) return;
                mutateAssignments(
                    (prev) =>
                        (prev || []).map((item) =>
                            item._id === res.data._id
                                ? { ...item, ...res.data, subjectId: item.subjectId || res.data.subjectId }
                                : item
                        ),
                    false
                );
            })
            .catch((err) => {
                console.error('Failed to extract assignment PDF details:', err);
            })
            .finally(() => {
                setExtractingId((cur) => (cur === targetId ? null : cur));
            });

        return () => {
            active = false;
        };
    }, [
        selectedAssignment?._id,
        selectedAssignment?.status,
        selectedAssignment?.extractedText,
        selectedAssignment?.questions?.length,
        selectedAssignment?.fileUrl,
        selectedAssignment?.extractionMetadata?.imagesChecked,
        selectedAssignment?.extractionMetadata?.parserVersion,
        mutateAssignments,
    ]);

    const renderAssignmentList = (closeOnPick = false) => (
        <div className="flex-1 overflow-y-auto custom-scrollbar pr-1 space-y-2.5 pb-4">
            {isLoading ? (
                <div className="anime-hud-card p-6 text-center">
                    <div className="animate-spin rounded-full h-5 w-5 border-2 border-rose-500 border-t-transparent mx-auto"></div>
                    <p className="text-xs text-on-surface-variant mt-2 font-medium">Loading…</p>
                </div>
            ) : error ? (
                <div className="anime-hud-card p-6 text-center border-rose-500/40">
                    <p className="text-xs text-rose-500 font-medium">Could not load assignments.</p>
                </div>
            ) : safeAssignments.length === 0 ? (
                <div className="anime-hud-card p-6 text-center">
                    <span className="material-symbols-outlined text-rose-500 text-[32px]">assignment_late</span>
                    <p className="text-xs font-bold text-on-surface mt-2">No assignments found</p>
                    <p className="text-[11px] text-on-surface-variant mt-1 leading-relaxed">
                        Only assignments &amp; activities from your selected courses in Semester {currentSemesterObj?.number || ''} appear here.
                    </p>
                </div>
            ) : (
                safeAssignments.map((assignment) => (
                    <AssignmentCard
                        key={assignment._id}
                        title={assignment.title}
                        subjectName={assignment.subjectId?.name}
                        category={assignment.category || 'Assignment'}
                        date={formatDate(assignment.dueDate || assignment.createdAt)}
                        status={assignment.status || 'Pending'}
                        isActive={selectedId === assignment._id}
                        onClick={() => {
                            setSelectedId(assignment._id);
                            if (closeOnPick) setIsShelfOpen(false);
                        }}
                    />
                ))
            )}
        </div>
    );

    const fileLink = selectedAssignment?.localFileUrl || selectedAssignment?.fileUrl;

    return (
        <div className="flex flex-col h-[calc(100vh-108px)] min-h-[540px] gap-4 min-w-0 relative">
            {/* Compact Studio Header Bar */}
            <div className="anime-hud-card px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
                    <button
                        type="button"
                        onClick={() => setIsShelfOpen((prev) => !prev)}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                            isShelfOpen
                                ? 'bg-violet-500/15 border-violet-500/40 text-violet-600 dark:text-violet-300'
                                : 'bg-surface-subtle border-border-subtle text-on-surface hover:border-violet-500/40'
                        }`}
                        title="Toggle assignment list drawer"
                    >
                        <span className="material-symbols-outlined text-[16px]">
                            {isShelfOpen ? 'left_panel_close' : 'left_panel_open'}
                        </span>
                        <span>Assignments ({safeAssignments.length})</span>
                    </button>

                    {semesters && semesters.length > 1 && (
                        <div className="flex items-center gap-1.5 bg-surface-subtle border border-border-subtle rounded-xl px-2.5 py-1.5 shrink-0">
                            <span className="material-symbols-outlined text-[15px] text-rose-500">school</span>
                            <select
                                id="semester-filter-select"
                                value={effectiveSemesterId || ''}
                                onChange={(e) => setSelectedSemesterId(e.target.value)}
                                className="text-xs font-semibold bg-transparent text-on-surface focus:outline-none cursor-pointer"
                            >
                                {semesters.map((sem) => (
                                    <option key={sem._id} value={sem._id}>
                                        Sem {sem.number} {sem.isActive ? '• Active' : ''}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    {safeAssignments.length > 0 && (
                        <div className="flex items-center gap-1.5 bg-surface-subtle border border-border-subtle rounded-xl px-3 py-1.5 min-w-[180px] max-w-[340px] flex-1">
                            <span className="material-symbols-outlined text-[15px] text-blue-500 shrink-0">assignment</span>
                            <select
                                aria-label="Select assignment"
                                value={selectedId || ''}
                                onChange={(e) => setSelectedId(e.target.value)}
                                className="w-full min-w-0 text-xs font-semibold bg-transparent text-on-surface focus:outline-none cursor-pointer truncate"
                            >
                                {safeAssignments.map((a) => (
                                    <option key={a._id} value={a._id}>
                                        {a.title} {a.subjectId?.name ? `(${a.subjectId.name})` : ''}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                </div>

                {/* View Mode Switcher + Attachment Action */}
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <div className="inline-flex items-center p-1 rounded-xl bg-surface-subtle border border-border-subtle">
                        {[
                            { id: 'split', label: 'Split', icon: 'vertical_split' },
                            { id: 'questions', label: 'Questions', icon: 'quiz' },
                            { id: 'assistant', label: 'Assistant', icon: 'auto_awesome' },
                        ].map((mode) => (
                            <button
                                key={mode.id}
                                type="button"
                                onClick={() => setPaneMode(mode.id)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                                    paneMode === mode.id
                                        ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-xs'
                                        : 'text-on-surface-variant hover:text-on-surface'
                                }`}
                            >
                                <span className="material-symbols-outlined text-[14px]">{mode.icon}</span>
                                <span className="hidden sm:inline">{mode.label}</span>
                            </button>
                        ))}
                    </div>

                    {fileLink && (
                        <a
                            href={resolveUploadUrl(fileLink)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-300 text-xs font-semibold hover:bg-blue-500/15 transition-colors"
                        >
                            <span className="material-symbols-outlined text-[15px]">picture_as_pdf</span>
                            <span className="hidden md:inline">Open PDF</span>
                        </a>
                    )}
                </div>
            </div>

            {/* Main Studio Workspace */}
            <div className="flex-1 flex flex-col lg:flex-row gap-4 min-h-0 min-w-0 relative">
                {/* Collapsible Assignment Shelf: inline rail when main sidebar is collapsed on wide screens, overlay drawer otherwise */}
                {isShelfOpen && (
                    <>
                        <div
                            onClick={() => setIsShelfOpen(false)}
                            className={`fixed inset-0 bg-black/50 backdrop-blur-[1px] z-30 ${isNavCollapsed ? 'xl:hidden' : '2xl:hidden'}`}
                        />
                        <aside
                            className={`flex flex-col bg-surface-card border border-border-subtle rounded-2xl p-3.5 shadow-xl overflow-hidden ${
                                isNavCollapsed
                                    ? 'fixed top-20 bottom-4 left-4 w-[280px] z-40 xl:static xl:w-[270px] xl:shrink-0 xl:shadow-none'
                                    : 'fixed top-20 bottom-4 left-4 md:left-[276px] w-[280px] z-40 2xl:static 2xl:w-[270px] 2xl:shrink-0 2xl:shadow-none'
                            }`}
                        >
                            <div className="flex items-center justify-between pb-3 mb-3 border-b border-border-subtle shrink-0">
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-bold text-on-surface">All Assignments</span>
                                    {currentSemesterObj && (
                                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-500 border border-rose-500/25">
                                            Sem {currentSemesterObj.number}
                                        </span>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setIsShelfOpen(false)}
                                    className="p-1 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-subtle cursor-pointer"
                                    aria-label="Close assignments list"
                                >
                                    <span className="material-symbols-outlined text-[18px]">close</span>
                                </button>
                            </div>
                            {renderAssignmentList(true)}
                        </aside>
                    </>
                )}

                {/* Pane 1: Assignment Brief & Extracted Questions */}
                {paneMode !== 'assistant' && (
                    <section
                        className={`flex flex-col overflow-y-auto custom-scrollbar pr-1 min-w-0 ${
                            paneMode === 'questions' ? 'w-full' : 'w-full lg:w-[54%]'
                        }`}
                    >
                        {selectedAssignment ? (
                            <div className="anime-hud-card p-5 md:p-6 space-y-5">
                                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-border-subtle">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-[10px] uppercase font-bold tracking-wider bg-rose-500/10 border border-rose-500/25 px-2.5 py-0.5 rounded-md text-rose-500 dark:text-rose-400">
                                            {selectedAssignment.category || 'Assignment'}
                                        </span>
                                        {selectedAssignment.subjectId?.name && (
                                            <span className="text-[10px] font-semibold bg-violet-500/10 border border-violet-500/25 px-2.5 py-0.5 rounded-md text-violet-600 dark:text-violet-300">
                                                {selectedAssignment.subjectId.name}
                                            </span>
                                        )}
                                        <span className="text-[10px] text-on-surface-variant bg-surface-subtle border border-border-subtle px-2.5 py-0.5 rounded-md font-medium">
                                            Due: {formatDate(selectedAssignment.dueDate)}
                                        </span>
                                    </div>
                                    <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                                        {selectedAssignment.status || 'uploaded'}
                                    </span>
                                </div>

                                <div>
                                    <h3 className="text-xl md:text-2xl font-extrabold text-on-surface tracking-tight">
                                        {selectedAssignment.title}
                                    </h3>
                                    {selectedAssignment.instructions && (
                                        <p className="mt-2 text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                                            {selectedAssignment.instructions}
                                        </p>
                                    )}
                                </div>

                                {extractingId === selectedAssignment._id && (
                                    <div className="p-3.5 rounded-xl border border-blue-500/25 bg-blue-500/5 flex items-center gap-3 text-xs text-blue-500 font-medium">
                                        <span className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin shrink-0" />
                                        <span>Reading assignment PDF questions (including diagrams &amp; embedded images)…</span>
                                    </div>
                                )}

                                {selectedAssignment.questions && selectedAssignment.questions.length > 0 && (
                                    <div className="space-y-4 pt-4 border-t border-border-subtle">
                                        <h4 className="text-sm font-bold text-on-surface flex items-center gap-2">
                                            <span className="material-symbols-outlined text-lime-500 text-[18px]">quiz</span>
                                            Assignment Questions ({selectedAssignment.questions.length})
                                        </h4>
                                        <div className="space-y-3.5">
                                            {selectedAssignment.questions.map((q, idx) => (
                                                <div key={idx} className="p-4 rounded-xl border border-border-subtle bg-surface-subtle/80">
                                                    <div className="flex items-center justify-between mb-2.5">
                                                        <span className="text-xs font-bold text-blue-600 dark:text-blue-400 px-2.5 py-0.5 rounded-md bg-blue-500/10 border border-blue-500/20">
                                                            {q.questionNumber || `Q${idx + 1}`}
                                                        </span>
                                                        <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                                                            {q.type}
                                                        </span>
                                                    </div>
                                                    <div className="text-xs sm:text-sm text-on-surface whitespace-pre-line leading-relaxed font-sans">
                                                        {q.text}
                                                    </div>
                                                    {q.imageUrls && q.imageUrls.length > 0 && (
                                                        <div className="mt-3 space-y-2.5">
                                                            {q.imageUrls.map((imgUrl, imgIdx) => (
                                                                <a
                                                                    key={imgIdx}
                                                                    href={resolveUploadUrl(imgUrl)}
                                                                    target="_blank"
                                                                    rel="noreferrer"
                                                                    className="block rounded-xl border border-border-subtle bg-white/95 p-3 shadow-2xs hover:border-blue-500/50 transition-colors"
                                                                >
                                                                    <img
                                                                        src={resolveUploadUrl(imgUrl)}
                                                                        alt={`${q.questionNumber || `Question ${idx + 1}`} diagram`}
                                                                        className="max-w-full max-h-[260px] object-contain mx-auto rounded-lg"
                                                                        loading="lazy"
                                                                    />
                                                                </a>
                                                            ))}
                                                        </div>
                                                    )}
                                                    {q.mcqOptions && q.mcqOptions.length > 0 && (
                                                        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                            {q.mcqOptions.map((opt, oIdx) => (
                                                                <div key={oIdx} className="text-xs text-on-surface bg-surface-card p-2.5 rounded-lg border border-border-subtle font-medium">
                                                                    {opt}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {selectedAssignment.extractedText && (!selectedAssignment.questions || selectedAssignment.questions.length === 0) && (
                                    <div className="mt-4 space-y-2 pt-4 border-t border-border-subtle">
                                        <h4 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                                            Extracted Assignment PDF Content
                                        </h4>
                                        <pre className="p-4 rounded-xl border border-border-subtle bg-surface-subtle text-xs text-on-surface whitespace-pre-wrap font-sans leading-relaxed">
                                            {selectedAssignment.extractedText}
                                        </pre>
                                    </div>
                                )}

                                {selectedAssignment.extractedImages && selectedAssignment.extractedImages.length > 0 && (!selectedAssignment.questions || selectedAssignment.questions.length === 0) && (
                                    <div className="mt-4 space-y-3 pt-4 border-t border-border-subtle">
                                        <h4 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                                            Extracted Assignment Images ({selectedAssignment.extractedImages.length})
                                        </h4>
                                        <div className="space-y-3">
                                            {selectedAssignment.extractedImages.map((img, imgIdx) => (
                                                <a
                                                    key={imgIdx}
                                                    href={resolveUploadUrl(img.url)}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="block rounded-xl border border-border-subtle bg-white/95 p-3 shadow-2xs hover:border-blue-500/50 transition-colors"
                                                >
                                                    <img
                                                        src={resolveUploadUrl(img.url)}
                                                        alt={`Assignment figure ${imgIdx + 1}`}
                                                        className="max-w-full max-h-[260px] object-contain mx-auto rounded-lg"
                                                        loading="lazy"
                                                    />
                                                </a>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="anime-hud-card p-8 text-center h-full flex flex-col items-center justify-center">
                                <span className="material-symbols-outlined text-blue-500 text-[40px] mb-3">description</span>
                                <h3 className="text-lg font-bold text-on-surface">Assignment Details</h3>
                                <p className="text-xs text-on-surface-variant mt-1 font-medium">
                                    Use the Assignments selector above to pick an assignment.
                                </p>
                            </div>
                        )}
                    </section>
                )}

                {/* Pane 2: Assignment Study Assistant */}
                {paneMode !== 'questions' && (
                    <section
                        className={`flex flex-col min-h-[420px] min-w-0 ${
                            paneMode === 'assistant' ? 'w-full' : 'w-full lg:w-[46%]'
                        }`}
                    >
                        <div className="anime-hud-card flex flex-col overflow-hidden flex-1 h-full">
                            {selectedAssignment ? (
                                <ChatRoom
                                    lectureId={selectedAssignment._id}
                                    title="Assignment Assistant"
                                    hideBackButton={true}
                                    placeholder="Ask to solve all questions, explain steps, or verify answers..."
                                    quickPrompts={ASSIGNMENT_QUICK_PROMPTS}
                                />
                            ) : (
                                <div className="flex items-center justify-center p-6 h-full text-center">
                                    <p className="text-xs text-on-surface-variant font-medium">
                                        Study help is ready. Select an assignment to begin grounded Q&amp;A.
                                    </p>
                                </div>
                            )}
                        </div>
                    </section>
                )}
            </div>
        </div>
    );
};

export default AssignmentWorkspace;
