import { useState } from 'react';

const ChatInput = ({ onSend, disabled }) => {
    const [inputValue, setInputValue] = useState('');

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!inputValue.trim() || disabled) return;
        
        onSend(inputValue.trim());
        setInputValue('');
    };

    return (
        <div className="p-4 bg-white border-t border-outline-variant flex flex-col gap-3 shrink-0">
            {/* Quick Prompts */}
            <div className="flex gap-2 overflow-x-auto custom-scrollbar pb-1">
                <button onClick={() => setInputValue('Explain Gradient Descent')} className="whitespace-nowrap px-4 py-2 border border-outline-variant rounded-full text-sm hover:bg-surface-container transition-colors disabled:opacity-50" disabled={disabled}>Explain Gradient Descent</button>
                <button onClick={() => setInputValue('What is Linear Regression?')} className="whitespace-nowrap px-4 py-2 border border-outline-variant rounded-full text-sm hover:bg-surface-container transition-colors disabled:opacity-50" disabled={disabled}>What is Linear Regression?</button>
            </div>
            
            {/* Input Form */}
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
                <button type="button" className="p-2 text-on-surface-variant hover:bg-surface-container rounded-full transition-colors disabled:opacity-50" disabled={disabled}>
                    <span className="material-symbols-outlined">attach_file</span>
                </button>
                <div className={`flex-1 flex items-center bg-surface-container border border-outline-variant rounded-xl px-4 py-3 focus-within:border-[#6b4eff] transition-colors ${disabled ? 'opacity-50' : ''}`}>
                    <input 
                        type="text" 
                        value={inputValue}
                        onChange={(e) => setInputValue(e.target.value)}
                        className="flex-1 bg-transparent border-none outline-none focus:ring-0 text-body-md" 
                        placeholder="Ask a question about the lecture..." 
                        disabled={disabled}
                    />
                </div>
                <button 
                    type="submit" 
                    className="p-3 bg-[#6b4eff] text-white rounded-xl shadow-sm hover:shadow-md transition-all flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
                    disabled={disabled || !inputValue.trim()}
                >
                    <span className="material-symbols-outlined">send</span>
                </button>
            </form>
        </div>
    );
};

export default ChatInput;
