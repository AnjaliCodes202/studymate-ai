import { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import { buildCitations } from '../utils/citations.js';
import { getConversationHistory, streamChat } from '../../../services/chat.service.js';

const VideoChatSidebar = ({ videoId, onSeek }) => {
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState('');
    const [isStreaming, setIsStreaming] = useState(false);
    const messagesEndRef = useRef(null);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    useEffect(scrollToBottom, [messages]);

    useEffect(() => {
        const fetchHistory = async () => {
            try {
                const data = await getConversationHistory(videoId);
                if (data?.messages) {
                    const history = data.messages.map((m, i) => ({
                        id: m._id || `hist-${i}`,
                        role: m.role,
                        content: m.content,
                        sources: m.citations || []
                    }));
                    setMessages(history);
                }
            } catch (err) {
                console.error("Failed to fetch history", err);
            }
        };
        fetchHistory();
    }, [videoId]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!input.trim() || isStreaming) return;

        const userMsg = { id: Date.now().toString(), role: 'user', content: input };
        setMessages(prev => [...prev, userMsg]);
        setInput('');
        setIsStreaming(true);

        const aiMsgId = (Date.now() + 1).toString();
        setMessages(prev => [...prev, { id: aiMsgId, role: 'assistant', content: '', sources: [] }]);

        try {
            await streamChat(
                videoId,
                userMsg.content,
                {
                    onChunk: (chunk) => {
                        setMessages(prev => prev.map(m => m.id === aiMsgId ? { ...m, content: chunk.content, sources: chunk.citations } : m));
                    },
                    onFinish: (result) => {
                        setMessages(prev => prev.map(m => m.id === aiMsgId ? { ...m, content: result.content, sources: result.citations } : m));
                    },
                    onError: (err) => {
                        console.error('Chat error', err);
                    }
                },
                { videoId }
            );
        } finally {
            setIsStreaming(false);
        }
    };

    const formatTime = (seconds) => {
        if (isNaN(seconds)) return "00:00";
        return new Date(seconds * 1000).toISOString().substring(14, 19);
    };

    return (
        <>
            {/* Header */}
            <div className="p-4 border-b border-border-subtle flex items-center justify-between bg-surface-subtle">
                <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-lime-500 animate-pulse shadow-sm shadow-lime-500/50" />
                    <h3 className="font-bold text-sm tracking-tight text-on-surface">Video Study Assistant</h3>
                </div>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-surface-card border border-border-subtle text-on-surface-variant">
                    Context Aware
                </span>
            </div>

            {/* Messages Scroll Area */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
                {messages.length === 0 && (
                    <div className="text-center p-8 mt-10 space-y-2.5">
                        <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
                            <span className="material-symbols-outlined text-[20px]">smart_toy</span>
                        </div>
                        <p className="text-sm font-bold text-on-surface">Ask anything about this lecture</p>
                        <p className="text-xs text-on-surface-variant max-w-xs mx-auto">
                            Grounds answers in video transcript citations and provides exact timestamp jump links.
                        </p>
                    </div>
                )}

                {messages.map(msg => (
                    <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                        {msg.role === 'user' ? (
                            <div className="bg-gradient-to-r from-rose-500 to-pink-600 text-white p-3 rounded-2xl text-xs sm:text-sm leading-relaxed whitespace-pre-wrap max-w-[85%] shadow-sm shadow-rose-500/20">
                                {msg.content}
                            </div>
                        ) : (
                            <div className="p-3.5 rounded-2xl border border-border-subtle bg-surface text-on-surface max-w-[92%] leading-relaxed shadow-2xs">
                                <div className="prose prose-sm dark:prose-invert max-w-none text-xs sm:text-sm">
                                    <ReactMarkdown>{msg.content || 'Analyzing transcript...'}</ReactMarkdown>
                                </div>

                                {msg.sources && msg.sources.length > 0 && (
                                    <div className="mt-3 pt-2.5 border-t border-border-subtle flex flex-wrap gap-1.5">
                                        {buildCitations(msg.sources).map((citation, i) => (
                                            citation.kind === 'video' ? (
                                                <button
                                                    key={i}
                                                    type="button"
                                                    onClick={() => onSeek(citation.start)}
                                                    title="Jump to this moment in the video"
                                                    className="text-xs bg-surface-subtle hover:bg-rose-500/10 hover:border-rose-500/30 text-rose-500 dark:text-rose-400 border border-border-subtle px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer font-semibold"
                                                >
                                                    <span className="material-symbols-outlined text-[13px]">play_circle</span>
                                                    <span>{formatTime(citation.start)} – {formatTime(citation.end)}</span>
                                                </button>
                                            ) : (
                                                <span
                                                    key={i}
                                                    className="text-xs bg-surface-subtle text-on-surface-variant border border-border-subtle px-2 py-0.5 rounded-lg"
                                                >
                                                    {citation.label}
                                                </span>
                                            )
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                ))}
                <div ref={messagesEndRef} />
            </div>

            {/* Input Form */}
            <form onSubmit={handleSubmit} className="p-3 sm:p-4 border-t border-border-subtle flex items-center gap-2 bg-surface-subtle">
                <input 
                    className="flex-1 bg-surface border border-border-subtle text-on-surface placeholder:text-on-surface-variant/50 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm outline-none focus:border-rose-500 transition-colors"
                    placeholder="Ask about the lecture..."
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    disabled={isStreaming}
                />
                <button
                    type="submit"
                    disabled={!input.trim() || isStreaming}
                    className="bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white p-2.5 rounded-xl shadow-sm shadow-rose-500/20 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center shrink-0 cursor-pointer transition-all"
                    title="Send message"
                >
                    <span className="material-symbols-outlined text-[17px]">send</span>
                </button>
            </form>
        </>
    );
};

export default VideoChatSidebar;
