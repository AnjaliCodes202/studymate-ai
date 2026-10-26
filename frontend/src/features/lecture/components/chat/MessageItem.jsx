import ReactMarkdown from 'react-markdown';

const MessageItem = ({ message }) => {
    const isUser = message.role === 'user';
    
    // Format timestamp nicely
    const date = new Date(message.timestamp || Date.now());
    const timeString = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    return (
        <div className={`flex flex-col gap-1 max-w-[85%] ${isUser ? 'self-end items-end' : ''}`}>
            <div className={`${isUser ? 'bg-primary text-white rounded-tr-xs' : 'bg-surface-container/70 dark:bg-white/[0.06] border border-outline-variant/60 dark:border-white/10 text-slate-900 dark:text-slate-100 rounded-tl-xs'} rounded-2xl p-4 text-body-md flex flex-col gap-4 shadow-sm leading-relaxed`}>
                
                {isUser ? (
                    <p className="whitespace-pre-wrap">{message.content}</p>
                ) : (
                    <div className="prose prose-sm dark:prose-invert max-w-none prose-p:my-1 prose-ul:my-1 prose-li:my-0 prose-strong:text-primary dark:prose-strong:text-cyan-300">
                        <ReactMarkdown>{message.content}</ReactMarkdown>
                    </div>
                )}

                {/* Render Citations if Assistant */}
                {!isUser && message.citations && message.citations.length > 0 && (
                    <div className="flex gap-2 flex-wrap mt-2 pt-2 border-t border-outline-variant/50 dark:border-white/10">
                        {message.citations.map((cite, idx) => (
                            <span key={idx} className="flex items-center gap-1.5 text-xs font-bold text-primary dark:text-cyan-300 bg-surface-container dark:bg-white/[0.08] px-3 py-1.5 rounded-lg border border-primary/20 dark:border-cyan-400/20 shadow-2xs" title={cite.text}>
                                <span className="material-symbols-outlined text-[14px]">description</span> 
                                {cite.source_id || `Source ${idx + 1}`}
                            </span>
                        ))}
                    </div>
                )}
            </div>
            
            <span className={`text-[10px] text-on-surface-variant font-medium ${isUser ? 'mr-1' : 'ml-1'}`}>
                {isUser ? 'You' : 'Assistant'} • {timeString}
            </span>
        </div>
    );
};

export default MessageItem;
