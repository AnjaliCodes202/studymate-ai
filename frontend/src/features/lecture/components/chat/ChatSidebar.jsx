import useSWR from 'swr';
import { getLecture } from '../../../../services/lectureApi.js';
import { useNavigate } from 'react-router-dom';

const ChatSidebar = ({ lectureId }) => {
    const navigate = useNavigate();
    const fetcher = async (id) => {
        const result = await getLecture(id);
        return result?.data;
    };
    const { data: lectureData } = useSWR(lectureId ? ['lecture', lectureId] : null, () => fetcher(lectureId));

    const summary = lectureData?.structuredSummary?.overview || 'No summary available.';
    const keyConcepts = lectureData?.structuredSummary?.keyConcepts || [];
    const lectureTitle = lectureData?.title || 'Loading...';
    return (
        <div className="w-full lg:w-[320px] shrink-0 flex flex-col gap-6 overflow-y-auto custom-scrollbar pr-1 pb-4">
            {/* Lecture Context Title */}
            <div>
                <h3 className="font-headline-sm font-bold text-on-surface">Lecture Context</h3>
                <p className="text-on-surface-variant text-sm mt-1">{lectureTitle}</p>
            </div>

            {/* Summary Card */}
            <div className="bg-white border border-outline-variant rounded-xl p-5 shadow-sm">
                <h4 className="flex items-center gap-2 font-label-md font-bold uppercase tracking-wider text-[#6b4eff] mb-3">
                    <span className="material-symbols-outlined text-[18px]">auto_awesome</span> Summary
                </h4>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                    {summary}
                </p>
            </div>

            {/* Key Concepts Card */}
            <div className="bg-white border border-outline-variant rounded-xl p-5 shadow-sm">
                <h4 className="flex items-center gap-2 font-label-md font-bold uppercase tracking-wider text-[#6b4eff] mb-3">
                    <span className="material-symbols-outlined text-[18px]">lightbulb</span> Key Concepts
                </h4>
                <ul className="space-y-3 text-sm text-on-surface-variant">
                    {keyConcepts.length > 0 ? (
                        keyConcepts.map((concept, index) => (
                            <li key={index} className="flex gap-2">
                                <div className="w-1.5 h-1.5 rounded-full bg-[#6b4eff] mt-1.5 shrink-0"></div>
                                <span><strong className="text-on-surface">{concept.title}:</strong> {concept.description}</span>
                            </li>
                        ))
                    ) : (
                        <li className="text-sm text-on-surface-variant">No key concepts extracted.</li>
                    )}
                </ul>
            </div>

            {/* Study Tools Card */}
            <div className="bg-white border border-outline-variant rounded-xl p-5 shadow-sm">
                <h4 className="flex items-center gap-2 font-label-md font-bold uppercase tracking-wider text-[#6b4eff] mb-4">
                    <span className="material-symbols-outlined text-[18px]">extension</span> Study Tools
                </h4>
                <div className="grid grid-cols-2 gap-3">
                    <button onClick={() => navigate(`/flashcards/${lectureId}`)} className="flex flex-col items-center justify-center py-4 px-2 border border-outline-variant rounded-lg hover:border-[#6b4eff] hover:bg-[#6b4eff]/5 transition-all gap-2 text-on-surface">
                        <span className="material-symbols-outlined text-[24px]">style</span>
                        <span className="text-xs font-bold">Flashcards</span>
                    </button>
                    <button onClick={() => navigate(`/quiz/lecture/${lectureId}`)} className="flex flex-col items-center justify-center py-4 px-2 border border-outline-variant bg-[#fcfcff] rounded-lg hover:border-[#6b4eff] hover:bg-[#6b4eff]/5 transition-all gap-2 text-on-surface">
                        <span className="material-symbols-outlined text-[24px]">quiz</span>
                        <span className="text-xs font-bold">Quick Quiz</span>
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ChatSidebar;
