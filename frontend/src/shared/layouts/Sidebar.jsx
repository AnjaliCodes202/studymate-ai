import { Link, useLocation, useNavigate } from 'react-router-dom';
import useSWR from 'swr';
import { getSemesters } from '../../services/semesterApi';
import { getMe } from '../../services/authApi';

const Sidebar = ({ isMobileOpen = false, onCloseMobile = () => {} }) => {
    const location = useLocation();
    const navigate = useNavigate();
    
    const { data: allSemesters = [] } = useSWR('semesters', getSemesters);
    const { data: user } = useSWR('auth/me', getMe);
    const activeSemester = allSemesters.find((s) => s.isActive);
    const semesterLabel = activeSemester ? `Semester ${activeSemester.number}` : 'Semester';

    const displayName = user?.name || user?.email?.split('@')[0] || 'Student';
    const initials = displayName.split(' ').filter(Boolean).map(n => n[0]).join('').substring(0, 2).toUpperCase() || 'ST';

    const menuItems = [
        { icon: 'dashboard', label: 'Dashboard', path: '/dashboard' },
        { icon: 'school', label: semesterLabel, path: '/semester' },
        { icon: 'assignment', label: 'Assignments', path: '/assignments' },
        { icon: 'play_circle', label: 'Videos', path: '/videos' },
        { icon: 'hub', label: 'Classroom', path: '/connect-classroom' },
        { icon: 'settings', label: 'Settings', path: '/settings' }
    ];

    const renderNavContent = (isMobileDrawer = false) => (
        <div className="flex flex-col h-full">
            {/* Brand Header */}
            <div 
                className="p-6 pb-5 cursor-pointer flex items-center justify-between border-b border-outline-variant/40" 
                onClick={() => {
                    navigate('/dashboard');
                    if (isMobileDrawer) onCloseMobile();
                }}
            >
                <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-primary via-violet-500 to-amber-300 p-[1px] shadow-md shadow-primary/20 shrink-0">
                        <div className="w-full h-full bg-[#0d0b18] rounded-[15px] flex items-center justify-center">
                            <span className="material-symbols-outlined text-amber-300 text-lg">auto_awesome</span>
                        </div>
                    </div>
                    <div className="min-w-0">
                        <h1 className="font-headline-sm text-sm font-black text-on-surface tracking-tight leading-tight">StudyMate AI</h1>
                        <p className="text-[10px] uppercase font-bold tracking-wider text-primary">Academic Workspace</p>
                    </div>
                </div>

                {isMobileDrawer && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onCloseMobile();
                        }}
                        aria-label="Close navigation drawer"
                        className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container transition-colors"
                    >
                        <span className="material-symbols-outlined text-[20px]">close</span>
                    </button>
                )}
            </div>

            {/* Navigation Menu */}
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto custom-scrollbar">
                {menuItems.map(item => {
                    const isActive = location.pathname === item.path || (item.path !== '/dashboard' && location.pathname.startsWith(item.path));
                    return (
                        <Link 
                            key={item.path} 
                            to={item.path} 
                            onClick={() => {
                                if (isMobileDrawer) onCloseMobile();
                            }}
                            className={`flex items-center gap-3 px-3.5 py-2.5 text-xs rounded-xl font-semibold relative transition-all duration-200 ease-out active:scale-[0.98] ${
                                isActive 
                                    ? 'text-primary bg-primary/10 border border-primary/20 shadow-xs' 
                                    : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container hover:translate-x-1'
                            }`}
                        >
                            <span className={`material-symbols-outlined text-[19px] transition-transform duration-200 ${isActive ? 'text-primary scale-105' : 'text-on-surface-variant'}`}>
                                {item.icon}
                            </span>
                            <span>{item.label}</span>
                            {isActive && (
                                <span className="absolute right-2.5 w-1.5 h-1.5 rounded-full bg-primary shadow-xs shadow-primary/60 animate-in zoom-in-75 duration-200" />
                            )}
                        </Link>
                    );
                })}
            </nav>

            {/* AI Assistant Quick Pill */}
            <div className="p-4 mx-3 mb-2 rounded-2xl bg-primary/5 border border-primary/15 text-xs">
                <div className="flex items-center gap-2 mb-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="font-bold text-[11px] text-primary">Study Assistant Ready</span>
                </div>
                <p className="text-[10px] text-on-surface-variant leading-relaxed">
                    Ask questions across all your course lectures & assignments.
                </p>
            </div>

            {/* User Profile Footer */}
            <div className="p-4 border-t border-outline-variant/60">
                <div 
                    onClick={() => {
                        navigate('/settings');
                        if (isMobileDrawer) onCloseMobile();
                    }}
                    className="flex items-center gap-3 p-2 rounded-xl hover:bg-surface-container transition-colors cursor-pointer"
                >
                    <div className="w-9 h-9 rounded-full bg-primary/15 border border-primary/25 text-primary font-bold flex items-center justify-center text-xs shadow-xs shrink-0">
                        {initials}
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-on-surface truncate" title={displayName}>{displayName}</p>
                        <p className="text-[10px] text-on-surface-variant truncate" title={user?.email || 'Student'}>
                            {user?.email || 'Student'}
                        </p>
                    </div>
                    <span className="material-symbols-outlined text-on-surface-variant text-base">chevron_right</span>
                </div>
            </div>
        </div>
    );

    return (
        <>
            {/* Desktop Fixed Sidebar */}
            <aside className="fixed left-0 top-0 h-full w-[260px] flex flex-col z-40 bg-surface border-r border-outline-variant hidden md:flex transition-colors duration-200">
                {renderNavContent(false)}
            </aside>

            {/* Mobile Slide-Over Drawer with Glass Backdrop */}
            {isMobileOpen && (
                <div className="fixed inset-0 z-50 md:hidden animate-fadeIn">
                    <div 
                        className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity" 
                        onClick={onCloseMobile}
                    />
                    <div className="fixed inset-y-0 left-0 w-[280px] bg-surface border-r border-outline-variant shadow-2xl z-10 flex flex-col transition-transform duration-300">
                        {renderNavContent(true)}
                    </div>
                </div>
            )}
        </>
    );
};

export default Sidebar;
