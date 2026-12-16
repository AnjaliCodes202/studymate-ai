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
        isLoading: videosLoading,
        mutate: mutateVideos,
    } = useSWR('videos', getVideos, {
        refreshInterval: (currentVideos) =>
            currentVideos?.some((v) => v.status === 'processing' || v.status === 'queued') ? 3000 : 0,
    });

    const {
        data: subjects = [],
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
        <div className="space-y-7 pb-12">
            {/* Header Section */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-border-subtle">
                <div>
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-violet-500/12 text-violet-500 dark:text-violet-400 flex items-center justify-center">
                            <span className="material-symbols-outlined text-[20px]">video_library</span>
                        </div>
                        <h2 className="text-2xl md:text-3xl font-bold text-on-surface tracking-tight">
                            Video Library
                        </h2>
                    </div>
                    <p className="text-on-surface-variant text-xs sm:text-sm mt-1.5">
                        Turn video lectures and recordings into transcripts, AI summaries, and study tools by section.
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-full bg-surface-subtle text-xs font-mono font-medium text-on-surface">
                        {videos.length} {videos.length === 1 ? 'Video' : 'Videos'}
                    </span>
                    {subjects.length > 0 && (
                        <span className="px-3 py-1 rounded-full bg-violet-500/12 text-violet-600 dark:text-violet-300 text-xs font-mono font-medium">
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
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border-emerald-500/25'
                            : 'bg-rose-500/10 text-rose-600 dark:text-rose-300 border-rose-500/25'
                    }`}
                >
                    <span className="material-symbols-outlined text-[20px]">
                        {notification.type === 'success' ? 'check_circle' : 'error'}
                    </span>
                    <span className="text-sm font-medium flex-1">{notification.text}</span>
                    <button
                        type="button"
                        onClick={() => setNotification(null)}
                        className="p-1 hover:bg-black/10 rounded-lg"
                    >
                        <span className="material-symbols-outlined text-[18px]">close</span>
                    </button>
                </div>
            )}

            {/* Clean Single-Surface Ingestion Card */}
            <div className="bw-card p-6 md:p-8 space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-violet-500 dark:text-violet-400">
                            AI Video Parsing
                        </span>
                        <h3 className="text-xl md:text-2xl font-bold tracking-tight text-on-surface mt-1">
                            Turn lectures into study guides
                        </h3>
                        <p className="text-xs text-on-surface-variant mt-1 max-w-lg">
                            Paste a YouTube link or upload a recording, then assign it to a course section.
                        </p>
                    </div>

                    {/* Tab Switcher */}
                    <div className="inline-flex bg-surface-subtle p-1 rounded-xl self-start">
                        <button
                            type="button"
                            onClick={() => setBannerMode('youtube')}
                            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                bannerMode === 'youtube'
                                    ? 'bg-gradient-to-r from-[#8942E5] to-[#AC6AFF] text-white shadow-sm'
                                    : 'text-on-surface-variant hover:text-on-surface'
                            }`}
                        >
                            <span className="material-symbols-outlined text-[16px]">smart_display</span>
                            YouTube Lecture
                        </button>
                        <button
                            type="button"
                            onClick={() => setBannerMode('upload')}
                            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                bannerMode === 'upload'
                                    ? 'bg-gradient-to-r from-[#8942E5] to-[#AC6AFF] text-white shadow-sm'
                                    : 'text-on-surface-variant hover:text-on-surface'
                            }`}
                        >
                            <span className="material-symbols-outlined text-[16px]">upload_file</span>
                            Upload Recording
                        </button>
                    </div>
                </div>

                {/* Direct Ingestion Input (no nested boxes) */}
                {bannerMode === 'youtube' ? (
                    <form onSubmit={handleInitiateYoutube} className="space-y-3">
                        <div className="flex flex-col sm:flex-row gap-2.5">
                            <div className="relative flex-1">
                                <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]">
                                    link
                                </span>
                                <input
                                    type="url"
                                    value={inputUrl}
                                    onChange={(e) => setInputUrl(e.target.value)}
                                    placeholder="Paste YouTube URL (e.g. https://www.youtube.com/watch?v=...)"
                                    className="w-full bg-surface-subtle pl-10 pr-4 py-3 rounded-xl border border-border-subtle text-on-surface text-xs focus:outline-none focus:border-violet-500 transition-colors"
                                    required
                                />
                            </div>
                            <button
                                type="submit"
                                className="btn-cobalt px-6 py-3 shrink-0"
                            >
                                <span className="material-symbols-outlined text-[16px]">play_arrow</span>
                                <span>Process</span>
                            </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-on-surface-variant">
                            <span className="font-mono text-[11px] text-on-surface-variant">Try a sample:</span>
                            {SAMPLE_LECTURES.map((sample, idx) => (
                                <button
                                    key={idx}
                                    type="button"
                                    onClick={() => handleSampleClick(sample)}
                                    className="bg-surface-subtle hover:bg-surface-hover text-on-surface text-[11px] font-medium px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                                >
                                    {sample.label}
                                </button>
                            ))}
                        </div>
                    </form>
                ) : (
                    <div className="border border-dashed border-border-subtle hover:border-violet-500/60 rounded-xl p-6 text-center cursor-pointer transition-colors bg-surface-subtle/50">
                        <input
                            type="file"
                            id="video-upload-file-banner"
                            accept="video/mp4,video/webm,video/quicktime,video/mkv"
                            onChange={handleFileSelected}
                            className="hidden"
                        />
                        <label htmlFor="video-upload-file-banner" className="cursor-pointer block">
                            <span className="material-symbols-outlined text-[30px] text-violet-400 mb-1.5">
                                cloud_upload
                            </span>
                            <div className="text-xs font-semibold text-on-surface">
                                Click to select video recording (.mp4, .webm, .mov)
                            </div>
                            <div className="text-[11px] text-on-surface-variant mt-1">
                                Selecting a file will prompt you to name it and choose its section.
                            </div>
                        </label>
                    </div>
                )}
            </div>

            {/* Clean Inline Search & Filter Controls */}
            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                {/* Search Bar */}
                <div className="relative flex-1 max-w-md">
                    <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]">
                        search
                    </span>
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search video lectures by title..."
                        className="w-full bg-surface-card pl-9 pr-8 py-2.5 rounded-xl border border-border-subtle text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:border-violet-500 transition-colors"
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
                        >
                            <span className="material-symbols-outlined text-[16px]">cancel</span>
                        </button>
                    )}
                </div>

                {/* Filters */}
                <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono uppercase tracking-wider text-on-surface-variant">Section:</span>
                        <select
                            value={filterSubjectId}
                            onChange={(e) => setFilterSubjectId(e.target.value)}
                            className="bg-surface-card text-on-surface border border-border-subtle px-3 py-2 rounded-xl text-xs focus:outline-none focus:border-violet-500 font-medium"
                        >
                            <option value="all">All Sections</option>
                            {subjects.map((s) => (
                                <option key={s._id} value={s._id}>
                                    {s.name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono uppercase tracking-wider text-on-surface-variant">Status:</span>
                        <select
                            value={filterStatus}
                            onChange={(e) => setFilterStatus(e.target.value)}
                            className="bg-surface-card text-on-surface border border-border-subtle px-3 py-2 rounded-xl text-xs focus:outline-none focus:border-violet-500 font-medium"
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
                            className="bw-card p-0 overflow-hidden animate-pulse"
                        >
                            <div className="h-44 bg-surface-subtle" />
                            <div className="p-5 space-y-3">
                                <div className="h-3 w-1/3 bg-surface-subtle rounded" />
                                <div className="h-5 w-4/5 bg-surface-subtle rounded" />
                                <div className="h-3 w-1/2 bg-surface-subtle rounded pt-3" />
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
                <div className="bw-card p-12 text-center max-w-xl mx-auto space-y-4">
                    <div className="w-12 h-12 rounded-2xl bg-violet-500/12 text-violet-500 dark:text-violet-400 mx-auto flex items-center justify-center">
                        <span className="material-symbols-outlined text-[24px]">video_library</span>
                    </div>
                    <div className="space-y-1">
                        <h4 className="text-lg font-bold text-on-surface">
                            {searchQuery || filterSubjectId !== 'all' || filterStatus !== 'all'
                                ? 'No matching lectures found'
                                : 'No videos in your library yet'}
                        </h4>
                        <p className="text-on-surface-variant text-xs sm:text-sm max-w-md mx-auto">
                            {searchQuery || filterSubjectId !== 'all' || filterStatus !== 'all'
                                ? 'Try adjusting your search query or filters to find what you need.'
                                : 'Paste a YouTube video link or upload a lecture recording above to begin generating transcripts and study guides.'}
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
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-surface-subtle text-xs font-semibold text-violet-500 hover:bg-violet-500/10 transition-colors cursor-pointer"
                        >
                            <span className="material-symbols-outlined text-[16px]">clear_all</span>
                            Reset Filters
                        </button>
                    ) : (
                        <div className="pt-2">
                            <button
                                type="button"
                                onClick={() => handleSampleClick(SAMPLE_LECTURES[0])}
                                className="btn-cobalt"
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
                <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
                    <div className="bg-surface-card border border-border-subtle w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                        {/* Modal Header */}
                        <div className="p-6 pb-4 border-b border-border-subtle flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-violet-500/12 text-violet-500 dark:text-violet-400 flex items-center justify-center">
                                    <span className="material-symbols-outlined text-[22px]">topic</span>
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-on-surface">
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
                                className="p-1.5 text-on-surface-variant hover:text-on-surface hover:bg-surface-subtle rounded-lg transition-colors"
                            >
                                <span className="material-symbols-outlined text-[20px]">close</span>
                            </button>
                        </div>

                        {/* Modal Form */}
                        <form onSubmit={handleConfirmAddVideo} className="p-6 space-y-5 overflow-y-auto custom-scrollbar">
                            {/* Error Alert */}
                            {modalError && (
                                <div className="p-3 bg-rose-500/15 border border-rose-500/35 text-rose-400 rounded-xl text-xs flex items-center gap-2">
                                    <span className="material-symbols-outlined text-[18px]">error</span>
                                    <span>{modalError}</span>
                                </div>
                            )}

                            {/* Lecture Source Summary / Thumbnail */}
                            <div className="bg-surface-subtle p-3.5 rounded-xl border border-border-subtle flex items-center gap-3">
                                {modalSource === 'youtube' ? (
                                    <>
                                        {ytPreviewThumb ? (
                                            <img
                                                src={ytPreviewThumb}
                                                alt="YouTube Preview"
                                                className="w-16 h-12 object-cover rounded-lg border border-border-subtle flex-shrink-0"
                                            />
                                        ) : (
                                            <div className="w-16 h-12 bg-red-600/15 text-red-500 rounded-lg flex items-center justify-center flex-shrink-0">
                                                <span className="material-symbols-outlined text-[24px]">smart_display</span>
                                            </div>
                                        )}
                                        <div className="min-w-0 flex-1">
                                            <span className="inline-block px-2 py-0.5 rounded bg-red-500/15 text-red-400 text-[10px] font-mono font-bold uppercase tracking-wider mb-0.5">
                                                YouTube
                                            </span>
                                            <p className="text-xs text-on-surface-variant truncate font-mono">
                                                {modalUrl}
                                            </p>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <div className="w-14 h-12 bg-violet-500/15 text-violet-400 rounded-lg flex items-center justify-center flex-shrink-0">
                                            <span className="material-symbols-outlined text-[24px]">video_file</span>
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <span className="inline-block px-2 py-0.5 rounded bg-violet-500/15 text-violet-400 text-[10px] font-mono font-bold uppercase tracking-wider mb-0.5">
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
                                <label className="block text-xs font-semibold text-on-surface">
                                    Lecture Name / Title <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    value={modalLectureName}
                                    onChange={(e) => setModalLectureName(e.target.value)}
                                    placeholder="e.g. Lecture 4: Neural Networks & Backpropagation"
                                    className="w-full bg-surface-subtle border border-border-subtle px-3.5 py-2.5 rounded-xl text-sm text-on-surface focus:outline-none focus:border-violet-500"
                                    required
                                    autoFocus
                                />
                                <p className="text-[11px] text-on-surface-variant">
                                    This title will appear on the video card and in your study notes.
                                </p>
                            </div>

                            {/* Step 2: Choose / Create Section */}
                            <div className="space-y-2 pt-3 border-t border-border-subtle">
                                <label className="block text-xs font-semibold text-on-surface">
                                    Select or Add Section <span className="text-rose-500">*</span>
                                </label>

                                {/* Section Type Segmented Switcher */}
                                <div className="grid grid-cols-2 gap-2 p-1 bg-surface-subtle rounded-xl">
                                    <button
                                        type="button"
                                        onClick={() => setModalSectionType('existing')}
                                        className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                                            modalSectionType === 'existing'
                                                ? 'bg-gradient-to-r from-[#8942E5] to-[#AC6AFF] text-white shadow-sm'
                                                : 'text-on-surface-variant hover:text-on-surface'
                                        }`}
                                    >
                                        <span className="material-symbols-outlined text-[16px]">folder</span>
                                        <span>Existing Section</span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setModalSectionType('new')}
                                        className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                                            modalSectionType === 'new'
                                                ? 'bg-gradient-to-r from-[#8942E5] to-[#AC6AFF] text-white shadow-sm'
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
                                                    className="w-full bg-surface-subtle border border-border-subtle px-3.5 py-2.5 rounded-xl text-sm font-medium text-on-surface focus:outline-none focus:border-violet-500 appearance-none"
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
                                            <div className="p-3 bg-amber-500/15 border border-amber-500/30 rounded-xl text-amber-300 text-xs">
                                                No existing sections found. Switch to &quot;Create New Section&quot; above to add your first course section.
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
                                            className="w-full bg-surface-subtle border border-border-subtle px-3.5 py-2.5 rounded-xl text-sm text-on-surface focus:outline-none focus:border-violet-500"
                                            required
                                        />
                                        <p className="text-[11px] text-on-surface-variant">
                                            This new section will be created under {activeSemester ? `Semester ${activeSemester.number}` : 'your active semester'}.
                                        </p>
                                    </div>
                                )}
                            </div>

                            {/* Modal Actions */}
                            <div className="pt-4 border-t border-border-subtle flex items-center justify-end gap-3">
                                <button
                                    type="button"
                                    onClick={() => setIsConfigModalOpen(false)}
                                    disabled={modalSubmitting}
                                    className="px-4 py-2.5 rounded-xl text-xs font-semibold text-on-surface-variant hover:bg-surface-subtle transition-colors cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={modalSubmitting}
                                    className="btn-cobalt px-6 py-2.5 disabled:opacity-60"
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
