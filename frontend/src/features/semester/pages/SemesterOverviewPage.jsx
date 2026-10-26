import { useState } from 'react';
import { Link } from 'react-router-dom';
import useSWR from 'swr';
import { getSubjects, deleteSubject } from '../../../services/subjectApi';
import { getSemesters } from '../../../services/semesterApi';
import AddSubjectModal from '../../subject/components/AddSubjectModal';

// FE-7: this page used to render four invented subjects — Machine Learning 75%,
// Operating Systems 45%, Database Systems 90%, Computer Networks 65% — none of
// which came from anywhere.
//
// API-1: the list is now real. `GET /subjects` returns the signed-in user's
// subjects, scoped on the server through the semesters that own them, and
// `GET /semesters` supplies the heading that used to read "Semester 6" whatever
// semester the student was actually in.
//
// The percentages are **not** restored. `Subject.progress` comes back on every
// record and is always 0 because nothing computes it (PROG-1). A real field that
// is permanently meaningless would mislead exactly as the invented ones did.

const SemesterOverviewPage = () => {
    const [isAddOpen, setIsAddOpen] = useState(false);

    const { 
        data: subjects = [], 
        error: subjectsError, 
        isLoading: isSubjectsLoading,
        mutate: mutateSubjects
    } = useSWR('subjects', getSubjects);

    const { 
        data: allSemesters = [], 
        error: semestersError, 
        isLoading: isSemestersLoading 
    } = useSWR('semesters', getSemesters);

    const activeSemester = allSemesters.find((semester) => semester.isActive) || null;
    const filteredSubjects = activeSemester 
        ? subjects.filter(subject => subject.semesterId === activeSemester._id)
        : [];
    
    const isLoading = isSubjectsLoading || isSemestersLoading;
    const error = (subjectsError || semestersError) ? ((subjectsError || semestersError).response?.data?.message || 'Could not load your subjects.') : null;

    const load = () => {
        window.location.reload();
    };

    const heading = activeSemester ? `Semester ${activeSemester.number} Overview` : 'Overview';

    const handleDeleteSubject = async (e, subjectId) => {
        e.preventDefault();
        if (window.confirm('Are you sure you want to delete this subject?')) {
            try {
                await deleteSubject(subjectId);
                mutateSubjects((current = []) => current.filter(s => s._id !== subjectId), false);
            } catch (err) {
                alert('Failed to delete subject.');
            }
        }
    };
    return (
        <div className="space-y-gutter">
            <section className="mb-10">
                <nav className="flex items-center gap-2 text-label-sm text-outline mb-3">
                    <Link to="/dashboard" className="hover:text-primary">Home</Link>
                    <span className="material-symbols-outlined text-[14px]">chevron_right</span>
                    <span className="text-primary font-semibold">
                        {activeSemester ? `Semester ${activeSemester.number}` : 'Semester'}
                    </span>
                </nav>
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div>
                        <h2 className="font-headline-lg text-headline-lg">{heading}</h2>
                        <p className="font-body-md text-on-surface-variant mt-2 max-w-2xl">Your subjects for this semester.</p>
                    </div>
                    <div className="flex gap-2">
                    {allSemesters.length > 0 && (
                        <button
                            onClick={async () => {
                                const num = prompt("Enter semester number to switch to or create (e.g. 6):");
                                if (num && !isNaN(parseInt(num))) {
                                    try {
                                        const { createSemester } = await import('../../../services/semesterApi');
                                        await createSemester(parseInt(num));
                                        window.location.reload();
                                    } catch (e) {
                                        alert("Failed to change semester");
                                    }
                                }
                            }}
                            className="flex items-center gap-2 px-4 py-2 border border-outline-variant text-on-surface rounded-lg font-label-md shadow-sm hover:bg-surface-container-low transition-colors"
                        >
                            <span className="material-symbols-outlined">swap_horiz</span> Change Semester
                        </button>
                    )}
                    {allSemesters.length > 0 && (
                        <button
                            onClick={() => setIsAddOpen(true)}
                            className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg font-label-md shadow-sm hover:bg-primary/90 transition-colors"
                        >
                            <span className="material-symbols-outlined">add</span> Add Subject
                        </button>
                    )}
                    </div>
                </div>
            </section>

            {isLoading && (
                <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-8 shadow-sm text-center">
                    <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mx-auto"></div>
                    <p className="font-body-md text-on-surface-variant mt-3">Loading subjects…</p>
                </div>
            )}

            {!isLoading && error && (
                <div className="bg-surface-container-lowest border border-error/40 rounded-xl p-8 shadow-sm text-center">
                    <span className="material-symbols-outlined text-error text-[32px]">error</span>
                    <p className="font-body-md text-on-surface mt-2">{error}</p>
                    <button
                        onClick={load}
                        className="mt-4 px-4 py-2 border border-outline-variant rounded-lg font-label-md hover:bg-surface-container-low transition-colors"
                    >
                        Try again
                    </button>
                </div>
            )}

            {!isLoading && !error && filteredSubjects.length === 0 && (
                <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-8 shadow-sm text-center">
                    <span className="material-symbols-outlined text-on-surface-variant text-[32px]">book_2</span>
                    <h3 className="font-headline-sm mt-2">Subjects</h3>
                    <p className="font-body-md text-on-surface-variant mt-1">
                        No subjects yet. Add one below, or import your courses from Google Classroom.
                    </p>
                    {allSemesters.length > 0 && (
                        <button
                            onClick={() => setIsAddOpen(true)}
                            className="mt-4 px-4 py-2 border border-outline-variant rounded-lg font-label-md hover:bg-surface-container-low transition-colors"
                        >
                            Add Subject
                        </button>
                    )}
                </div>
            )}

            {!isLoading && !error && filteredSubjects.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter">
                    {filteredSubjects.map((subject) => (
                        <Link
                            key={subject._id}
                            to={`/subject/${subject._id}`}
                            className="bg-surface-container-lowest border border-outline-variant rounded-xl p-6 shadow-sm hover:border-primary transition-colors relative group"
                        >
                            <button
                                onClick={(e) => handleDeleteSubject(e, subject._id)}
                                className="absolute top-4 right-4 text-on-surface-variant hover:text-error opacity-0 group-hover:opacity-100 transition-opacity"
                                title="Delete Subject"
                            >
                                <span className="material-symbols-outlined text-[20px]">delete</span>
                            </button>
                            <span className="material-symbols-outlined text-primary">{subject.icon || 'book_2'}</span>
                            <h3 className="font-headline-sm mt-2 truncate" title={subject.name}>{subject.name}</h3>
                            {subject.source === 'classroom' ? (
                                <p className="font-label-sm text-on-surface-variant mt-1">From Google Classroom</p>
                            ) : (
                                <p className="font-label-sm text-on-surface-variant mt-1">Added by you</p>
                            )}
                        </Link>
                    ))}
                </div>
            )}

            <AddSubjectModal
                isOpen={isAddOpen}
                onClose={() => setIsAddOpen(false)}
                semesters={allSemesters}
                defaultSemesterId={activeSemester?._id}
                onCreated={(subject) => {
                    mutateSubjects((current = []) => [...current, subject].sort((a, b) => a.name.localeCompare(b.name)), false);
                    setIsAddOpen(false);
                }}
            />
        </div>
    );
};

export default SemesterOverviewPage;
