import { useState } from 'react';

const DEFAULT_PROMPTS = ['Explain key concepts', 'Provide a quick summary'];

const ChatInput = ({
    onSend,
    disabled,
    placeholder = 'Ask a question about the lecture...',
    quickPrompts = DEFAULT_PROMPTS,
}) => {
    const [inputValue, setInputValue] = useState('');

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!inputValue.trim() || disabled) return;
        
        onSend(inputValue.trim());
        setInputValue('');
    };

    return (
        <div className="p-3.5 bg-surface-card border-t border-border-subtle flex flex-col gap-2.5 shrink-0">
            {/* Quick Prompts */}
            <div className="flex gap-2 overflow-x-auto custom-scrollbar pb-0.5">
                {quickPrompts.map((promptText) => (
                    <button
                        key={promptText}
                        type="button"
                        onClick={() => setInputValue(promptText)}
                        className="whitespace-nowrap px-3 py-1.5 border border-border-subtle bg-surface-subtle rounded-full text-[11px] font-semibold text-on-surface-variant hover:text-on-surface hover:border-blue-400/40 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                        disabled={disabled}
                    >
                        {promptText}
                    </button>
                ))}
            </div>
            
            {/* Input Form */}
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
                <div className={`flex-1 min-w-0 flex items-center bg-surface-subtle border border-border-subtle rounded-xl px-3.5 py-2.5 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 transition-all ${disabled ? 'opacity-50' : ''}`}>
                    <input 
                        type="text" 
                        value={inputValue}
                        onChange={(e) => setInputValue(e.target.value)}
                        className="w-full min-w-0 bg-transparent border-none outline-none text-xs text-on-surface placeholder:text-on-surface-variant/60 font-medium" 
                        placeholder={placeholder} 
                        disabled={disabled}
                    />
                </div>
                <button 
                    type="submit" 
                    aria-label="Send message"
                    className="p-2.5 shrink-0 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-xl shadow-md shadow-blue-500/20 transition-all flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    disabled={disabled || !inputValue.trim()}
                >
                    <span className="material-symbols-outlined text-[20px]">send</span>
                </button>
            </form>
        </div>
    );
};

export default ChatInput;
