import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import useSWR from 'swr';
import LectureCard from '../../lecture/components/LectureCard';
import UploadAssignmentModal from '../../assignment/components/UploadAssignmentModal';
import { getLectures } from '../../../services/lectureApi';
import { getVideos } from '../../../services/videoApi';
import { getSubject } from '../../../services/subjectApi';
import { getSemester } from '../../../services/semesterApi';
import { getAssignments } from '../../../services/assignmentApi';
import AssignmentCard from '../../assignment/components/AssignmentCard';

const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '—';

const SubjectDetailsPage = () => {
    const navigate = useNavigate();
    const { id } = useParams();
    const [isAssignmentModalOpen, setIsAssignmentModalOpen] = useState(false);

    const { 
        data: allLectures, 
        error: fetchLecturesError, 
        isLoading: isLecturesLoading 
    } = useSWR('lectures', getLectures);

    const {
        data: allVideos,
        error: fetchVideosError,
        isLoading: isVideosLoading
    } = useSWR('videos', getVideos);

    const {
        data: allAssignments,
        error: fetchAssignmentsError,
        isLoading: isAssignmentsLoading
    } = useSWR('assignments', getAssignments);
    
    const { 
        data: subject, 
        error: fetchSubjectError 
    } = useSWR(id ? ['subject', id] : null, ([, subjectId]) => getSubject(subjectId));
    
    const { 
        data: semester 
    } = useSWR(subject?.semesterId ? ['semester', subject.semesterId] : null, ([, semId]) => getSemester(semId));

    const lectures = allLectures ? allLectures.filter((lecture) => String(lecture.subjectId) === String(id)).map(l => ({ ...l, materialType: 'lecture' })) : [];
    const videos = allVideos ? allVideos.filter((video) => String(video.subjectId) === String(id)).map(v => ({ ...v, materialType: 'video' })) : [];
    const materials = [...lectures, ...videos].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const assignments = allAssignments ? allAssignments.filter((assignment) => String(assignment.subjectId?._id || assignment.subjectId) === String(id)) : [];

    const isLoading = isLecturesLoading || isVideosLoading;
    const error = (fetchLecturesError || fetchVideosError) ? 'Could not load the materials for this subject.' : null;
    const subjectError = fetchSubjectError ? (fetchSubjectError.response?.data?.message || 'This subject is not available.') : null;

    // Remove old loadLectures function because SWR handles it, but keep a function signature for the error retry button
    const loadLectures = () => {
        // useSWR's mutate or global mutate could be called here, but for simplicity we reload
        window.location.reload();
    };

    return (
        <div className="space-y-8">
            <header className="pb-6 border-b border-border-subtle">
                <nav className="flex items-center gap-2 mb-3 text-xs text-on-surface-variant font-medium">
                    <Link to="/semester" className="hover:text-blue-500 transition-colors">
                        {semester ? `Semester ${semester.number}` : 'Semesters'}
                    </Link>
                    <span className="text-on-surface-variant/40">/</span>
                    <span className="text-on-surface font-semibold">{subject?.name || 'Subject'}</span>
                </nav>
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
                    <div>
                        <h2 className="text-2xl sm:text-3xl font-extrabold text-on-surface tracking-tight">{subject?.name || 'Subject'}</h2>
                        {subjectError && (
                            <p className="text-xs sm:text-sm text-red-500 mt-2 max-w-2xl font-medium">
                                {subjectError}
                            </p>
                        )}
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            onClick={() => setIsAssignmentModalOpen(true)}
                            className="px-4 py-2.5 rounded-xl border border-border-subtle bg-surface-card hover:bg-surface-subtle hover:border-lime-500/40 text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer shadow-xs"
                        >
                            <span className="material-symbols-outlined text-[18px] text-lime-500">assignment_add</span>
                            <span>Upload Assignment</span>
                        </button>
                        <button 
                            onClick={() => navigate('/videos')}
                            className="btn-cobalt text-xs"
                        >
                            <span className="material-symbols-outlined text-[18px]">upload_file</span>
                            <span>Upload Lecture</span>
                        </button>
                    </div>
                </div>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                <div className="lg:col-span-8 space-y-8">
                    {/* Assignments Section */}
                    <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2 mb-4 text-on-surface">
                            <span className="material-symbols-outlined text-blue-500 text-[18px]">assignment</span> 
                            Assignments
                        </h3>
                        {isAssignmentsLoading ? (
                            <div className="anime-hud-card p-8 text-center">
                                <div className="animate-spin rounded-full h-6 w-6 border-2 border-blue-500 border-t-transparent mx-auto"></div>
                                <p className="text-on-surface-variant mt-3 text-xs font-medium">Loading assignments…</p>
                            </div>
                        ) : fetchAssignmentsError ? (
                            <div className="anime-hud-card p-8 text-center border-rose-500/40">
                                <span className="material-symbols-outlined text-rose-500 text-[28px]">error</span>
                                <p className="text-on-surface mt-2 text-xs font-medium">Could not load assignments.</p>
                            </div>
                        ) : assignments.length === 0 ? (
                            <div className="anime-hud-card p-8 text-center">
                                <span className="material-symbols-outlined text-on-surface-variant text-[28px]">assignment</span>
                                <p className="text-on-surface-variant mt-2 text-xs font-medium">
                                    No assignments for this subject yet.
                                </p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {assignments.map((assignment) => (
                                    <AssignmentCard
                                        key={assignment._id}
                                        title={assignment.title}
                                        category={assignment.category || 'Assignment'}
                                        date={formatDate(assignment.dueDate || assignment.createdAt)}
                                        status={assignment.status || 'Pending'}
                                        onClick={() => navigate('/assignments', { state: { selectedId: assignment._id, subjectId: id } })}
                                    />
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Materials Section */}
                    <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-2 mb-4 text-on-surface">
                            <span className="material-symbols-outlined text-lime-500 text-[18px]">library_books</span> 
                            Materials & Lectures
                        </h3>
                        {isLoading && (
                            <div className="anime-hud-card p-8 text-center">
                                <div className="animate-spin rounded-full h-6 w-6 border-2 border-lime-500 border-t-transparent mx-auto"></div>
                                <p className="text-on-surface-variant mt-3 text-xs font-medium">Loading materials…</p>
                            </div>
                        )}

                        {!isLoading && error && (
                            <div className="anime-hud-card p-8 text-center border-red-500/40">
                                <span className="material-symbols-outlined text-red-500 text-[28px]">error</span>
                                <p className="text-on-surface mt-2 text-xs font-medium">{error}</p>
                                <button
                                    onClick={loadLectures}
                                    className="mt-4 px-4 py-2 border border-border-subtle rounded-xl text-xs font-semibold hover:bg-surface-subtle transition-colors cursor-pointer"
                                >
                                    Try again
                                </button>
                            </div>
                        )}

                        {!isLoading && !error && materials.length === 0 && (
                            <div className="anime-hud-card p-8 text-center">
                                <span className="material-symbols-outlined text-on-surface-variant text-[28px]">library_books</span>
                                <h3 className="text-sm mt-2 font-bold text-on-surface">Materials</h3>
                                <p className="text-on-surface-variant mt-1 text-xs">
                                    No materials for this subject yet. Upload one, or import your course material from Google Classroom.
                                </p>
                            </div>
                        )}

                        {!isLoading && !error && materials.map((material) => (
                            <LectureCard
                                key={material._id}
                                id={material._id}
                                title={material.title}
                                date={formatDate(material.createdAt)}
                                pages={material.pages}
                                type={material.materialType}
                            />
                        ))}
                    </div>
                </div>
                <div className="lg:col-span-4 space-y-6">
                    <section className="anime-hud-card p-6">
                        <div className="flex items-center gap-2 pb-3 border-b border-border-subtle mb-4">
                            <span className="material-symbols-outlined text-blue-500 text-[20px]">construction</span>
                            <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">Study Tools</h3>
                        </div>
                        <div className="space-y-3">
                            <button 
                                onClick={() => navigate('/flashcards')} 
                                className="w-full flex justify-between items-center p-3.5 rounded-xl border border-border-subtle hover:border-blue-400/50 hover:bg-surface-subtle transition-all text-left group cursor-pointer shadow-2xs"
                            >
                                <div className="flex items-center gap-3">
                                    <span className="material-symbols-outlined text-blue-500 text-[20px]">style</span>
                                    <div>
                                        <p className="text-xs font-bold text-on-surface group-hover:text-blue-500 transition-colors">Master Deck</p>
                                        <p className="text-[11px] text-on-surface-variant">Active recall 3D flashcards</p>
                                    </div>
                                </div>
                                <span className="material-symbols-outlined text-[18px] text-on-surface-variant group-hover:text-blue-500 transition-colors">chevron_right</span>
                            </button>
                        </div>
                    </section>
                </div>
            </div>

            <UploadAssignmentModal
                isOpen={isAssignmentModalOpen}
                onClose={() => setIsAssignmentModalOpen(false)}
                subjectId={id}
                onUploadSuccess={(assignmentId) => {
                    console.log('Assignment Uploaded & Parsed:', assignmentId);
                }}
            />
        </div>
    );
};

export default SubjectDetailsPage;
