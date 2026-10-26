import { useState, useEffect } from 'react';
import ChatHistory from './ChatHistory';
import ChatInput from './ChatInput';
import { getConversationHistory, streamChat } from '../../../../services/chat.service';

const ChatRoom = ({ lectureId, title = "Lecture Assistant", hideBackButton = false }) => {
    const [messages, setMessages] = useState([]);
    const [isStreaming, setIsStreaming] = useState(false);
    const [error, setError] = useState(null);
    const [loadingHistory, setLoadingHistory] = useState(true);

    useEffect(() => {
        const loadHistory = async () => {
            try {
                setLoadingHistory(true);
                const conversation = await getConversationHistory(lectureId);
                if (conversation && conversation.messages) {
                    setMessages(conversation.messages);
                }
            } catch (err) {
                console.error("Failed to load history", err);
                setError("Could not load conversation history.");
            } finally {
                setLoadingHistory(false);
            }
        };
        
        loadHistory();
    }, [lectureId]);

    const handleSendMessage = async (text) => {
        if (!text.trim() || isStreaming) return;

        const userMsg = {
            role: 'user',
            content: text,
            timestamp: new Date().toISOString()
        };

        // Optimistically add user message and empty assistant message
        setMessages(prev => [...prev, userMsg, { role: 'assistant', content: '', citations: [], timestamp: new Date().toISOString() }]);
        setIsStreaming(true);
        setError(null);

        streamChat(lectureId, text, {
            onChunk: (data) => {
                setMessages(prev => {
                    const newMessages = [...prev];
                    const lastMessage = newMessages[newMessages.length - 1];
                    if (lastMessage.role === 'assistant') {
                        lastMessage.content = data.content;
                        lastMessage.citations = data.citations;
                    }
                    return newMessages;
                });
            },
            onFinish: (data) => {
                setIsStreaming(false);
                setMessages(prev => {
                    const newMessages = [...prev];
                    const lastMessage = newMessages[newMessages.length - 1];
                    if (lastMessage.role === 'assistant') {
                        lastMessage.content = data.content;
                        lastMessage.citations = data.citations;
                    }
                    return newMessages;
                });
            },
            onError: (err) => {
                console.error(err);
                setIsStreaming(false);
                setError("Failed to get response. Please try again.");
                // Update last message with error string
                setMessages(prev => {
                    const newMessages = [...prev];
                    const lastMessage = newMessages[newMessages.length - 1];
                    if (lastMessage.role === 'assistant') {
                        lastMessage.content = lastMessage.content || "Sorry, an error occurred while connecting to the AI service.";
                    }
                    return newMessages;
                });
            }
        });
    };

    if (loadingHistory) {
        return (
            <div className="flex-1 flex items-center justify-center bg-[#fcfcff]">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
            </div>
        );
    }

    return (
        <div className="flex-1 flex flex-col bg-white border border-outline-variant rounded-xl overflow-hidden shadow-sm">
            {/* Header */}
            <header className="px-6 py-4 border-b border-outline-variant flex justify-between items-center bg-white shrink-0">
                <div className="flex items-center gap-4">
                    {!hideBackButton && (
                        <button onClick={() => window.history.back()} className="p-2 hover:bg-surface-container rounded-full text-on-surface-variant transition-colors flex items-center justify-center">
                            <span className="material-symbols-outlined">arrow_back</span>
                        </button>
                    )}
                    <div>
                        <h2 className="font-headline-sm text-headline-sm font-bold">{title}</h2>
                        <div className="flex items-center gap-2 mt-1">
                            <div className="w-2 h-2 rounded-full bg-[#10b981]"></div>
                            <span className="text-xs text-on-surface-variant font-medium">Active: Context Aware</span>
                        </div>
                    </div>
                </div>
            </header>

            {error && (
                <div className="bg-red-50 text-red-600 px-4 py-2 text-sm text-center border-b border-red-100">
                    {error}
                </div>
            )}

            <ChatHistory messages={messages} isStreaming={isStreaming} />
            <ChatInput onSend={handleSendMessage} disabled={isStreaming} />
        </div>
    );
};

export default ChatRoom;
