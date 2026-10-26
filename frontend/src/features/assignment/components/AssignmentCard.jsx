
const AssignmentCard = ({ category, date, title, subjectName, status, statusColor, progress, isActive, onClick }) => {
    return (
        <div onClick={onClick} className={`p-5 rounded-xl border bg-white cursor-pointer transition-all ${isActive ? 'border-[#6b4eff] shadow-sm' : 'border-outline-variant hover:border-outline'}`}>
            <div className="flex justify-between items-center mb-3">
                <span className="text-[9px] font-bold tracking-wider uppercase bg-surface-container px-2 py-1 rounded text-on-surface-variant">{category}</span>
                <span className="text-[10px] font-bold text-on-surface-variant">{date}</span>
            </div>
            <h4 className="font-bold text-[15px] leading-tight text-on-surface">{title}</h4>
            {subjectName && <p className="text-[12px] mt-1 text-on-surface-variant font-medium">{subjectName}</p>}
            
            <div className="mt-3">
            {progress !== undefined ? (
                <div className="flex items-center gap-3 mt-2">
                    <div className="flex-1 h-1.5 bg-outline-variant/50 rounded-full overflow-hidden">
                        <div className="h-full bg-[#6b4eff]" style={{ width: `${progress}%` }}></div>
                    </div>
                    <span className="text-[10px] font-bold text-[#6b4eff]">{progress}%</span>
                </div>
            ) : (
                <p className={`text-[11px] font-medium mt-1 ${statusColor || 'text-on-surface-variant'}`}>{status}</p>
            )}
            </div>
        </div>
    );
};

export default AssignmentCard;
