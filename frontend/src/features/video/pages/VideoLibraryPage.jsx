import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import useSWR from 'swr';
import VideoCard from '../components/VideoCard';
import { getVideos, processYoutubeVideo, uploadVideo } from '../../../services/videoApi.js';
import { getSubjects, createSubject } from '../../../services/subjectApi.js';
import { getSemesters } from '../../../services/semesterApi.js';

const SAMPLE_LECTURES = [
    {
        title: 'Deep Learning: But what is a neural network?',
        url: 'https://www.youtube.com/watch?v=aircAruvnKk',
        label: '3Blue1Brown Neural Networks',
    },
    {
        title: 'Gradient Descent & Backpropagation Calculus',
        url: 'https://www.youtube.com/watch?v=IHZwWFHWa-w',
        label: 'Backpropagation Calculus',
    },
    {
        title: 'MIT 6.006: Introduction to Algorithms',
        url: 'https://www.youtube.com/watch?v=ZA-tUyM_y7s',
        label: 'MIT Intro to Algorithms',
    },
];

const getYouTubeThumbnail = (rawUrl) => {
    try {
        if (!rawUrl) return null;
        let id = null;
        if (rawUrl.includes('youtu.be/')) {
            id = rawUrl.split('youtu.be/')[1]?.split('?')[0];
        } else if (rawUrl.includes('youtube.com')) {
            const parsed = new URL(rawUrl);
            id = parsed.searchParams.get('v');
        }
        return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
    } catch {
        return null;
    }
};

const VideoLibraryPage = () => {
    const navigate = useNavigate();

    // Data fetching
    const {
        data: videos = [],
        error: videosError,
        isLoading: videosLoading,
        mutate: mutateVideos,
    } = useSWR('videos', getVideos, {
        refreshInterval: (currentVideos) =>
            currentVideos?.some((v) => v.status === 'processing' || v.status === 'queued') ? 3000 : 0,
    });

    const {
        data: subjects = [],
        isLoading: subjectsLoading,
        mutate: mutateSubjects,
    } = useSWR('subjects', getSubjects);

    const { data: semesters = [] } = useSWR('semesters', getSemesters);

    // Subject map for fast lookup
    const subjectsMap = useMemo(() => {
        const map = {};
        subjects.forEach((s) => {
            map[s._id] = s;
        });
        return map;
    }, [subjects]);

    // Active semester
    const activeSemester = useMemo(() => {
        return semesters.find((s) => s.isActive) || semesters[0] || null;
    }, [semesters]);

    // Banner Input State
    const [bannerMode, setBannerMode] = useState('youtube'); // 'youtube' | 'upload'
    const [inputUrl, setInputUrl] = useState('');
    const [inputTitle, setInputTitle] = useState('');
    const [notification, setNotification] = useState(null);

    // Configuration Modal State (asks user for Lecture Name & Section)
    const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
    const [modalSource, setModalSource] = useState('youtube'); // 'youtube' | 'upload'
    const [modalUrl, setModalUrl] = useState('');
    const [modalFile, setModalFile] = useState(null);
    const [modalLectureName, setModalLectureName] = useState('');
    const [modalSectionType, setModalSectionType] = useState('existing'); // 'existing' | 'new'
    const [modalSelectedSubjectId, setModalSelectedSubjectId] = useState('');
    const [modalNewSectionName, setModalNewSectionName] = useState('');
    const [modalSubmitting, setModalSubmitting] = useState(false);
    const [modalError, setModalError] = useState('');

    // Filter & Search state
    const [searchQuery, setSearchQuery] = useState('');
    const [filterSubjectId, setFilterSubjectId] = useState('all');
    const [filterStatus, setFilterStatus] = useState('all');

    // Auto-dismiss notification after 5 seconds
    useEffect(() => {
        if (notification) {
            const timer = setTimeout(() => setNotification(null), 5000);
            return () => clearTimeout(timer);
        }
    }, [notification]);

    // Set default selected subject when modal opens
    const openConfigureModal = ({ source, url = '', file = null, defaultName = '' }) => {
        setModalSource(source);
        setModalUrl(url);
        setModalFile(file);
        setModalLectureName(defaultName);
        setModalSectionType(subjects.length > 0 ? 'existing' : 'new');
        setModalSelectedSubjectId(subjects.length > 0 ? subjects[0]._id : '');
        setModalNewSectionName('');
        setModalError('');
        setIsConfigModalOpen(true);
    };

    // User submits YouTube link in banner -> Prompt with Modal
    const handleInitiateYoutube = (e) => {
        e.preventDefault();
        setNotification(null);

        const cleanUrl = inputUrl.trim();
        if (!cleanUrl) {
            setNotification({ type: 'error', text: 'Please enter a valid YouTube URL first.' });
            return;
        }

        const isYoutubeValid = cleanUrl.includes('youtube.com') || cleanUrl.includes('youtu.be');
        if (!isYoutubeValid) {
            setNotification({
                type: 'error',
                text: 'URL must be a valid YouTube link (e.g. https://www.youtube.com/watch?v=...)',
            });
            return;
        }

        openConfigureModal({
            source: 'youtube',
            url: cleanUrl,
            defaultName: inputTitle.trim() || 'Online Video Lecture',
        });
    };

    // User selects a local video file -> Prompt with Modal immediately
    const handleFileSelected = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        openConfigureModal({
            source: 'upload',
            file: file,
            defaultName: file.name.replace(/\.[^/.]+$/, ''),
        });
        // reset input so same file can be re-selected if cancelled
        e.target.value = '';
    };

    // User selects a sample lecture
    const handleSampleClick = (sample) => {
        openConfigureModal({
            source: 'youtube',
            url: sample.url,
            defaultName: sample.title,
        });
    };

    // Confirm and Save Lecture from Modal
    const handleConfirmAddVideo = async (e) => {
        e.preventDefault();
        setModalError('');

        const lectureName = modalLectureName.trim();
        if (!lectureName) {
            setModalError('Please enter a name for this lecture.');
            return;
        }

        let targetSubjectId = modalSelectedSubjectId;

        // If user wants to create a new section first
        if (modalSectionType === 'new') {
            const sectionName = modalNewSectionName.trim();
            if (!sectionName) {
                setModalError('Please enter a name for the new section.');
                return;
            }

            if (!activeSemester?._id) {
                setModalError('No active semester found to attach this section to.');
                return;
            }

            try {
                setModalSubmitting(true);
                const newSubject = await createSubject({
                    name: sectionName,
                    semesterId: activeSemester._id,
                });
                await mutateSubjects();
                targetSubjectId = newSubject._id;
            } catch (err) {
                setModalSubmitting(false);
                setModalError(
                    err.response?.data?.message ||
                        err.message ||
                        'Failed to create new section. Please try again.'
                );
                return;
            }
        } else {
            if (!targetSubjectId) {
                setModalError('Please select a course section from the list or create a new one.');
                return;
            }
        }

        try {
            setModalSubmitting(true);
            if (modalSource === 'youtube') {
                await processYoutubeVideo({
                    title: lectureName,
                    url: modalUrl,
                    subjectId: targetSubjectId,
                    duration: 'YouTube Lecture',
                });
            } else {
                const formData = new FormData();
                formData.append('video', modalFile);
                formData.append('title', lectureName);
                formData.append('subjectId', targetSubjectId);
                await uploadVideo(formData);
            }

            await mutateVideos();
            setIsConfigModalOpen(false);
            setInputUrl('');
            setInputTitle('');
            setModalFile(null);

            const assignedSectionName =
                modalSectionType === 'new'
                    ? modalNewSectionName.trim()
                    : subjectsMap[targetSubjectId]?.name || 'Course Section';

            setNotification({
                type: 'success',
                text: `Lecture "${lectureName}" successfully added to section "${assignedSectionName}"!`,
            });
        } catch (err) {
            console.error('Error saving lecture video:', err);
            setModalError(
                err.response?.data?.message ||
                    err.message ||
                    'Failed to process lecture video. Please try again.'
            );
        } finally {
            setModalSubmitting(false);
        }
    };

    // Filter videos list
    const filteredVideos = useMemo(() => {
        return videos.filter((v) => {
            const matchesQuery =
                !searchQuery.trim() ||
                (v.title && v.title.toLowerCase().includes(searchQuery.toLowerCase())) ||
                (v.url && v.url.toLowerCase().includes(searchQuery.toLowerCase()));

            const matchesSubject = filterSubjectId === 'all' || v.subjectId === filterSubjectId;

            const matchesStatus =
                filterStatus === 'all' ||
                (filterStatus === 'completed' && (v.status === 'completed' || v.status === 'ready')) ||
                (filterStatus === 'processing' && (v.status === 'processing' || v.status === 'queued')) ||
                (filterStatus === 'failed' && v.status === 'failed');

            return matchesQuery && matchesSubject && matchesStatus;
        });
    }, [videos, searchQuery, filterSubjectId, filterStatus]);

    const ytPreviewThumb = modalSource === 'youtube' ? getYouTubeThumbnail(modalUrl) : null;

    return (
        <div className="space-y-8 pb-12">
            {/* Header Section */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                            <span className="material-symbols-outlined text-[24px]">video_library</span>
                        </div>
                        <h2 className="font-headline-lg text-2xl md:text-3xl font-bold text-on-surface">
                            Video Library
                        </h2>
                    </div>
                    <p className="text-on-surface-variant text-sm mt-1">
                        Turn video lectures and course recordings into interactive transcripts, AI summaries, and study tools organized by section.
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <span className="px-3.5 py-1.5 rounded-full bg-surface-container border border-outline-variant text-xs font-semibold text-on-surface">
                        {videos.length} {videos.length === 1 ? 'Video' : 'Videos'}
                    </span>
                    {subjects.length > 0 && (
                        <span className="px-3.5 py-1.5 rounded-full bg-primary/10 text-primary text-xs font-semibold">
                            {subjects.length} Sections
                        </span>
                    )}
                </div>
            </div>

            {/* Notification Banner */}
            {notification && (
                <div
                    className={`p-4 rounded-xl border flex items-center gap-3 transition-all duration-300 animate-fadeIn ${
                        notification.type === 'success'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                    }`}
                >
                    <span className="material-symbols-outlined text-[20px]">
                        {notification.type === 'success' ? 'check_circle' : 'error'}
                    </span>
                    <span className="text-sm font-medium flex-1">{notification.text}</span>
                    <button
                        type="button"
                        onClick={() => setNotification(null)}
                        className="p-1 hover:bg-black/5 rounded-lg"
                    >
                        <span className="material-symbols-outlined text-[18px]">close</span>
                    </button>
                </div>
            )}

            {/* Hero Ingestion Box */}
            <div className="bg-gradient-to-br from-primary via-indigo-700 to-purple-800 p-6 md:p-10 rounded-3xl text-white shadow-xl space-y-6 relative overflow-hidden">
                {/* Background decorative blurs */}
                <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 bg-white/10 rounded-full blur-2xl pointer-events-none" />
                <div className="absolute bottom-0 left-1/3 -mb-12 w-48 h-48 bg-purple-400/20 rounded-full blur-xl pointer-events-none" />

                <div className="relative z-10 max-w-3xl mx-auto text-center space-y-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold backdrop-blur-sm border border-white/20">
                        <span className="material-symbols-outlined text-[16px]">auto_awesome</span>
                        AI Lecture Assistant
                    </span>
                    <h3 className="font-headline-md text-2xl md:text-3xl font-extrabold tracking-tight">
                        Turn Lectures into Study Guides
                    </h3>
                    <p className="text-white/80 text-sm max-w-xl mx-auto">
                        Paste a YouTube link or upload lecture recordings. You can assign each lecture to an existing course section or create a new section.
                    </p>
                </div>

                {/* Tab Switcher */}
                <div className="relative z-10 flex justify-center">
                    <div className="inline-flex bg-black/20 p-1 rounded-xl backdrop-blur-md border border-white/20">
                        <button
                            type="button"
                            onClick={() => setBannerMode('youtube')}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs md:text-sm font-bold transition-all ${
                                bannerMode === 'youtube'
                                    ? 'bg-white text-primary shadow-md'
                                    : 'text-white/80 hover:text-white'
                            }`}
                        >
                            <span className="material-symbols-outlined text-[18px]">smart_display</span>
                            YouTube Lecture
                        </button>
                        <button
                            type="button"
                            onClick={() => setBannerMode('upload')}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs md:text-sm font-bold transition-all ${
                                bannerMode === 'upload'
                                    ? 'bg-white text-primary shadow-md'
                                    : 'text-white/80 hover:text-white'
                            }`}
                        >
                            <span className="material-symbols-outlined text-[18px]">upload_file</span>
                            Upload Recording
                        </button>
                    </div>
                </div>

                {/* Ingestion Inputs */}
                <div className="relative z-10 max-w-2xl mx-auto bg-white/10 backdrop-blur-xl p-5 md:p-6 rounded-2xl border border-white/20 shadow-2xl">
                    {bannerMode === 'youtube' ? (
                        <form onSubmit={handleInitiateYoutube} className="space-y-4">
                            <div className="flex flex-col sm:flex-row gap-3">
                                <div className="relative flex-1">
                                    <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-[20px]">
                                        link
                                    </span>
                                    <input
                                        type="url"
                                        value={inputUrl}
                                        onChange={(e) => setInputUrl(e.target.value)}
                                        placeholder="Paste YouTube URL (e.g. https://www.youtube.com/watch?v=...)"
                                        className="w-full bg-white pl-10 pr-4 py-3 rounded-xl text-on-surface text-sm focus:outline-none focus:ring-2 focus:ring-white shadow-inner"
                                        required
                                    />
                                </div>
                                <button
                                    type="submit"
                                    className="bg-white hover:bg-slate-100 text-primary px-6 py-3 rounded-xl font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2 flex-shrink-0"
                                >
                                    <span className="material-symbols-outlined text-[18px]">play_arrow</span>
                                    <span>Process</span>
                                </button>
                            </div>
                            <p className="text-xs text-white/70 text-center">
                                When you click Process, you'll be asked to name the lecture and pick or create its course section.
                            </p>
                        </form>
                    ) : (
                        <div className="space-y-4">
                            <div className="border-2 border-dashed border-white/30 hover:border-white/60 rounded-xl p-6 text-center cursor-pointer transition-colors bg-white/5">
                                <input
                                    type="file"
                                    id="video-upload-file-banner"
                                    accept="video/mp4,video/webm,video/quicktime,video/mkv"
                                    onChange={handleFileSelected}
                                    className="hidden"
                                />
                                <label htmlFor="video-upload-file-banner" className="cursor-pointer block">
                                    <span className="material-symbols-outlined text-[36px] text-white/80 mb-2">
                                        cloud_upload
                                    </span>
                                    <div className="text-sm font-semibold text-white">
                                        Click to select video recording (.mp4, .webm, .mov)
                                    </div>
                                    <div className="text-xs text-white/60 mt-1">
                                        Selecting a file will prompt you to name it and choose its section.
                                    </div>
                                </label>
                            </div>
                        </div>
                    )}
                </div>

                {/* Quick Sample Lectures */}
                <div className="relative z-10 max-w-2xl mx-auto flex flex-wrap items-center justify-center gap-2 text-xs text-white/80">
                    <span className="font-semibold text-white/90">Try a sample:</span>
                    {SAMPLE_LECTURES.map((sample, idx) => (
                        <button
                            key={idx}
                            type="button"
                            onClick={() => handleSampleClick(sample)}
                            className="bg-white/15 hover:bg-white/25 px-2.5 py-1 rounded-full border border-white/20 transition-colors text-white font-medium"
                        >
                            {sample.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* Controls: Search, Subject Filter, Status Filter */}
            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 bg-surface-container/60 p-4 rounded-2xl border border-outline-variant">
                {/* Search Bar */}
                <div className="relative flex-1 max-w-md">
                    <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]">
                        search
                    </span>
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search video lectures by title..."
                        className="w-full bg-surface pl-10 pr-4 py-2.5 rounded-xl border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary shadow-sm"
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
                        >
                            <span className="material-symbols-outlined text-[18px]">cancel</span>
                        </button>
                    )}
                </div>

                {/* Filters */}
                <div className="flex flex-wrap items-center gap-3">
                    {/* Subject / Section Filter */}
                    <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-on-surface-variant">Section:</span>
                        <select
                            value={filterSubjectId}
                            onChange={(e) => setFilterSubjectId(e.target.value)}
                            className="bg-surface text-on-surface border border-outline-variant px-3 py-2 rounded-xl text-xs font-medium focus:outline-none focus:border-primary shadow-sm"
                        >
                            <option value="all">All Sections</option>
                            {subjects.map((s) => (
                                <option key={s._id} value={s._id}>
                                    {s.name}
                                </option>
                            ))}
                        </select>
                    </div>

                    {/* Status Filter */}
                    <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-on-surface-variant">Status:</span>
                        <select
                            value={filterStatus}
                            onChange={(e) => setFilterStatus(e.target.value)}
                            className="bg-surface text-on-surface border border-outline-variant px-3 py-2 rounded-xl text-xs font-medium focus:outline-none focus:border-primary shadow-sm"
                        >
                            <option value="all">All Statuses</option>
                            <option value="completed">Ready</option>
                            <option value="processing">Processing</option>
                            <option value="failed">Failed</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* Video Cards Grid / Empty States */}
            {videosLoading ? (
                /* Skeleton loader */
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                    {[1, 2, 3, 4].map((n) => (
                        <div
                            key={n}
                            className="bg-white border border-outline-variant rounded-2xl overflow-hidden shadow-sm animate-pulse"
                        >
                            <div className="h-44 bg-slate-200" />
                            <div className="p-5 space-y-3">
                                <div className="h-3 w-1/3 bg-slate-200 rounded" />
                                <div className="h-5 w-4/5 bg-slate-200 rounded" />
                                <div className="h-3 w-1/2 bg-slate-200 rounded pt-3" />
                            </div>
                        </div>
                    ))}
                </div>
            ) : filteredVideos.length > 0 ? (
                /* Real Dynamic Video Grid */
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                    {filteredVideos.map((video) => (
                        <VideoCard
                            key={video._id}
                            video={video}
                            subjectName={subjectsMap[video.subjectId]?.name || 'Course Section'}
                            onClick={() => navigate(`/videos/${video._id}`)}
                        />
                    ))}
                </div>
            ) : (
                /* Clean Empty State */
                <div className="bg-surface border border-dashed border-outline-variant rounded-3xl p-12 text-center max-w-xl mx-auto space-y-4">
                    <div className="w-16 h-16 rounded-2xl bg-primary/10 text-primary mx-auto flex items-center justify-center">
                        <span className="material-symbols-outlined text-[36px]">video_library</span>
                    </div>
                    <div className="space-y-1">
                        <h4 className="font-headline-sm text-lg font-bold text-on-surface">
                            {searchQuery || filterSubjectId !== 'all' || filterStatus !== 'all'
                                ? 'No matching lectures found'
                                : 'No videos in your library yet'}
                        </h4>
                        <p className="text-on-surface-variant text-sm max-w-md mx-auto">
                            {searchQuery || filterSubjectId !== 'all' || filterStatus !== 'all'
                                ? 'Try adjusting your search query or filters to find what you need.'
                                : 'Paste a YouTube video link or upload a course lecture recording above to begin generating AI transcripts and study materials.'}
                        </p>
                    </div>

                    {searchQuery || filterSubjectId !== 'all' || filterStatus !== 'all' ? (
                        <button
                            type="button"
                            onClick={() => {
                                setSearchQuery('');
                                setFilterSubjectId('all');
                                setFilterStatus('all');
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-surface-container text-xs font-bold text-primary hover:bg-surface-container-high transition-colors"
                        >
                            <span className="material-symbols-outlined text-[16px]">clear_all</span>
                            Reset Filters
                        </button>
                    ) : (
                        <div className="pt-2">
                            <button
                                type="button"
                                onClick={() => handleSampleClick(SAMPLE_LECTURES[0])}
                                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-white text-xs font-bold shadow hover:bg-primary/90 transition-all"
                            >
                                <span className="material-symbols-outlined text-[18px]">add_circle</span>
                                Paste Sample Deep Learning Lecture
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* ========================================================================= */}
            {/* LECTURE CONFIGURATION MODAL (Asks for Lecture Name & Section)               */}
            {/* ========================================================================= */}
            {isConfigModalOpen && (
                <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
                    <div className="bg-surface dark:bg-slate-900 border border-outline-variant w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                        {/* Modal Header */}
                        <div className="p-6 pb-4 border-b border-outline-variant flex items-center justify-between bg-surface-container/40">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                                    <span className="material-symbols-outlined text-[24px]">topic</span>
                                </div>
                                <div>
                                    <h3 className="font-headline-sm text-lg font-bold text-on-surface">
                                        Add Lecture to Section
                                    </h3>
                                    <p className="text-xs text-on-surface-variant">
                                        Name this lecture and choose its course section.
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsConfigModalOpen(false)}
                                disabled={modalSubmitting}
                                className="p-1.5 text-on-surface-variant hover:text-on-surface hover:bg-surface-container rounded-lg transition-colors"
                            >
                                <span className="material-symbols-outlined text-[20px]">close</span>
                            </button>
                        </div>

                        {/* Modal Form */}
                        <form onSubmit={handleConfirmAddVideo} className="p-6 space-y-5 overflow-y-auto custom-scrollbar">
                            {/* Error Alert */}
                            {modalError && (
                                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-center gap-2">
                                    <span className="material-symbols-outlined text-[18px]">error</span>
                                    <span>{modalError}</span>
                                </div>
                            )}

                            {/* Lecture Source Summary / Thumbnail */}
                            <div className="bg-surface-container p-3.5 rounded-2xl border border-outline-variant flex items-center gap-3">
                                {modalSource === 'youtube' ? (
                                    <>
                                        {ytPreviewThumb ? (
                                            <img
                                                src={ytPreviewThumb}
                                                alt="YouTube Preview"
                                                className="w-16 h-12 object-cover rounded-lg border border-outline-variant flex-shrink-0"
                                            />
                                        ) : (
                                            <div className="w-16 h-12 bg-red-600/10 text-red-600 rounded-lg flex items-center justify-center flex-shrink-0">
                                                <span className="material-symbols-outlined text-[24px]">smart_display</span>
                                            </div>
                                        )}
                                        <div className="min-w-0 flex-1">
                                            <span className="inline-block px-2 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold uppercase tracking-wider mb-0.5">
                                                YouTube
                                            </span>
                                            <p className="text-xs text-on-surface-variant truncate font-mono">
                                                {modalUrl}
                                            </p>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <div className="w-14 h-12 bg-primary/10 text-primary rounded-lg flex items-center justify-center flex-shrink-0">
                                            <span className="material-symbols-outlined text-[24px]">video_file</span>
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <span className="inline-block px-2 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-bold uppercase tracking-wider mb-0.5">
                                                Local Recording
                                            </span>
                                            <p className="text-xs font-medium text-on-surface truncate">
                                                {modalFile?.name}
                                            </p>
                                            <p className="text-[11px] text-on-surface-variant">
                                                {modalFile ? `${(modalFile.size / (1024 * 1024)).toFixed(1)} MB` : ''}
                                            </p>
                                        </div>
                                    </>
                                )}
                            </div>

                            {/* Step 1: Lecture Name */}
                            <div className="space-y-1.5">
                                <label className="block text-xs font-bold text-on-surface">
                                    Lecture Name / Title <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    value={modalLectureName}
                                    onChange={(e) => setModalLectureName(e.target.value)}
                                    placeholder="e.g. Lecture 4: Neural Networks & Backpropagation"
                                    className="w-full bg-surface border border-outline-variant px-3.5 py-2.5 rounded-xl text-sm text-on-surface focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary shadow-sm"
                                    required
                                    autoFocus
                                />
                                <p className="text-[11px] text-on-surface-variant">
                                    This title will appear on the video card and in your study notes.
                                </p>
                            </div>

                            {/* Step 2: Choose / Create Section */}
                            <div className="space-y-2 pt-2 border-t border-outline-variant/60">
                                <label className="block text-xs font-bold text-on-surface">
                                    Select or Add Section <span className="text-rose-500">*</span>
                                </label>

                                {/* Section Type Segmented Switcher */}
                                <div className="grid grid-cols-2 gap-2 p-1 bg-surface-container rounded-xl">
                                    <button
                                        type="button"
                                        onClick={() => setModalSectionType('existing')}
                                        className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                                            modalSectionType === 'existing'
                                                ? 'bg-white dark:bg-slate-800 text-primary shadow-sm'
                                                : 'text-on-surface-variant hover:text-on-surface'
                                        }`}
                                    >
                                        <span className="material-symbols-outlined text-[16px]">folder</span>
                                        <span>Existing Section</span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setModalSectionType('new')}
                                        className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                                            modalSectionType === 'new'
                                                ? 'bg-white dark:bg-slate-800 text-primary shadow-sm'
                                                : 'text-on-surface-variant hover:text-on-surface'
                                        }`}
                                    >
                                        <span className="material-symbols-outlined text-[16px]">add_circle</span>
                                        <span>Create New Section</span>
                                    </button>
                                </div>

                                {/* Option A: Select Existing Section */}
                                {modalSectionType === 'existing' ? (
                                    <div className="space-y-1.5 pt-1">
                                        {subjects.length > 0 ? (
                                            <div className="relative">
                                                <select
                                                    value={modalSelectedSubjectId}
                                                    onChange={(e) => setModalSelectedSubjectId(e.target.value)}
                                                    className="w-full bg-surface border border-outline-variant px-3.5 py-2.5 rounded-xl text-sm font-medium text-on-surface focus:outline-none focus:border-primary shadow-sm appearance-none"
                                                    required
                                                >
                                                    {subjects.map((s) => (
                                                        <option key={s._id} value={s._id}>
                                                            {s.name}
                                                        </option>
                                                    ))}
                                                </select>
                                                <span className="material-symbols-outlined absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-on-surface-variant text-[20px]">
                                                    expand_more
                                                </span>
                                            </div>
                                        ) : (
                                            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs">
                                                No existing sections found. Switch to "Create New Section" above to add your first course section.
                                            </div>
                                        )}
                                        <p className="text-[11px] text-on-surface-variant">
                                            Choose an existing course/subject for this video.
                                        </p>
                                    </div>
                                ) : (
                                    /* Option B: Create New Section */
                                    <div className="space-y-1.5 pt-1 animate-fadeIn">
                                        <input
                                            type="text"
                                            value={modalNewSectionName}
                                            onChange={(e) => setModalNewSectionName(e.target.value)}
                                            placeholder="Enter new section name (e.g. Deep Learning, Module 1...)"
                                            className="w-full bg-surface border border-outline-variant px-3.5 py-2.5 rounded-xl text-sm text-on-surface focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary shadow-sm"
                                            required
                                        />
                                        <p className="text-[11px] text-on-surface-variant">
                                            This new section will be created under {activeSemester ? `Semester ${activeSemester.number}` : 'your active semester'}.
                                        </p>
                                    </div>
                                )}
                            </div>

                            {/* Modal Actions */}
                            <div className="pt-4 border-t border-outline-variant flex items-center justify-end gap-3">
                                <button
                                    type="button"
                                    onClick={() => setIsConfigModalOpen(false)}
                                    disabled={modalSubmitting}
                                    className="px-4 py-2.5 rounded-xl text-xs font-bold text-on-surface-variant hover:bg-surface-container transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={modalSubmitting}
                                    className="px-6 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-white text-xs font-bold shadow-md transition-all flex items-center gap-2 disabled:opacity-60"
                                >
                                    {modalSubmitting ? (
                                        <>
                                            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                            <span>Processing...</span>
                                        </>
                                    ) : (
                                        <>
                                            <span className="material-symbols-outlined text-[18px]">check_circle</span>
                                            <span>
                                                {modalSectionType === 'new'
                                                    ? 'Create Section & Add Video'
                                                    : 'Confirm & Add Video'}
                                            </span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default VideoLibraryPage;
