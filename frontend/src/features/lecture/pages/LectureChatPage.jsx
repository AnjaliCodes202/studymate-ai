import { useParams } from 'react-router-dom';
import useSWR from 'swr';
import ChatRoom from '../components/chat/ChatRoom';
import ChatSidebar from '../components/chat/ChatSidebar';
import { getLecture, isLecturePending } from '../../../services/lectureApi.js';

const LectureChatPage = () => {
    const { id } = useParams();
    const lectureId = id || '1';

    const { data: lectureData } = useSWR(
        id ? ['lectureDetails', id] : null,
        async ([, fetchId]) => {
            const res = await getLecture(fetchId);
            return res?.success ? res.data : null;
        },
        { refreshInterval: (data) => (isLecturePending(data?.status) ? 5000 : 0) }
    );

    const indexingMessage = isLecturePending(lectureData?.status)
        ? `Indexing this PDF for RAG Chat (${lectureData?.progress ?? 0}%)… Chat will be ready once indexing finishes.`
        : null;

    return (
        <div className="flex flex-col lg:flex-row gap-6 h-[calc(100vh-120px)]">
            {/* Left Chat Area */}
            <ChatRoom lectureId={lectureId} indexingMessage={indexingMessage} />

            {/* Right Sidebar Area */}
            <ChatSidebar lectureId={lectureId} />
        </div>
    );
};

export default LectureChatPage;
