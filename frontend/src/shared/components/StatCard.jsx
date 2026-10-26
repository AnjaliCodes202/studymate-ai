
const StatCard = ({ title, value, icon }) => {
    return (
        <div className="bg-surface-container-lowest border border-outline-variant p-4 rounded-xl flex items-center gap-4 shadow-sm">
            <div className="w-12 h-12 rounded-full bg-tertiary-fixed flex items-center justify-center text-tertiary">
                <span className="material-symbols-outlined">{icon}</span>
            </div>
            <div>
                <p className="font-label-sm text-label-sm">{title}</p>
                <p className="font-headline-sm">{value}</p>
            </div>
        </div>
    );
};

export default StatCard;
