import { useParams } from 'react-router-dom';
import ChatRoom from '../components/chat/ChatRoom';
import ChatSidebar from '../components/chat/ChatSidebar';

const LectureChatPage = () => {
    // In a real app we'd get lectureId from params. Default to '1' for mockup integration.
    const { id } = useParams();
    const lectureId = id || '1';

    return (
        <div className="flex flex-col lg:flex-row gap-6 h-[calc(100vh-120px)]">
            {/* Left Chat Area */}
            <ChatRoom lectureId={lectureId} />

            {/* Right Sidebar Area */}
            <ChatSidebar lectureId={lectureId} />
        </div>
    );
};

export default LectureChatPage;
