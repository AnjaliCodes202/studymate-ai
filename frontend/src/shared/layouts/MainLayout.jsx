import { useState, useEffect } from 'react';
import { useLocation, Link } from 'react-router-dom';
import Sidebar from './Sidebar';
import Navbar from './Navbar';

const MainLayout = ({ children }) => {
    const location = useLocation();
    const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
    const isFullWidthWorkspace = location.pathname.startsWith('/videos/') || location.pathname.startsWith('/assignments') || location.pathname.startsWith('/lecture/');

    // Auto-close mobile drawer on route transition
    useEffect(() => {
        setIsMobileNavOpen(false);
    }, [location.pathname]);

    const mobileBottomItems = [
        { icon: 'dashboard', label: 'Dashboard', path: '/dashboard' },
        { icon: 'school', label: 'Courses', path: '/semester' },
        { icon: 'assignment', label: 'Tasks', path: '/assignments' },
        { icon: 'play_circle', label: 'Videos', path: '/videos' },
    ];

    return (
        <div className="min-h-screen bg-background dark:bg-[#08070e] text-on-background dark:text-[#f3effc] relative flex flex-col transition-colors duration-200">
            <Sidebar 
                isMobileOpen={isMobileNavOpen} 
                onCloseMobile={() => setIsMobileNavOpen(false)} 
            />
            
            <Navbar 
                onToggleSidebar={() => setIsMobileNavOpen((prev) => !prev)} 
            />

            <main 
                key={location.pathname} 
                className={`page-enter flex-1 md:ml-[260px] p-margin-mobile md:p-margin-desktop pb-24 md:pb-8 ${isFullWidthWorkspace ? 'w-full max-w-[1580px]' : 'max-w-container-max mx-auto'}`}
            >
                {children}
            </main>

            {/* Mobile Bottom Navigation Bar (Ultra-responsive for phones & small tablets) */}
            <nav 
                aria-label="Mobile Navigation Bar"
                className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface/90 dark:bg-black/85 backdrop-blur-xl border-t border-outline-variant/60 px-2 py-1.5 flex items-center justify-around shadow-lg"
            >
                {mobileBottomItems.map((item) => {
                    const isActive = location.pathname === item.path || (item.path !== '/dashboard' && location.pathname.startsWith(item.path));
                    return (
                        <Link
                            key={item.path}
                            to={item.path}
                            className={`flex flex-col items-center justify-center py-1 px-3 rounded-xl transition-all ${
                                isActive 
                                    ? 'text-primary font-bold scale-105' 
                                    : 'text-on-surface-variant hover:text-on-surface'
                            }`}
                        >
                            <span className={`material-symbols-outlined text-[20px] ${isActive ? 'text-primary' : ''}`}>
                                {item.icon}
                            </span>
                            <span className="text-[10px] mt-0.5 tracking-tight">{item.label}</span>
                            {isActive && <span className="w-1 h-1 rounded-full bg-primary mt-0.5" />}
                        </Link>
                    );
                })}

                {/* More / Menu Drawer trigger */}
                <button
                    type="button"
                    onClick={() => setIsMobileNavOpen(true)}
                    className="flex flex-col items-center justify-center py-1 px-3 rounded-xl text-on-surface-variant hover:text-on-surface transition-all"
                >
                    <span className="material-symbols-outlined text-[20px]">more_horiz</span>
                    <span className="text-[10px] mt-0.5 tracking-tight">More</span>
                </button>
            </nav>
        </div>
    );
};

export default MainLayout;
