import { useState, useEffect } from 'react';
import ChatHistory from './ChatHistory';
import ChatInput from './ChatInput';
import { getConversationHistory, streamChat } from '../../../../services/chat.service';

const ChatRoom = ({
    lectureId,
    title = "Lecture Assistant",
    hideBackButton = false,
    indexingMessage = null,
    placeholder,
    quickPrompts,
}) => {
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
            <div className="flex-1 flex items-center justify-center bg-bg-app">
                <div className="animate-spin rounded-full h-8 w-8 border-2 border-blue-500 border-t-transparent"></div>
            </div>
        );
    }

    return (
        <div className="flex-1 flex flex-col bg-surface-card border border-border-subtle rounded-2xl overflow-hidden shadow-sm">
            {/* Header */}
            <header className="px-6 py-4 border-b border-border-subtle flex justify-between items-center bg-surface-card shrink-0">
                <div className="flex items-center gap-4">
                    {!hideBackButton && (
                        <button onClick={() => window.history.back()} className="p-2 hover:bg-surface-subtle rounded-xl text-on-surface-variant hover:text-on-surface transition-colors flex items-center justify-center cursor-pointer">
                            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
                        </button>
                    )}
                    <div>
                        <h2 className="text-base font-bold text-on-surface">{title}</h2>
                        <div className="flex items-center gap-2 mt-0.5">
                            <div className="w-2 h-2 rounded-full bg-lime-400 animate-pulse"></div>
                            <span className="text-xs text-on-surface-variant font-medium">Active: Context Aware Grounding</span>
                        </div>
                    </div>
                </div>
            </header>

            {indexingMessage && (
                <div className="bg-amber-500/10 text-amber-600 dark:text-amber-300 px-4 py-2.5 text-xs font-medium text-center border-b border-amber-500/20 flex items-center justify-center gap-2">
                    <span className="w-3.5 h-3.5 border-2 border-amber-500 border-t-transparent rounded-full animate-spin inline-block" />
                    <span>{indexingMessage}</span>
                </div>
            )}

            {error && (
                <div className="bg-red-50 text-red-600 px-4 py-2 text-sm text-center border-b border-red-100">
                    {error}
                </div>
            )}

            <ChatHistory messages={messages} isStreaming={isStreaming} />
            <ChatInput
                onSend={handleSendMessage}
                disabled={isStreaming || Boolean(indexingMessage)}
                placeholder={placeholder}
                quickPrompts={quickPrompts}
            />
        </div>
    );
};

export default ChatRoom;
