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
        <div className="space-y-gutter">
            <header className="mb-10">
                <nav className="flex items-center gap-2 mb-4 text-on-surface-variant/60 font-label-md">
                    <Link to="/semester" className="hover:text-primary">
                        {semester ? `Semester ${semester.number}` : 'Semesters'}
                    </Link>
                    <span className="material-symbols-outlined text-[16px]">chevron_right</span>
                    <span className="text-on-surface">{subject?.name || 'Subject'}</span>
                </nav>
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
                    <div>
                        <h2 className="font-headline-lg">{subject?.name || 'Subject'}</h2>
                        {subjectError && (
                            <p className="font-body-md text-on-surface-variant mt-2 max-w-2xl">
                                {subjectError}
                            </p>
                        )}
                    </div>
                    <div className="flex gap-4">
                        <button
                            onClick={() => setIsAssignmentModalOpen(true)}
                            className="bg-surface-container text-on-surface px-6 py-3 rounded-xl font-label-md flex items-center gap-2 shadow-sm hover:bg-surface-container-high transition-colors"
                        >
                            <span className="material-symbols-outlined">assignment_add</span> Upload Assignment
                        </button>
                        <button className="bg-primary text-white px-6 py-3 rounded-xl font-label-md flex items-center gap-2 shadow-sm hover:bg-primary/90 transition-colors">
                            <span className="material-symbols-outlined">upload_file</span> Upload Lecture
                        </button>
                    </div>
                </div>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter">
                <div className="lg:col-span-8 space-y-6">
                    {/* Assignments Section */}
                    <div className="mb-10">
                        <h3 className="font-headline-sm flex items-center gap-2 mb-4">
                            <span className="material-symbols-outlined text-primary">assignment</span> 
                            Assignments
                        </h3>
                        {isAssignmentsLoading ? (
                            <div className="bg-white rounded-xl border border-outline-variant p-8 shadow-sm text-center">
                                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mx-auto"></div>
                                <p className="font-body-md text-on-surface-variant mt-3">Loading assignments…</p>
                            </div>
                        ) : fetchAssignmentsError ? (
                            <div className="bg-white rounded-xl border border-error/40 p-8 shadow-sm text-center">
                                <span className="material-symbols-outlined text-error text-[32px]">error</span>
                                <p className="font-body-md text-on-surface mt-2">Could not load assignments.</p>
                            </div>
                        ) : assignments.length === 0 ? (
                            <div className="bg-white rounded-xl border border-outline-variant p-8 shadow-sm text-center">
                                <span className="material-symbols-outlined text-on-surface-variant text-[32px]">assignment</span>
                                <p className="font-body-md text-on-surface-variant mt-2">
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
                    <h3 className="font-headline-sm flex items-center gap-2 mb-4 mt-8">
                        <span className="material-symbols-outlined text-primary">library_books</span> 
                        Materials
                    </h3>
                    {isLoading && (
                        <div className="bg-white rounded-xl border border-outline-variant p-8 shadow-sm text-center">
                            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mx-auto"></div>
                            <p className="font-body-md text-on-surface-variant mt-3">Loading materials…</p>
                        </div>
                    )}

                    {!isLoading && error && (
                        <div className="bg-white rounded-xl border border-error/40 p-8 shadow-sm text-center">
                            <span className="material-symbols-outlined text-error text-[32px]">error</span>
                            <p className="font-body-md text-on-surface mt-2">{error}</p>
                            <button
                                onClick={loadLectures}
                                className="mt-4 px-4 py-2 border border-outline-variant rounded-lg font-label-md hover:bg-surface-container-low transition-colors"
                            >
                                Try again
                            </button>
                        </div>
                    )}

                    {!isLoading && !error && materials.length === 0 && (
                        <div className="bg-white rounded-xl border border-outline-variant p-8 shadow-sm text-center">
                            <span className="material-symbols-outlined text-on-surface-variant text-[32px]">library_books</span>
                            <h3 className="font-headline-sm mt-2">Materials</h3>
                            <p className="font-body-md text-on-surface-variant mt-1">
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
                <div className="lg:col-span-4 space-y-8">
                    <section className="bg-white rounded-xl border p-8 shadow-sm">
                        <h3 className="font-headline-sm flex items-center gap-2"><span className="material-symbols-outlined text-primary">bolt</span> Tools</h3>
                        <div className="space-y-4 mt-6">
                            <button onClick={() => navigate('/flashcards')} className="w-full flex justify-between p-4 bg-surface-container rounded-xl border border-transparent hover:border-primary transition-all">
                                <div className="flex items-center gap-4"><span className="material-symbols-outlined">style</span> <span>Master Deck</span></div>
                                <span className="material-symbols-outlined">chevron_right</span>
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
