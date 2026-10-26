import { useState, useEffect } from 'react';
import { uploadAssignment, getAssignmentStatus } from '../../../services/assignmentApi';

const UploadAssignmentModal = ({ isOpen, onClose, subjectId, onUploadSuccess }) => {
    const [file, setFile] = useState(null);
    const [title, setTitle] = useState('');
    const [category, setCategory] = useState('homework');
    const [dueDate, setDueDate] = useState('');
    const [points, setPoints] = useState(100);
    const [instructions, setInstructions] = useState('');
    
    const [status, setStatus] = useState('idle'); // idle, uploading, extracting, success, error
    const [progressText, setProgressText] = useState('');
    const [error, setError] = useState(null);
    const [assignmentId, setAssignmentId] = useState(null);

    useEffect(() => {
        let interval;
        if (status === 'extracting' && assignmentId) {
            interval = setInterval(async () => {
                try {
                    const res = await getAssignmentStatus(assignmentId);
                    if (res.data?.status === 'parsed') {
                        setStatus('success');
                        setProgressText('Assignment extracted successfully!');
                        clearInterval(interval);
                        if (onUploadSuccess) onUploadSuccess(assignmentId);
                    } else if (res.data?.status === 'failed') {
                        setStatus('error');
                        setError(res.data?.errorDetails || 'Extraction failed.');
                        clearInterval(interval);
                    } else {
                        setProgressText('Extracting questions... This may take a few minutes.');
                    }
                } catch (err) {
                    console.error("Status check failed", err);
                }
            }, 5000);
        }
        return () => clearInterval(interval);
    }, [status, assignmentId, onUploadSuccess]);

    if (!isOpen) return null;

    const handleFileChange = (e) => {
        if (e.target.files && e.target.files[0]) {
            setFile(e.target.files[0]);
        }
    };

    const handleUpload = async () => {
        if (!file || !title) {
            setError('File and Title are required.');
            return;
        }

        setStatus('uploading');
        setProgressText('Uploading PDF...');
        setError(null);

        const formData = new FormData();
        formData.append('file', file);
        formData.append('title', title);
        formData.append('category', category);
        formData.append('subjectId', subjectId);
        if (dueDate) formData.append('dueDate', dueDate);
        if (points) formData.append('points', points);
        if (instructions) formData.append('instructions', instructions);

        try {
            const res = await uploadAssignment(formData);
            if (res.success) {
                setAssignmentId(res.data?.assignmentId);
                setStatus('extracting');
                setProgressText('File uploaded. Starting AI extraction...');
            }
        } catch (err) {
            setStatus('error');
            setError(err.response?.data?.message || 'Failed to upload assignment');
        }
    };

    const resetAndClose = () => {
        setFile(null);
        setTitle('');
        setCategory('homework');
        setDueDate('');
        setPoints(100);
        setInstructions('');
        setStatus('idle');
        setError(null);
        setProgressText('');
        setAssignmentId(null);
        onClose();
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
            <div className="bg-surface w-full max-w-lg rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in duration-200">
                <div className="p-6 border-b border-outline-variant flex justify-between items-center">
                    <h2 className="font-headline-sm">Upload Assignment</h2>
                    <button onClick={resetAndClose} className="material-symbols-outlined text-on-surface-variant hover:text-on-surface transition-colors" disabled={status === 'uploading' || status === 'extracting'}>
                        close
                    </button>
                </div>
                
                <div className="p-6 space-y-4">
                    {status === 'idle' || status === 'error' ? (
                        <>
                            {error && <div className="p-3 bg-error/10 text-error rounded-xl font-body-sm">{error}</div>}
                            
                            <div>
                                <label className="block font-label-md mb-1">Assignment Title *</label>
                                <input 
                                    type="text" 
                                    value={title} 
                                    onChange={(e) => setTitle(e.target.value)} 
                                    className="w-full bg-surface-container p-3 rounded-xl border border-transparent focus:border-primary outline-none transition-all"
                                    placeholder="e.g. Midterm Homework 1"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block font-label-md mb-1">Category</label>
                                    <select 
                                        value={category} 
                                        onChange={(e) => setCategory(e.target.value)}
                                        className="w-full bg-surface-container p-3 rounded-xl border border-transparent focus:border-primary outline-none transition-all"
                                    >
                                        <option value="homework">Homework</option>
                                        <option value="exam">Exam</option>
                                        <option value="project">Project</option>
                                        <option value="lab">Lab</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block font-label-md mb-1">Points</label>
                                    <input 
                                        type="number" 
                                        value={points} 
                                        onChange={(e) => setPoints(e.target.value)} 
                                        className="w-full bg-surface-container p-3 rounded-xl border border-transparent focus:border-primary outline-none transition-all"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block font-label-md mb-1">Due Date</label>
                                <input 
                                    type="datetime-local" 
                                    value={dueDate} 
                                    onChange={(e) => setDueDate(e.target.value)} 
                                    className="w-full bg-surface-container p-3 rounded-xl border border-transparent focus:border-primary outline-none transition-all"
                                />
                            </div>

                            <div>
                                <label className="block font-label-md mb-1">PDF File *</label>
                                <input 
                                    type="file" 
                                    accept="application/pdf"
                                    onChange={handleFileChange}
                                    className="w-full text-sm text-on-surface-variant file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-primary/10 file:text-primary hover:file:bg-primary/20 transition-all"
                                />
                            </div>

                            <button 
                                onClick={handleUpload}
                                className="w-full mt-4 bg-primary text-white py-3 rounded-xl font-label-md hover:bg-primary/90 transition-colors"
                            >
                                Upload & Parse
                            </button>
                        </>
                    ) : (
                        <div className="flex flex-col items-center justify-center py-8 space-y-4">
                            {status === 'success' ? (
                                <span className="material-symbols-outlined text-[64px] text-green-500">check_circle</span>
                            ) : (
                                <div className="w-12 h-12 border-4 border-primary/30 border-t-primary rounded-full animate-spin"></div>
                            )}
                            <p className="font-body-lg text-center">{progressText}</p>
                            
                            {status === 'success' && (
                                <button 
                                    onClick={resetAndClose}
                                    className="mt-6 bg-primary text-white px-8 py-2 rounded-xl font-label-md hover:bg-primary/90 transition-colors"
                                >
                                    Done
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default UploadAssignmentModal;
