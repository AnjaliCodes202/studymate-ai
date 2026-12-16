
const AssignmentCard = ({ category, date, title, subjectName, status, statusColor, progress, isActive, onClick }) => {
    return (
        <div 
            onClick={onClick} 
            className={`p-4 rounded-lg border bg-surface-card cursor-pointer transition-all ${
                isActive 
                    ? 'border-text-ink ring-1 ring-text-ink shadow-sm' 
                    : 'border-border-subtle hover:border-text-ink/60 hover:bg-surface-subtle'
            }`}
        >
            <div className="flex justify-between items-center mb-2">
                <span className="text-[9px] font-mono font-bold tracking-wider uppercase bg-surface-subtle border border-border-subtle px-2 py-0.5 rounded text-on-surface-variant">{category}</span>
                <span className="text-[10px] font-mono text-on-surface-variant">{date}</span>
            </div>
            <h4 className="font-serif font-semibold text-sm leading-snug text-on-surface">{title}</h4>
            {subjectName && <p className="text-[11px] mt-0.5 text-on-surface-variant font-sans">{subjectName}</p>}
            
            <div className="mt-2.5">
            {progress !== undefined ? (
                <div className="flex items-center gap-3">
                    <div className="flex-1 h-1.5 bg-surface-subtle rounded-full overflow-hidden border border-border-subtle">
                        <div className="h-full bg-text-ink" style={{ width: `${progress}%` }}></div>
                    </div>
                    <span className="text-[10px] font-mono font-bold text-on-surface">{progress}%</span>
                </div>
            ) : (
                <p className={`text-[10px] font-mono uppercase tracking-wider ${statusColor || 'text-on-surface-variant'}`}>{status}</p>
            )}
            </div>
        </div>
    );
};

export default AssignmentCard;
