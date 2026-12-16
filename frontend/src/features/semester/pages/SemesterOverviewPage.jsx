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
        <div className="space-y-6">
            <section className="pb-6 border-b border-border-subtle">
                <nav className="flex items-center gap-2 text-xs text-on-surface-variant font-medium mb-3">
                    <Link to="/dashboard" className="hover:text-rose-500 transition-colors">Home</Link>
                    <span className="text-on-surface-variant/40">/</span>
                    <span className="text-on-surface font-semibold">
                        {activeSemester ? `Semester ${activeSemester.number}` : 'Semester'}
                    </span>
                </nav>
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div>
                        <h2 className="text-2xl sm:text-3xl font-extrabold text-on-surface tracking-tight">{heading}</h2>
                        <p className="text-xs sm:text-sm text-on-surface-variant mt-1.5 max-w-2xl font-normal">
                            Curated academic syllabus, lecture notes, and study resources for this term.
                        </p>
                    </div>
                    <div className="flex items-center gap-3">
                    {allSemesters.length > 0 && (
                        <button
                            type="button"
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
                            className="flex items-center gap-2 px-4 py-2.5 border border-border-subtle bg-surface-card hover:bg-surface-subtle hover:border-blue-400/40 text-on-surface rounded-xl text-xs font-semibold shadow-xs transition-all cursor-pointer"
                        >
                            <span className="material-symbols-outlined text-[17px] text-blue-500">swap_horiz</span>
                            <span>Change Term</span>
                        </button>
                    )}
                    {allSemesters.length > 0 && (
                        <button
                            type="button"
                            onClick={() => setIsAddOpen(true)}
                            className="btn-cobalt text-xs"
                        >
                            <span className="material-symbols-outlined text-[17px]">add</span>
                            <span>Add Subject</span>
                        </button>
                    )}
                    </div>
                </div>
            </section>

            {isLoading && (
                <div className="anime-hud-card p-12 text-center">
                    <div className="animate-spin rounded-full h-6 w-6 border-2 border-blue-500 border-t-transparent mx-auto"></div>
                    <p className="text-xs text-on-surface-variant mt-3 font-medium">Loading syllabus…</p>
                </div>
            )}

            {!isLoading && error && (
                <div className="anime-hud-card p-8 text-center border-red-500/40">
                    <span className="material-symbols-outlined text-red-500 text-[28px]">error</span>
                    <p className="text-xs text-on-surface mt-2 font-medium">{error}</p>
                    <button
                        onClick={load}
                        className="mt-4 px-4 py-2 border border-border-subtle rounded-xl text-xs font-semibold hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                        Try again
                    </button>
                </div>
            )}

            {!isLoading && !error && filteredSubjects.length === 0 && (
                <div className="anime-hud-card p-12 text-center">
                    <div className="w-14 h-14 rounded-2xl bg-surface-subtle border border-blue-500/25 text-blue-500 flex items-center justify-center mx-auto mb-4 shadow-xs">
                        <span className="material-symbols-outlined text-[26px]">book_2</span>
                    </div>
                    <h3 className="text-lg font-bold text-on-surface">No Subjects Enrolled</h3>
                    <p className="text-xs text-on-surface-variant mt-1.5 max-w-sm mx-auto">
                        Add your first course to begin organizing lectures, or connect your Google Classroom to import your syllabus automatically.
                    </p>
                    {allSemesters.length > 0 && (
                        <button
                            onClick={() => setIsAddOpen(true)}
                            className="mt-5 btn-cobalt text-xs"
                        >
                            Add First Subject
                        </button>
                    )}
                </div>
            )}

            {!isLoading && !error && filteredSubjects.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredSubjects.map((subject) => (
                        <Link
                            key={subject._id}
                            to={`/subject/${subject._id}`}
                            className="anime-hud-card p-6 relative group transition-all cursor-pointer flex flex-col justify-between min-h-[150px] hover:border-blue-400/50"
                        >
                            <div>
                                <div className="flex items-center justify-between mb-3">
                                    <div className="w-10 h-10 rounded-xl bg-surface-subtle border border-blue-500/25 text-blue-500 flex items-center justify-center shadow-xs">
                                        <span className="material-symbols-outlined text-[20px]">{subject.icon || 'book_2'}</span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={(e) => handleDeleteSubject(e, subject._id)}
                                        className="p-1.5 rounded-lg text-on-surface-variant hover:text-red-500 hover:bg-red-500/10 opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
                                        title="Delete Subject"
                                    >
                                        <span className="material-symbols-outlined text-[18px]">delete</span>
                                    </button>
                                </div>
                                <h3 className="text-base font-bold text-on-surface truncate" title={subject.name}>{subject.name}</h3>
                            </div>
                            <div className="mt-4 pt-3 border-t border-border-subtle flex items-center justify-between">
                                <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded ${
                                    subject.source === 'classroom'
                                        ? 'bg-lime-500/10 text-lime-600 dark:text-lime-400 border border-lime-500/20'
                                        : 'bg-surface-subtle text-on-surface-variant border border-border-subtle'
                                }`}>
                                    {subject.source === 'classroom' ? 'Classroom' : 'Manual'}
                                </span>
                                <span className="text-xs text-on-surface-variant group-hover:text-blue-500 dark:group-hover:text-blue-400 font-semibold flex items-center gap-1 transition-colors">
                                    <span>View Syllabus</span>
                                    <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
                                </span>
                            </div>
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
