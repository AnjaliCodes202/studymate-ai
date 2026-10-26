import { useEffect, useRef } from 'react';
import MessageItem from './MessageItem';

const ChatHistory = ({ messages, isStreaming }) => {
    const containerRef = useRef(null);

    useEffect(() => {
        if (containerRef.current) {
            containerRef.current.scrollTop = containerRef.current.scrollHeight;
        }
    }, [messages, isStreaming]);

    return (
        <div ref={containerRef} className="flex-1 p-6 overflow-y-auto custom-scrollbar flex flex-col gap-6 bg-[#fcfcff] scroll-smooth">
            {messages.length === 0 && (
                <div className="text-center text-on-surface-variant mt-10">
                    <p className="text-body-lg">Ask a question about this lecture to get started!</p>
                </div>
            )}
            
            {messages.map((msg, index) => (
                <MessageItem key={index} message={msg} />
            ))}

            {isStreaming && (
                <div className="flex flex-col gap-1 max-w-[85%] self-start">
                     <div className="bg-[#f0efff] border border-outline-variant/30 rounded-2xl rounded-tl-sm px-4 py-3 text-body-md text-on-surface flex items-center gap-2">
                         <span className="w-2 h-2 bg-[#6b4eff] rounded-full animate-bounce"></span>
                         <span className="w-2 h-2 bg-[#6b4eff] rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></span>
                         <span className="w-2 h-2 bg-[#6b4eff] rounded-full animate-bounce" style={{ animationDelay: '0.4s' }}></span>
                     </div>
                </div>
            )}
        </div>
    );
};

export default ChatHistory;
