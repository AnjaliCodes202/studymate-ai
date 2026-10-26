
const ProgressBar = ({ progress, colorClass = "bg-primary" }) => {
    return (
        <div className="mt-4 h-1.5 w-full bg-surface-container rounded-full overflow-hidden">
            <div className={`h-full ${colorClass} rounded-full`} style={{ width: `${progress}%` }}></div>
        </div>
    );
};

export default ProgressBar;
