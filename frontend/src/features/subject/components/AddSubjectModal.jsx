import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createSubject } from '../../../services/subjectApi';
import { getClassroomStatus, getClassroomCourses } from '../../../services/classroomApi';
import { useClassroomSync } from '../../../shared/hooks/useClassroomSync';

const AddSubjectModal = ({ isOpen, onClose, semesters, defaultSemesterId, onCreated }) => {
    const navigate = useNavigate();
    const [mode, setMode] = useState('manual');
    const [name, setName] = useState('');
    const [semesterId, setSemesterId] = useState(defaultSemesterId || '');
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState(null);

    const [classroomStatus, setClassroomStatus] = useState(null);
    const [classroomCourses, setClassroomCourses] = useState([]);
    const [selectedCourseIds, setSelectedCourseIds] = useState([]);
    const [isClassroomLoading, setIsClassroomLoading] = useState(false);

    const { startSync, isStarting: isSyncStarting } = useClassroomSync();

    useEffect(() => {
        if (defaultSemesterId) setSemesterId((current) => current || defaultSemesterId);
    }, [defaultSemesterId]);

    useEffect(() => {
        if (mode === 'classroom' && !classroomStatus && !isClassroomLoading) {
            setIsClassroomLoading(true);
            getClassroomStatus().then(status => {
                setClassroomStatus(status);
                if (status?.connected) {
                    return getClassroomCourses().then(courses => {
                        setClassroomCourses(courses);
                    });
                }
            }).catch(() => {
                setError('Failed to load Google Classroom status.');
            }).finally(() => {
                setIsClassroomLoading(false);
            });
        }
    }, [mode, classroomStatus, isClassroomLoading]);

    if (!isOpen) return null;

    const trimmedName = name.trim();
    const canSubmitManual = trimmedName.length > 0 && Boolean(semesterId) && !isSaving;
    const canSubmitClassroom = selectedCourseIds.length > 0 && !isSyncStarting;

    const handleSubmitManual = async (event) => {
        event.preventDefault();
        if (!canSubmitManual) return;

        setIsSaving(true);
        setError(null);
        try {
            const subject = await createSubject({ name: trimmedName, semesterId });
            setName('');
            onCreated(subject);
        } catch (requestError) {
            setError(
                requestError.response?.data?.message
                || 'Could not create the subject. Please try again.'
            );
        } finally {
            setIsSaving(false);
        }
    };

    const handleClassroomImport = async () => {
        if (!canSubmitClassroom) return;
        setError(null);
        try {
            const started = await startSync(selectedCourseIds);
            if (started) {
                close();
            } else {
                setError('Failed to start sync. Please try again.');
            }
        } catch (e) {
            setError('An error occurred while syncing.');
        }
    };

    const close = () => {
        setName('');
        setError(null);
        setMode('manual');
        setSelectedCourseIds([]);
        onClose();
    };

    const toggleCourse = (id) => {
        setSelectedCourseIds(prev => prev.includes(id) ? prev.filter(cId => cId !== id) : [...prev, id]);
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
            <div className="bg-surface w-full max-w-lg rounded-2xl shadow-xl flex flex-col max-h-[90vh] overflow-hidden animate-in fade-in zoom-in duration-200">
                <div className="p-6 border-b border-outline-variant flex justify-between items-center shrink-0">
                    <h2 className="font-headline-sm">Add Subject</h2>
                    <button
                        onClick={close}
                        disabled={isSaving || isSyncStarting}
                        className="material-symbols-outlined text-on-surface-variant hover:text-on-surface transition-colors"
                    >
                        close
                    </button>
                </div>

                <div className="flex border-b border-outline-variant shrink-0">
                    <button 
                        className={`flex-1 py-3 font-label-md ${mode === 'manual' ? 'border-b-2 border-primary text-primary font-bold' : 'text-on-surface-variant hover:bg-surface-container-low transition-colors'}`}
                        onClick={() => setMode('manual')}
                    >
                        Manual Entry
                    </button>
                    <button 
                        className={`flex-1 py-3 font-label-md flex justify-center items-center gap-2 ${mode === 'classroom' ? 'border-b-2 border-primary text-primary font-bold' : 'text-on-surface-variant hover:bg-surface-container-low transition-colors'}`}
                        onClick={() => setMode('classroom')}
                    >
                        <span className="material-symbols-outlined text-[18px]">school</span>
                        From Classroom
                    </button>
                </div>

                <div className="p-6 overflow-y-auto custom-scrollbar flex-1">
                    {error && <div className="p-3 bg-error/10 text-error rounded-xl font-body-sm mb-4">{error}</div>}

                    {mode === 'manual' && (
                        <form id="manual-form" onSubmit={handleSubmitManual} className="space-y-4">
                            <div>
                                <label htmlFor="subject-name" className="block font-label-md mb-1">Subject name *</label>
                                <input
                                    id="subject-name"
                                    type="text"
                                    value={name}
                                    onChange={(event) => setName(event.target.value)}
                                    className="w-full bg-surface-container p-3 rounded-xl border border-transparent focus:border-primary outline-none transition-all"
                                    placeholder="e.g. Machine Learning"
                                />
                            </div>
                            <div>
                                <label htmlFor="subject-semester" className="block font-label-md mb-1">Semester</label>
                                <select
                                    id="subject-semester"
                                    value={semesterId}
                                    onChange={(event) => setSemesterId(event.target.value)}
                                    className="w-full bg-surface-container p-3 rounded-xl border border-transparent focus:border-primary outline-none transition-all"
                                >
                                    {semesters.map((semester) => (
                                        <option key={semester._id} value={semester._id}>
                                            Semester {semester.number}{semester.isActive ? ' (active)' : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </form>
                    )}

                    {mode === 'classroom' && (
                        <div className="flex flex-col h-full space-y-4">
                            {isClassroomLoading ? (
                                <div className="flex items-center justify-center p-8 gap-3">
                                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-primary"></div>
                                    <p className="text-on-surface-variant font-body-sm">Checking Classroom connection…</p>
                                </div>
                            ) : !classroomStatus?.connected ? (
                                <div className="text-center p-6 bg-surface-container-lowest border border-outline-variant rounded-xl flex flex-col items-center justify-center space-y-3">
                                    <span className="material-symbols-outlined text-[32px] text-on-surface-variant">link_off</span>
                                    <p className="text-on-surface-variant font-body-sm">You haven't connected Google Classroom yet.</p>
                                    <button
                                        onClick={() => navigate('/connect-classroom')}
                                        className="px-4 py-2 border border-outline-variant text-on-surface rounded-lg font-label-md shadow-sm hover:bg-surface-container-low transition-colors"
                                    >
                                        Connect Classroom
                                    </button>
                                </div>
                            ) : classroomCourses.length === 0 ? (
                                <div className="text-center p-6 bg-surface-container-lowest border border-outline-variant rounded-xl flex flex-col items-center justify-center space-y-3">
                                    <span className="material-symbols-outlined text-[32px] text-on-surface-variant">school</span>
                                    <p className="text-on-surface-variant font-body-sm">No active courses found in your Classroom.</p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    <p className="font-label-sm text-on-surface-variant mb-2">Select courses to import into the active semester:</p>
                                    {classroomCourses.map(course => (
                                        <label key={course.id} className="flex items-center gap-3 p-3 bg-surface-container rounded-xl border border-transparent hover:border-primary/30 cursor-pointer transition-colors">
                                            <input 
                                                type="checkbox" 
                                                className="w-4 h-4 text-primary rounded border-outline-variant focus:ring-primary"
                                                checked={selectedCourseIds.includes(course.id)}
                                                onChange={() => toggleCourse(course.id)}
                                            />
                                            <span className="font-body-md select-none flex-1 truncate" title={course.name}>{course.name}</span>
                                        </label>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div className="p-6 border-t border-outline-variant bg-surface shrink-0">
                    {mode === 'manual' ? (
                        <button
                            form="manual-form"
                            type="submit"
                            disabled={!canSubmitManual}
                            className="w-full bg-[#6b4eff] text-white font-label-lg py-3 rounded-xl shadow-sm hover:bg-[#5a42d8] transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                        >
                            {isSaving ? (
                                <>
                                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                                    <span>Saving…</span>
                                </>
                            ) : (
                                'Add Subject'
                            )}
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={handleClassroomImport}
                            disabled={!canSubmitClassroom || !classroomStatus?.connected}
                            className="w-full bg-[#6b4eff] text-white font-label-lg py-3 rounded-xl shadow-sm hover:bg-[#5a42d8] transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                        >
                            {isSyncStarting ? (
                                <>
                                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                                    <span>Starting sync…</span>
                                </>
                            ) : (
                                `Import ${selectedCourseIds.length > 0 ? `(${selectedCourseIds.length})` : ''}`
                            )}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};

export default AddSubjectModal;
