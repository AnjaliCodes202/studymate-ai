import { Link, useLocation, useNavigate } from 'react-router-dom';
import useSWR from 'swr';
import { getSemesters } from '../../services/semesterApi';
import { getMe } from '../../services/authApi';
import { useSidebar } from '../context/SidebarContext';

const Sidebar = ({ isMobileOpen: propMobileOpen, onCloseMobile: propCloseMobile }) => {
    const location = useLocation();
    const navigate = useNavigate();
    const sidebarContext = useSidebar();

    const isCollapsed = sidebarContext?.isCollapsed || false;
    const toggleSidebar = sidebarContext?.toggleSidebar || (() => {});
    const isMobileOpen = propMobileOpen !== undefined ? propMobileOpen : (sidebarContext?.isMobileOpen || false);
    const onCloseMobile = propCloseMobile || sidebarContext?.closeMobileSidebar || (() => {});
    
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

    const renderNavContent = (isMobileDrawer = false) => {
        const collapsed = !isMobileDrawer && isCollapsed;

        return (
            <div className="flex flex-col h-full select-none">
                {/* Brand Header */}
                <div 
                    className={`px-4 py-3.5 border-b border-border-subtle flex items-center ${
                        collapsed ? 'flex-col justify-center gap-2 py-3' : 'justify-between'
                    }`}
                >
                    <div 
                        className={`flex items-center gap-3 cursor-pointer ${collapsed ? 'justify-center' : 'min-w-0'}`}
                        onClick={() => {
                            navigate('/dashboard');
                            if (isMobileDrawer) onCloseMobile();
                        }}
                        title={collapsed ? "StudyMate AI - Click for Dashboard" : undefined}
                    >
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#8942E5] to-[#AC6AFF] text-white font-bold flex items-center justify-center text-xs shadow-sm shrink-0 relative transition-transform hover:scale-105">
                            SM
                        </div>
                        {!collapsed && (
                            <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                    <h1 className="font-bold text-sm tracking-tight text-on-surface">StudyMate</h1>
                                    <span className="text-[9px] font-mono font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-600 dark:text-violet-300">AI</span>
                                </div>
                                <p className="text-[10px] font-medium text-on-surface-variant truncate">Academic Workspace</p>
                            </div>
                        )}
                    </div>

                    {/* Desktop Collapse / Expand Button */}
                    {!isMobileDrawer && (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                toggleSidebar();
                            }}
                            title={collapsed ? "Expand sidebar (Ctrl+B)" : "Collapse sidebar (Ctrl+B)"}
                            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                            className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-subtle transition-colors cursor-pointer"
                        >
                            <span className="material-symbols-outlined text-[18px]">
                                {collapsed ? 'dock_to_right' : 'dock_to_left'}
                            </span>
                        </button>
                    )}

                    {/* Mobile Close Button */}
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
                <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto custom-scrollbar">
                    {/* Main Navigation */}
                    <div className="space-y-1">
                        {!collapsed && (
                            <p className="px-3 text-[10px] font-mono font-semibold uppercase tracking-wider text-on-surface-variant/70 mb-2">
                                Workspace
                            </p>
                        )}
                        {menuItems.slice(0, 4).map(item => {
                            const isActive = location.pathname === item.path || (item.path !== '/dashboard' && location.pathname.startsWith(item.path));
                            return (
                                <Link 
                                    key={item.path} 
                                    to={item.path} 
                                    title={collapsed ? item.label : undefined}
                                    onClick={() => {
                                        if (isMobileDrawer) onCloseMobile();
                                    }}
                                    className={`flex items-center text-xs rounded-xl transition-colors duration-150 ${
                                        collapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'
                                    } ${
                                        isActive 
                                            ? 'bg-violet-500/12 text-violet-600 dark:text-violet-300 font-semibold' 
                                            : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-subtle font-medium'
                                    }`}
                                >
                                    <span className={`material-symbols-outlined text-[19px] shrink-0 ${isActive ? 'text-violet-600 dark:text-violet-400' : 'text-on-surface-variant'}`}>
                                        {item.icon}
                                    </span>
                                    {!collapsed && <span className="truncate">{item.label}</span>}
                                </Link>
                            );
                        })}
                    </div>

                    {/* Integrations & Preferences */}
                    <div className="space-y-1 pt-3 border-t border-border-subtle/70">
                        {!collapsed && (
                            <p className="px-3 text-[10px] font-mono font-semibold uppercase tracking-wider text-on-surface-variant/70 mb-2">
                                System
                            </p>
                        )}
                        {menuItems.slice(4).map(item => {
                            const isActive = location.pathname === item.path || (item.path !== '/dashboard' && location.pathname.startsWith(item.path));
                            return (
                                <Link 
                                    key={item.path} 
                                    to={item.path} 
                                    title={collapsed ? item.label : undefined}
                                    onClick={() => {
                                        if (isMobileDrawer) onCloseMobile();
                                    }}
                                    className={`flex items-center text-xs rounded-xl transition-colors duration-150 ${
                                        collapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'
                                    } ${
                                        isActive 
                                            ? 'bg-violet-500/12 text-violet-600 dark:text-violet-300 font-semibold' 
                                            : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-subtle font-medium'
                                    }`}
                                >
                                    <span className={`material-symbols-outlined text-[19px] shrink-0 ${isActive ? 'text-violet-600 dark:text-violet-400' : 'text-on-surface-variant'}`}>
                                        {item.icon}
                                    </span>
                                    {!collapsed && <span className="truncate">{item.label}</span>}
                                </Link>
                            );
                        })}
                    </div>
                </nav>

                {/* Academic Session Status */}
                {collapsed ? (
                    <div 
                        className="py-3 flex flex-col items-center justify-center border-t border-border-subtle cursor-pointer"
                        title={`Active Term: ${semesterLabel} | AI Engine Active`}
                        onClick={() => navigate('/semester')}
                    >
                        <div className="w-8 h-8 rounded-xl bg-surface-subtle flex items-center justify-center text-emerald-500 relative">
                            <span className="material-symbols-outlined text-[16px]">school</span>
                            <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        </div>
                    </div>
                ) : (
                    <div className="px-3.5 py-2.5 mx-3 mb-2 rounded-xl bg-surface-subtle/70 text-xs flex items-center justify-between">
                        <div className="min-w-0">
                            <span className="text-[10px] font-mono uppercase tracking-wider text-on-surface-variant block">Active Term</span>
                            <p className="text-xs font-semibold text-on-surface truncate">{semesterLabel}</p>
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            Ready
                        </span>
                    </div>
                )}

                {/* User Profile Footer */}
                <div className={`p-2.5 border-t border-border-subtle ${collapsed ? 'flex justify-center' : ''}`}>
                    <div 
                        onClick={() => {
                            navigate('/settings');
                            if (isMobileDrawer) onCloseMobile();
                        }}
                        title={collapsed ? `${displayName} (${user?.email || 'Student'}) - Settings` : undefined}
                        className={`flex items-center rounded-xl hover:bg-surface-subtle transition-colors cursor-pointer ${
                            collapsed ? 'p-1.5 justify-center' : 'gap-2.5 p-2'
                        }`}
                    >
                        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#8942E5] to-[#AC6AFF] text-white font-bold flex items-center justify-center text-xs shrink-0">
                            {initials}
                        </div>
                        {!collapsed && (
                            <>
                                <div className="min-w-0 flex-1">
                                    <p className="text-xs font-bold text-on-surface truncate" title={displayName}>{displayName}</p>
                                    <p className="text-[10px] text-on-surface-variant truncate font-medium" title={user?.email || 'Student'}>
                                        {user?.email || 'Student'}
                                    </p>
                                </div>
                                <span className="material-symbols-outlined text-on-surface-variant text-sm">chevron_right</span>
                            </>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    return (
        <>
            {/* Desktop Fixed Sidebar with Animated Width */}
            <aside 
                className={`fixed left-0 top-0 h-full flex flex-col z-40 bg-surface border-r border-border-subtle hidden md:flex transition-all duration-300 ease-in-out ${
                    isCollapsed ? 'w-[72px]' : 'w-[260px]'
                }`}
            >
                {renderNavContent(false)}
            </aside>

            {/* Mobile Slide-Over Drawer with Glass Backdrop */}
            {isMobileOpen && (
                <div className="fixed inset-0 z-50 md:hidden animate-fadeIn">
                    <div 
                        className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity" 
                        onClick={onCloseMobile}
                    />
                    <div className="fixed inset-y-0 left-0 w-[280px] bg-surface border-r border-border-subtle shadow-2xl z-10 flex flex-col transition-transform duration-300">
                        {renderNavContent(true)}
                    </div>
                </div>
            )}
        </>
    );
};

export default Sidebar;
