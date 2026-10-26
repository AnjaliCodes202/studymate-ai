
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

import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import useSWR from 'swr';
import { getAssignments } from '../../../services/assignmentApi';
import { getSemesters } from '../../../services/semesterApi';
import { resolveUploadUrl } from '../../../services/apiConfig';
import AssignmentCard from '../components/AssignmentCard';
import ChatRoom from '../../lecture/components/chat/ChatRoom';

const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '—';

const AssignmentWorkspace = () => {
    const location = useLocation();
    const { data: semesters, isLoading: isSemestersLoading } = useSWR('semesters', getSemesters);
    
    const activeSemester = semesters?.find((s) => s.isActive) || semesters?.[0];
    
    const [selectedSemesterId, setSelectedSemesterId] = useState(
        location.state?.semesterId || null
    );

    // Initialize to active semester once semesters load
    useEffect(() => {
        if (!selectedSemesterId && activeSemester?._id) {
            setSelectedSemesterId(activeSemester._id);
        }
    }, [activeSemester, selectedSemesterId]);

    const effectiveSemesterId = selectedSemesterId || activeSemester?._id;

    // Fetch assignments scoped to the selected semester
    const { 
        data: assignments, 
        error, 
        isLoading: isAssignmentsLoading 
    } = useSWR(
        effectiveSemesterId ? ['assignments', effectiveSemesterId] : 'assignments',
        () => getAssignments(effectiveSemesterId)
    );

    const [selectedId, setSelectedId] = useState(location.state?.selectedId || null);

    // Update selectedId if location state changes
    useEffect(() => {
        if (location.state?.selectedId) {
            setSelectedId(location.state.selectedId);
        }
    }, [location.state?.selectedId]);

    const filterSubjectId = location.state?.subjectId;
    let safeAssignments = assignments || [];
    
    if (filterSubjectId) {
        safeAssignments = safeAssignments.filter(
            (a) => String(a.subjectId?._id || a.subjectId) === String(filterSubjectId)
        );
    } else if (effectiveSemesterId) {
        safeAssignments = safeAssignments.filter((a) => {
            const semId = a.subjectId?.semesterId || a.subjectId?.semester;
            return !semId || String(semId) === String(effectiveSemesterId);
        });
    }

    // Auto-select first assignment when list changes if none selected or previous is not present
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

    return (
        <div className="flex flex-col lg:flex-row h-[calc(100vh-100px)] gap-6">
            {/* Column 1: Assignments List */}
            <section className="w-full lg:w-[320px] flex flex-col shrink-0 overflow-hidden">
                <div className="flex flex-col gap-3 mb-5">
                    <div className="flex justify-between items-center">
                        <h2 className="font-headline-sm font-bold text-on-surface">Assignments</h2>
                        {currentSemesterObj && (
                            <span className="text-[11px] font-semibold tracking-wide uppercase px-2.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                                Semester {currentSemesterObj.number}
                            </span>
                        )}
                    </div>
                    
                    {semesters && semesters.length > 1 && (
                        <div className="flex items-center gap-2 bg-surface-container border border-outline-variant rounded-xl px-3 py-1.5 shadow-sm">
                            <span className="material-symbols-outlined text-[18px] text-on-surface-variant">school</span>
                            <div className="flex-1 min-w-0">
                                <select
                                    id="semester-filter-select"
                                    value={effectiveSemesterId || ''}
                                    onChange={(e) => {
                                        setSelectedSemesterId(e.target.value);
                                    }}
                                    className="w-full text-xs font-semibold bg-transparent text-on-surface focus:outline-none cursor-pointer"
                                >
                                    {semesters.map((sem) => (
                                        <option key={sem._id} value={sem._id}>
                                            Semester {sem.number} {sem.isActive ? '• Active' : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    )}
                </div>
                
                <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-3 pb-4">
                    {isLoading ? (
                        <div className="bg-white border border-outline-variant rounded-xl p-6 text-center shadow-sm">
                            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mx-auto"></div>
                            <p className="text-sm text-on-surface-variant mt-2">Loading...</p>
                        </div>
                    ) : error ? (
                        <div className="bg-white border border-error/40 rounded-xl p-6 text-center shadow-sm">
                            <p className="text-sm text-error">Could not load assignments.</p>
                        </div>
                    ) : safeAssignments.length === 0 ? (
                        <div className="bg-white border border-outline-variant rounded-xl p-6 text-center shadow-sm">
                            <span className="material-symbols-outlined text-on-surface-variant text-[36px]">assignment_late</span>
                            <p className="text-sm font-semibold text-on-surface mt-2">
                                No assignments found
                            </p>
                            <p className="text-xs text-on-surface-variant mt-1">
                                Only assignments & activities from your selected courses in Semester {currentSemesterObj?.number || ''} appear here.
                            </p>
                        </div>
                    ) : (
                        safeAssignments.map(assignment => (
                            <AssignmentCard
                                key={assignment._id}
                                title={assignment.title}
                                subjectName={assignment.subjectId?.name}
                                category={assignment.category || 'Assignment'}
                                date={formatDate(assignment.dueDate || assignment.createdAt)}
                                status={assignment.status || 'Pending'}
                                isActive={selectedId === assignment._id}
                                onClick={() => setSelectedId(assignment._id)}
                            />
                        ))
                    )}
                </div>
            </section>

            {/* Column 2: Details */}
            <section className="flex-1 flex flex-col overflow-y-auto custom-scrollbar pr-2 pb-4">
                {selectedAssignment ? (
                    <div className="bg-white border border-outline-variant rounded-xl p-8 shadow-sm">
                        <div className="mb-6 flex gap-2">
                            <span className="text-[11px] font-bold tracking-wider uppercase bg-surface-container px-2 py-1 rounded text-on-surface-variant">{selectedAssignment.category || 'Assignment'}</span>
                            <span className="text-[11px] font-bold text-on-surface-variant bg-surface-container px-2 py-1 rounded">Due: {formatDate(selectedAssignment.dueDate)}</span>
                        </div>
                        <h3 className="font-headline-lg font-bold mb-4">{selectedAssignment.title}</h3>
                        
                        <div className="prose prose-sm max-w-none text-on-surface-variant mb-6">
                            {selectedAssignment.instructions || 'No instructions provided.'}
                        </div>
                        
                        {selectedAssignment.questions && selectedAssignment.questions.length > 0 && (
                            <div className="mt-8 space-y-4">
                                <h4 className="font-headline-sm font-bold text-on-surface flex items-center gap-2">
                                    <span className="material-symbols-outlined text-primary text-[22px]">quiz</span>
                                    Assignment Questions ({selectedAssignment.questions.length})
                                </h4>
                                <div className="space-y-3">
                                    {selectedAssignment.questions.map((q, idx) => (
                                        <div key={idx} className="p-4 bg-surface-container rounded-xl border border-outline-variant/60 shadow-sm">
                                            <div className="flex items-center justify-between mb-2">
                                                <span className="text-xs font-bold text-primary px-2.5 py-0.5 rounded-full bg-primary/10 border border-primary/20">
                                                    {q.questionNumber || `Q${idx + 1}`}
                                                </span>
                                                <span className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant bg-surface px-2 py-0.5 rounded border border-outline-variant/40">
                                                    {q.type}
                                                </span>
                                            </div>
                                            <p className="text-sm font-medium text-on-surface whitespace-pre-line leading-relaxed">{q.text}</p>
                                            {q.mcqOptions && q.mcqOptions.length > 0 && (
                                                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                    {q.mcqOptions.map((opt, oIdx) => (
                                                        <div key={oIdx} className="text-xs text-on-surface-variant bg-white/80 p-2.5 rounded-lg border border-outline-variant/50 font-mono">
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

                        {selectedAssignment.fileUrl && (
                            <div className="mt-8 p-4 bg-surface-container rounded-xl flex items-center gap-4">
                                <span className="material-symbols-outlined text-[#6b4eff] text-[32px]">picture_as_pdf</span>
                                <div className="flex-1">
                                    <h4 className="font-bold text-sm">Attachment</h4>
                                    <a href={resolveUploadUrl(selectedAssignment.fileUrl)} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline font-semibold">Download / View File</a>
                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="bg-white border border-outline-variant rounded-xl p-8 text-center shadow-sm h-full flex flex-col items-center justify-center">
                        <span className="material-symbols-outlined text-on-surface-variant text-[48px] mb-4">description</span>
                        <h3 className="font-headline-sm mt-2">Assignment details</h3>
                        <p className="text-sm text-on-surface-variant mt-1">
                            Select an assignment to see its details.
                        </p>
                    </div>
                )}
            </section>

            {/* Column 3: Study Assistant */}
            <section className="w-full lg:w-[320px] flex flex-col shrink-0 gap-6 overflow-y-auto custom-scrollbar pr-1 pb-4">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#6b4eff] text-white flex items-center justify-center shadow-md">
                        <span className="material-symbols-outlined">auto_awesome</span>
                    </div>
                    <h2 className="font-headline-sm font-bold text-on-surface">Study Assistant</h2>
                </div>
                <div className="bg-white border border-outline-variant rounded-xl shadow-sm flex flex-col overflow-hidden flex-1 h-full min-h-[500px]">
                    {selectedAssignment ? (
                        <ChatRoom 
                            lectureId={selectedAssignment._id} 
                            title="Assignment Assistant" 
                            hideBackButton={true}
                        />
                    ) : (
                        <div className="flex items-center justify-center p-6 h-full text-center">
                            <p className="text-sm text-on-surface-variant">
                                Study help is not available yet. It needs an assignment to work from.
                            </p>
                        </div>
                    )}
                </div>
            </section>
        </div>
    );
};

export default AssignmentWorkspace;

