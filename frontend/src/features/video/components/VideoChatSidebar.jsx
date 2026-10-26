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
            <div className="p-4 border-b border-outline-variant/60 flex items-center justify-between bg-surface-container/30">
                <div className="flex items-center gap-2.5">
                    <div className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse shadow-[0_0_8px_rgba(0,210,255,0.7)]" />
                    <h3 className="font-headline-sm font-bold text-sm tracking-tight text-on-surface">Video AI Assistant</h3>
                </div>
                <span className="text-[10px] uppercase font-mono font-bold tracking-wider px-2.5 py-0.5 rounded-full bg-primary/10 text-primary dark:text-cyan-300 border border-primary/20 dark:border-cyan-400/20">
                    Context Aware
                </span>
            </div>

            {/* Messages Scroll Area */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
                {messages.length === 0 && (
                    <div className="text-center p-8 mt-12 space-y-3">
                        <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary dark:text-cyan-400 flex items-center justify-center mx-auto border border-primary/20">
                            <span className="material-symbols-outlined text-[24px]">smart_toy</span>
                        </div>
                        <p className="text-sm font-semibold text-on-surface">Ask anything about this lecture</p>
                        <p className="text-xs text-on-surface-variant max-w-xs mx-auto">
                            The AI answers based on the video transcript and provides exact timestamp jump links.
                        </p>
                    </div>
                )}

                {messages.map(msg => (
                    <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                        {msg.role === 'user' ? (
                            <div className="p-3.5 rounded-2xl rounded-tr-xs bg-primary text-white shadow-sm max-w-[85%] text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
                                {msg.content}
                            </div>
                        ) : (
                            <div className="p-4 rounded-2xl rounded-tl-xs max-w-[90%] bg-surface-container/70 dark:bg-white/[0.06] border border-outline-variant/60 dark:border-white/10 text-slate-900 dark:text-slate-100 shadow-sm leading-relaxed">
                                <div className="prose prose-sm dark:prose-invert max-w-none prose-p:my-1.5 prose-headings:my-2 prose-headings:font-bold prose-headings:text-on-surface prose-ul:my-1.5 prose-li:my-0.5 prose-strong:text-primary dark:prose-strong:text-cyan-300 text-xs sm:text-sm">
                                    <ReactMarkdown>{msg.content || 'Analyzing transcript...'}</ReactMarkdown>
                                </div>

                                {msg.sources && msg.sources.length > 0 && (
                                    <div className="mt-3 pt-2.5 border-t border-outline-variant/40 dark:border-white/10 flex flex-wrap gap-1.5">
                                        {buildCitations(msg.sources).map((citation, i) => (
                                            citation.kind === 'video' ? (
                                                <button
                                                    key={i}
                                                    type="button"
                                                    onClick={() => onSeek(citation.start)}
                                                    title="Jump to this moment in the video"
                                                    className="text-xs font-mono font-bold bg-cyan-500/10 hover:bg-cyan-500/25 text-cyan-800 dark:text-cyan-300 border border-cyan-500/30 px-2.5 py-1 rounded-full transition-all flex items-center gap-1.5 shadow-2xs hover:scale-105 active:scale-95 cursor-pointer"
                                                >
                                                    <span className="material-symbols-outlined text-[14px]">play_circle</span>
                                                    <span>{formatTime(citation.start)} – {formatTime(citation.end)}</span>
                                                </button>
                                            ) : (
                                                <span
                                                    key={i}
                                                    className="text-xs bg-surface-container dark:bg-white/10 text-on-surface-variant dark:text-slate-200 border border-outline-variant/40 dark:border-white/10 px-2.5 py-1 rounded-full font-medium"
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
            <form onSubmit={handleSubmit} className="p-3 sm:p-4 border-t border-outline-variant/60 flex items-center gap-2 bg-surface-container/30">
                <input 
                    className="flex-1 bg-surface-container dark:bg-white/[0.05] border border-outline-variant/60 dark:border-white/10 text-on-surface dark:text-white placeholder-on-surface-variant/60 dark:placeholder-slate-400 px-4 py-2.5 rounded-2xl text-xs sm:text-sm outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all"
                    placeholder="Ask about the video..."
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    disabled={isStreaming}
                />
                <button
                    type="submit"
                    disabled={!input.trim() || isStreaming}
                    className="p-2.5 rounded-2xl bg-primary hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed text-white transition-all hover:scale-105 active:scale-95 flex items-center justify-center shrink-0 shadow-sm cursor-pointer"
                    title="Send message"
                >
                    <span className="material-symbols-outlined text-[18px]">send</span>
                </button>
            </form>
        </>
    );
};

export default VideoChatSidebar;
