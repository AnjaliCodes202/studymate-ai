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
        <div ref={containerRef} className="flex-1 p-6 overflow-y-auto custom-scrollbar flex flex-col gap-6 bg-surface-subtle/50 scroll-smooth">
            {messages.length === 0 && (
                <div className="text-center text-on-surface-variant my-auto py-12">
                    <span className="material-symbols-outlined text-3xl text-blue-500 mb-2">smart_toy</span>
                    <p className="text-sm font-semibold text-on-surface">Ask anything about this lecture</p>
                    <p className="text-xs text-on-surface-variant mt-1">Grounding queries directly in your lecture material</p>
                </div>
            )}
            
            {messages.map((msg, index) => (
                <MessageItem key={index} message={msg} />
            ))}

            {isStreaming && (
                <div className="flex flex-col gap-1 max-w-[85%] self-start">
                     <div className="bg-surface-card border border-border-subtle rounded-2xl rounded-tl-sm px-4 py-3 text-xs text-on-surface flex items-center gap-2 shadow-xs">
                         <span className="w-2 h-2 bg-blue-500 rounded-full animate-bounce"></span>
                         <span className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></span>
                         <span className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '0.4s' }}></span>
                     </div>
                </div>
            )}
        </div>
    );
};

export default ChatHistory;
