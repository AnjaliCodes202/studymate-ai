import ReactMarkdown from 'react-markdown';

const resolveCitationLabel = (cite, idx) => {
    const metaTitle = cite?.metadata?.title;
    if (metaTitle && String(metaTitle).trim()) return String(metaTitle).trim();
    const rawText = cite?.text ? String(cite.text).trim() : '';
    if (/^Teacher Material:\s*/i.test(rawText)) {
        const stripped = rawText.replace(/^Teacher Material:\s*/i, '').trim();
        if (stripped) return stripped;
    }
    return cite?.source_id || `Source ${idx + 1}`;
};

const MessageItem = ({ message }) => {
    const isUser = message.role === 'user';
    
    // Format timestamp nicely
    const date = new Date(message.timestamp || Date.now());
    const timeString = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const dedupedCitations = [];
    const seenLabels = new Set();
    if (!isUser && Array.isArray(message.citations)) {
        message.citations.forEach((cite, idx) => {
            const label = resolveCitationLabel(cite, idx);
            if (!seenLabels.has(label)) {
                seenLabels.add(label);
                dedupedCitations.push({ ...cite, _displayLabel: label });
            }
        });
    }

    return (
        <div className={`flex flex-col gap-1 max-w-[92%] ${isUser ? 'self-end items-end' : ''}`}>
            <div className={`${
                isUser 
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-tr-xs shadow-md shadow-blue-500/20' 
                    : 'bg-surface-card border border-border-subtle text-on-surface rounded-tl-xs shadow-xs'
            } rounded-2xl p-4 text-xs flex flex-col gap-3 leading-relaxed`}>
                
                {isUser ? (
                    <p className="whitespace-pre-wrap font-medium">{message.content}</p>
                ) : (
                    <div className="prose prose-sm dark:prose-invert max-w-none prose-p:my-1.5 prose-ul:my-1.5 prose-li:my-0.5 prose-headings:my-2 prose-strong:text-blue-500 text-xs">
                        <ReactMarkdown>{message.content}</ReactMarkdown>
                    </div>
                )}

                {/* Render Citations if Assistant */}
                {!isUser && dedupedCitations.length > 0 && (
                    <div className="flex gap-1.5 flex-wrap mt-1 pt-2.5 border-t border-border-subtle">
                        {dedupedCitations.map((cite, idx) => (
                            <span
                                key={idx}
                                className="inline-flex items-center gap-1.5 max-w-[220px] text-[11px] font-semibold text-blue-600 dark:text-blue-300 bg-blue-500/10 px-2.5 py-1 rounded-lg border border-blue-500/20 shadow-2xs"
                                title={cite._displayLabel}
                            >
                                <span className="material-symbols-outlined text-[13px] shrink-0">description</span>
                                <span className="truncate">{cite._displayLabel}</span>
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
