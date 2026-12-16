import { Link, useNavigate, useParams } from 'react-router-dom';
import useSWR from 'swr';
import { getLectureSummary, getLecture, isLecturePending } from '../../../services/lectureApi.js';
import { resolveUploadUrl } from '../../../services/apiConfig.js';

const LectureSummaryPage = () => {
    const navigate = useNavigate();
    const { id } = useParams();
    const lectureId = id;

    const fetcher = async ([, fetchId]) => {
        const result = await getLectureSummary(fetchId);
        if (result.success) {
            return result.data;
        } else {
            throw new Error(result.message || "Failed to load summary.");
        }
    };

    const lectureFetcher = async ([, fetchId]) => {
        const result = await getLecture(fetchId);
        if (result.success) {
            return result.data;
        } else {
            throw new Error(result.message || "Failed to load lecture details.");
        }
    };

    const { data: lectureData } = useSWR(
        lectureId ? ['lectureDetails', lectureId] : null, 
        lectureFetcher,
        { refreshInterval: (data) => isLecturePending(data?.status) ? 5000 : 0 }
    );

    const isProcessing = isLecturePending(lectureData?.status);

    const { 
        data: summaryData, 
        error: fetchError, 
        isLoading: loading 
    } = useSWR(
        (lectureId && !isProcessing) ? ['lectureSummary', lectureId] : null, 
        fetcher
    );

    const error = fetchError ? fetchError.message : null;

    const data = summaryData || {
        overview: "No overview generated.",
        keyConcepts: [],
        terminologies: [],
        examTopics: []
    };

    if (!lectureId) {
        return (
            <div className="anime-hud-card p-8 text-center text-rose-500 max-w-lg mx-auto mt-8 font-semibold text-sm">
                No lecture selected. Please select a lecture from your dashboard.
            </div>
        );
    }

    return (
        <div className="space-y-8 pb-20 relative">
            {/* Editorial Masthead Header */}
            <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-border-subtle">
                <div>
                    <Link to="/semester" className="inline-flex items-center gap-1.5 text-on-surface-variant hover:text-rose-500 text-xs font-semibold mb-3 transition-colors">
                        <span className="material-symbols-outlined text-[16px]">arrow_back</span> Course Materials
                    </Link>
                    <div className="flex flex-wrap items-center gap-3">
                        <h2 className="text-2xl sm:text-4xl text-on-surface font-extrabold tracking-tight">
                            {lectureData?.title || 'Lecture Summary'}
                        </h2>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-rose-500/10 text-rose-500 dark:text-rose-400 border border-rose-500/25">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                            AI Synthesized
                        </span>
                    </div>
                    {data.generatedAt && (
                        <p className="text-xs text-on-surface-variant mt-2 flex items-center gap-2 font-medium">
                            <span>Indexed {new Date(data.generatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                            <span>•</span>
                            <span className="text-lime-600 dark:text-lime-400 font-semibold">Engine: {data.metadata?.model || 'Cognitive Parser'}</span>
                        </p>
                    )}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                    <button 
                        onClick={() => navigate(`/flashcards/${lectureId}`)}
                        className="px-4 py-2.5 rounded-xl border border-border-subtle bg-surface-card hover:bg-surface-subtle hover:border-lime-500/40 text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer shadow-xs text-on-surface"
                    >
                        <span className="material-symbols-outlined text-[18px] text-lime-500">style</span>
                        <span>Flashcards</span>
                    </button>
                    <button 
                        onClick={() => navigate(`/quiz/lecture/${lectureId}`)}
                        className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white text-xs font-bold flex items-center gap-2 shadow-md shadow-rose-500/20 active:scale-[0.99] transition-all cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-[18px]">quiz</span>
                        <span>Practice Quiz</span>
                    </button>
                </div>
            </section>

            {/* Section Tabs Bar */}
            <div className="flex border-b border-border-subtle gap-6 overflow-x-auto custom-scrollbar">
                {['Summary', 'Chat', 'Flashcards', 'Quiz', 'Source File'].map((tab, i) => (
                    <button 
                        key={tab} 
                        className={`pb-3 text-xs uppercase tracking-wider whitespace-nowrap transition-colors relative cursor-pointer font-semibold ${
                            i === 0 
                                ? 'text-rose-500 dark:text-rose-400 font-bold after:content-[\'\'] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-rose-500' 
                                : 'text-on-surface-variant hover:text-on-surface'
                        }`} 
                        onClick={() => {
                            if(tab === 'Chat') navigate(`/lecture/${lectureId}/chat`);
                            if(tab === 'Flashcards') navigate(`/flashcards/${lectureId}`);
                            if(tab === 'Quiz') navigate(`/quiz/lecture/${lectureId}`);
                            if(tab === 'Source File' && lectureData?.fileUrl) {
                                window.open(resolveUploadUrl(lectureData.fileUrl), '_blank');
                            } else if(tab === 'Source File') {
                                alert("Source File is not available yet.");
                            }
                        }}
                    >
                        {tab}
                    </button>
                ))}
            </div>

            {isProcessing || loading ? (
                <div className="anime-hud-card p-10 sm:p-14 text-center">
                    <div className="w-14 h-14 rounded-2xl border border-rose-500/30 flex items-center justify-center mx-auto mb-5 bg-surface-subtle shadow-xs">
                        <span className="material-symbols-outlined text-2xl text-rose-500 animate-spin">
                            sync
                        </span>
                    </div>

                    <h3 className="text-2xl font-bold text-on-surface mb-2">
                        {isProcessing ? 'Synthesizing Lecture Notes…' : 'Loading Publication Summary…'}
                    </h3>
                    <p className="text-xs text-on-surface-variant max-w-md mx-auto mb-8 font-normal leading-relaxed">
                        Extracting core definitions, theoretical frameworks, and generating active recall assessments.
                    </p>

                    {/* Step-by-Step Pipeline */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl mx-auto text-left text-xs">
                        <div className="p-3.5 rounded-xl border border-border-subtle bg-surface-subtle flex items-center gap-2.5">
                            <span className="w-2 h-2 rounded-full bg-lime-500 shrink-0" />
                            <div>
                                <p className="font-semibold text-on-surface">Document Parsing</p>
                                <p className="text-[10px] text-lime-600 dark:text-lime-400 font-bold">Complete</p>
                            </div>
                        </div>

                        <div className="p-3.5 rounded-xl border border-rose-500/40 bg-surface-subtle flex items-center gap-2.5">
                            <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping shrink-0" />
                            <div>
                                <p className="font-semibold text-on-surface">Semantic Extraction</p>
                                <p className="text-[10px] text-rose-500 dark:text-rose-400 font-bold">In Progress</p>
                            </div>
                        </div>

                        <div className="p-3.5 rounded-xl border border-border-subtle bg-surface-subtle/50 flex items-center gap-2.5 opacity-60">
                            <span className="w-2 h-2 rounded-full bg-on-surface-variant shrink-0" />
                            <div>
                                <p className="font-semibold text-on-surface">Recall Deck</p>
                                <p className="text-[10px] text-on-surface-variant font-medium">Queued</p>
                            </div>
                        </div>
                    </div>
                </div>
            ) : lectureData?.status === 'failed' ? (
                <div className="anime-hud-card p-12 text-center text-on-surface-variant flex flex-col items-center justify-center space-y-4">
                    <div className="w-14 h-14 rounded-2xl bg-surface-subtle border border-rose-500/25 flex items-center justify-center text-rose-500 shadow-xs">
                        <span className="material-symbols-outlined text-[30px]">menu_book</span>
                    </div>
                    <p className="text-xl font-bold text-on-surface">Processing did not complete for this lecture.</p>
                    <p className="text-xs text-on-surface-variant max-w-md">Click below to retry parsing this material and generate a structured study guide.</p>
                    <button 
                        onClick={async () => {
                            try {
                                const { reindexLecture } = await import('../../../services/lectureApi.js');
                                await reindexLecture(lectureId);
                                window.location.reload();
                            } catch (err) {
                                console.error("Reindex Error:", err);
                                alert("Failed to start processing: " + (err.response?.data?.message || err.message));
                            }
                        }}
                        className="px-6 py-3 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white text-xs font-bold transition-all shadow-md shadow-rose-500/20 active:scale-[0.99] cursor-pointer"
                    >
                        Generate Summary
                    </button>
                </div>
            ) : error ? (
                <div className="anime-hud-card p-8 text-center text-rose-500 border-rose-500/40">
                    Error: {error}
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                    {/* Left Publication Column */}
                    <div className="lg:col-span-8 space-y-8">
                        {/* Overview Box */}
                        <div className="anime-hud-card p-6 md:p-8 space-y-3">
                            <div className="flex items-center gap-2 pb-3 border-b border-border-subtle">
                                <span className="material-symbols-outlined text-rose-500 text-[18px]">article</span>
                                <h3 className="text-xs uppercase tracking-wider font-bold text-on-surface">
                                    Overview
                                </h3>
                            </div>
                            <p className="text-base md:text-lg text-on-surface leading-relaxed font-normal">
                                {data.overview}
                            </p>
                        </div>

                        {/* Key Concepts Grid */}
                        <div className="space-y-4">
                            <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
                                <h3 className="text-xs uppercase tracking-wider font-bold text-on-surface flex items-center gap-2">
                                    <span className="material-symbols-outlined text-lime-500 text-[16px]">category</span>
                                    Key Concepts
                                </h3>
                                <span className="text-[11px] font-semibold text-on-surface-variant">
                                    {data.keyConcepts?.length || 0} Core Topics
                                </span>
                            </div>
                            {data.keyConcepts && data.keyConcepts.length > 0 ? (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {data.keyConcepts.map((concept, idx) => (
                                        <div key={idx} className="anime-hud-card p-5 space-y-2">
                                            <span className="inline-block px-2.5 py-0.5 bg-rose-500/10 text-rose-500 dark:text-rose-400 text-[10px] font-bold uppercase tracking-wider border border-rose-500/20 rounded-md">
                                                {concept.category}
                                            </span>
                                            <h4 className="font-bold text-sm text-on-surface">{concept.title}</h4>
                                            <p className="text-xs text-on-surface-variant leading-relaxed">{concept.description}</p>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-xs text-on-surface-variant italic">No key concepts found.</p>
                            )}
                        </div>

                        {/* Terminologies & Definitions */}
                        <div className="anime-hud-card overflow-hidden">
                            <div className="flex justify-between items-center px-6 py-3.5 border-b border-border-subtle bg-surface-subtle">
                                <h3 className="text-xs uppercase tracking-wider font-bold text-on-surface">Terminologies & Definitions</h3>
                                <span className="text-xs font-semibold text-on-surface-variant">{data.terminologies?.length || 0} Terms</span>
                            </div>
                            <div className="divide-y divide-border-subtle">
                                {data.terminologies && data.terminologies.map((termObj, idx) => (
                                    <div key={idx} className="flex flex-col md:flex-row gap-4 p-5 hover:bg-surface-subtle transition-colors">
                                        <div className="md:w-1/3 font-bold text-xs text-on-surface">{termObj.term}</div>
                                        <div className="md:w-2/3 text-xs text-on-surface-variant leading-relaxed">{termObj.definition}</div>
                                    </div>
                                ))}
                                {(!data.terminologies || data.terminologies.length === 0) && (
                                    <div className="p-6 text-xs text-on-surface-variant italic">No terminologies found.</div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Right Column */}
                    <div className="lg:col-span-4 space-y-6">
                        {/* Exam Critical Topics Box */}
                        <div className="anime-hud-card p-6 space-y-4">
                            <div className="flex items-center gap-2 pb-3 border-b border-border-subtle">
                                <span className="material-symbols-outlined text-[18px] text-amber-500">priority_high</span>
                                <h3 className="text-xs uppercase tracking-wider font-bold text-on-surface">
                                    Exam Critical Topics
                                </h3>
                            </div>
                            <ul className="space-y-3">
                                {data.examTopics && data.examTopics.map((topic, idx) => (
                                    <li key={idx} className="p-3.5 rounded-xl border border-border-subtle bg-surface-subtle space-y-1">
                                        <div className="flex items-start justify-between gap-2">
                                            <strong className="block text-on-surface text-xs font-bold">{topic.topic}</strong>
                                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-500/10 border border-rose-500/25 text-rose-500 dark:text-rose-400 shrink-0">
                                                High Yield
                                            </span>
                                        </div>
                                        <span className="text-[11px] text-on-surface-variant block">{topic.importance}</span>
                                        <span className="text-[10px] text-on-surface-variant/75 block">Past Exam: {topic.historicalAppearance}</span>
                                    </li>
                                ))}
                            </ul>
                            {(!data.examTopics || data.examTopics.length === 0) && (
                                <p className="text-xs italic text-on-surface-variant">No exam critical topics identified.</p>
                            )}
                        </div>

                        {/* Fast Practice CTA */}
                        <div className="anime-hud-card p-6 text-center space-y-3">
                            <span className="material-symbols-outlined text-3xl text-rose-500">psychology</span>
                            <h4 className="font-bold text-sm text-on-surface">Active Recall Testing</h4>
                            <p className="text-xs text-on-surface-variant leading-relaxed">Reinforce this lecture content using 3D index cards or an adaptive knowledge assessment.</p>
                            <button 
                                onClick={() => navigate(`/quiz/lecture/${lectureId}`)}
                                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white text-xs font-bold shadow-md shadow-rose-500/20 active:scale-[0.99] transition-all cursor-pointer"
                            >
                                Start Quiz Session
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default LectureSummaryPage;
