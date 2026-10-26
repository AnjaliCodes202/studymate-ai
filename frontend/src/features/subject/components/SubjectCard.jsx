

const SubjectCard = ({ name, icon, prog, color, onClick }) => {
    return (
        <div onClick={onClick} className="subject-card-hover bg-white border border-outline-variant rounded-xl p-6 transition-all duration-300 flex flex-col h-full cursor-pointer">
            <div className={`w-12 h-12 rounded-lg flex items-center justify-center mb-5 ${color}/10`}>
                <span className={`material-symbols-outlined text-[28px] ${color.replace('bg-', 'text-')}`}>{icon}</span>
            </div>
            <h3 className="font-headline-sm mb-4 truncate" title={name}>{name}</h3>
            <div className="space-y-2 mt-auto">
                <div className="flex justify-between text-label-sm font-semibold">
                    <span className="text-on-surface-variant">Progress</span>
                    <span>{prog}%</span>
                </div>
                <div className="h-1.5 w-full bg-surface-container-highest rounded-full overflow-hidden">
                    <div className={`h-full ${color} rounded-full`} style={{ width: `${prog}%` }}></div>
                </div>
            </div>
        </div>
    );
};

export default SubjectCard;
