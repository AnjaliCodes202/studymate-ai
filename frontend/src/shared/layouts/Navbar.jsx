import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/context/useAuth';
import { useTheme } from '../context/ThemeContext';

const Navbar = ({ onToggleSidebar }) => {
    const navigate = useNavigate();
    const { user, isAuthenticated, logout } = useAuth();
    const { theme, isDark, toggleTheme } = useTheme();
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const menuRef = useRef(null);

    // Close menu when clicking outside or pressing Escape
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (menuRef.current && !menuRef.current.contains(event.target)) {
                setIsMenuOpen(false);
            }
        };

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                setIsMenuOpen(false);
            }
        };

        if (isMenuOpen) {
            document.addEventListener('mousedown', handleClickOutside);
            document.addEventListener('keydown', handleKeyDown);
        }

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isMenuOpen]);

    const displayName = user?.name || user?.email || 'User';
    const initials = displayName
        .split(' ')
        .filter(Boolean)
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2) || 'U';

    const handleLogout = async () => {
        setIsMenuOpen(false);
        try {
            await logout();
        } finally {
            navigate('/login');
        }
    };

    return (
        <header className="sticky top-0 z-40 flex justify-between items-center w-full px-margin-mobile md:px-margin-desktop py-4 bg-surface border-b border-outline-variant md:ml-[260px] md:w-[calc(100%-260px)] transition-colors duration-200">
            <div className="flex items-center gap-3">
                <button 
                    type="button"
                    onClick={onToggleSidebar}
                    aria-label="Toggle navigation menu"
                    className="md:hidden p-2 hover:bg-surface-container-high rounded-full text-on-surface-variant transition-colors flex items-center justify-center"
                >
                    <span className="material-symbols-outlined text-[22px]">menu</span>
                </button>
                <div className="hidden md:flex items-center bg-surface-container px-4 py-2 rounded-full border border-outline-variant focus-within:border-primary transition-all">
                    <span className="material-symbols-outlined text-outline">search</span>
                    <input className="bg-transparent border-none focus:ring-0 text-body-sm w-64 ml-2" placeholder="Search resources..." type="text" />
                </div>
            </div>
            <div className="flex items-center gap-3">
                <div className="hidden sm:flex items-center gap-2 bg-on-tertiary-container/5 px-3 py-1.5 rounded-lg border border-outline-variant/30 min-w-0">
                    <div className="w-2 h-2 rounded-full bg-tertiary animate-pulse shrink-0"></div>
                    <span className="font-label-sm text-label-sm text-tertiary truncate" title="Google Classroom Synced">Google Classroom Synced</span>
                </div>

                {/* Notifications */}
                <button className="p-2 hover:bg-surface-container-high rounded-full text-on-surface-variant relative transition-colors">
                    <span className="material-symbols-outlined text-[20px]">notifications</span>
                    <span className="absolute top-2 right-2 w-2 h-2 bg-error rounded-full border-2 border-surface"></span>
                </button>

                {/* Theme Toggle Button */}
                <button
                    type="button"
                    onClick={toggleTheme}
                    id="theme-toggle-button"
                    aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
                    title={`Switch to ${isDark ? 'light' : 'dark'} mode`}
                    className="p-2 hover:bg-surface-container-high rounded-full text-on-surface-variant transition-colors flex items-center justify-center"
                >
                    <span className="material-symbols-outlined text-[20px]">
                        {isDark ? 'light_mode' : 'dark_mode'}
                    </span>
                </button>

                {/* Profile / Account Dropdown */}
                <div className="relative" ref={menuRef}>
                    <button
                        type="button"
                        id="user-profile-menu-button"
                        aria-label={displayName}
                        aria-expanded={isMenuOpen}
                        aria-haspopup="true"
                        onClick={() => setIsMenuOpen(!isMenuOpen)}
                        className={`p-1 rounded-full text-on-surface-variant transition-all flex items-center justify-center hover:bg-surface-container-high ${
                            isMenuOpen ? 'ring-2 ring-primary/40 bg-surface-container' : ''
                        }`}
                        title={displayName}
                    >
                        {user ? (
                            <div className="w-8 h-8 rounded-full bg-primary/10 border border-primary/20 text-primary font-bold flex items-center justify-center text-xs shadow-2xs">
                                {initials}
                            </div>
                        ) : (
                            <span className="material-symbols-outlined text-[26px]">account_circle</span>
                        )}
                    </button>

                    {/* Dropdown Menu */}
                    {isMenuOpen && (
                        <div
                            role="menu"
                            aria-orientation="vertical"
                            className="menu-dropdown-enter absolute right-0 top-full mt-2 w-64 bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-2xl p-2.5 z-50"
                        >
                            {/* User Info Header */}
                            {user ? (
                                <div className="p-3 mb-1.5 bg-surface-container rounded-xl flex items-center gap-3 border border-outline-variant/40">
                                    <div className="w-10 h-10 rounded-full bg-primary text-white font-bold flex items-center justify-center text-sm shadow-sm shrink-0">
                                        {initials}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs font-bold text-on-surface truncate" title={displayName}>
                                            {displayName}
                                        </p>
                                        <p className="text-[10px] text-on-surface-variant truncate" title={user.email}>
                                            {user.email || 'Signed in'}
                                        </p>
                                    </div>
                                </div>
                            ) : (
                                <div className="p-2.5 mb-1.5 text-center text-xs text-on-surface-variant">
                                    Not signed in
                                </div>
                            )}

                            {/* Menu Actions */}
                            <div className="space-y-1">
                                {user ? (
                                    <>
                                        <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                                setIsMenuOpen(false);
                                                navigate('/settings');
                                            }}
                                            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold text-on-surface hover:bg-surface-container transition-colors"
                                        >
                                            <span className="material-symbols-outlined text-[18px] text-primary">
                                                manage_accounts
                                            </span>
                                            <span>Profile & Settings</span>
                                        </button>

                                        <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                                setIsMenuOpen(false);
                                                navigate('/dashboard');
                                            }}
                                            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold text-on-surface hover:bg-surface-container transition-colors"
                                        >
                                            <span className="material-symbols-outlined text-[18px] text-primary">
                                                dashboard
                                            </span>
                                            <span>Dashboard</span>
                                        </button>

                                        {/* In-Menu Theme Switcher */}
                                        <button
                                            type="button"
                                            role="menuitem"
                                            onClick={toggleTheme}
                                            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-on-surface hover:bg-surface-container transition-colors"
                                        >
                                            <div className="flex items-center gap-3">
                                                <span className="material-symbols-outlined text-[18px] text-primary">
                                                    {isDark ? 'light_mode' : 'dark_mode'}
                                                </span>
                                                <span>{isDark ? 'Light Theme' : 'Dark Theme'}</span>
                                            </div>
                                            <div className={`w-8 h-4 flex items-center rounded-full p-0.5 transition-colors ${isDark ? 'bg-primary justify-end' : 'bg-outline-variant justify-start'}`}>
                                                <div className="w-3 h-3 rounded-full bg-white shadow-xs"></div>
                                            </div>
                                        </button>

                                        <div className="my-1.5 border-t border-outline-variant/60" />

                                        <button
                                            type="button"
                                            role="menuitem"
                                            onClick={handleLogout}
                                            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold text-error hover:bg-error-container/20 transition-colors"
                                        >
                                            <span className="material-symbols-outlined text-[18px] text-error">
                                                logout
                                            </span>
                                            <span>Log out</span>
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        {/* In-Menu Theme Switcher for guest */}
                                        <button
                                            type="button"
                                            role="menuitem"
                                            onClick={toggleTheme}
                                            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-on-surface hover:bg-surface-container transition-colors"
                                        >
                                            <div className="flex items-center gap-3">
                                                <span className="material-symbols-outlined text-[18px] text-primary">
                                                    {isDark ? 'light_mode' : 'dark_mode'}
                                                </span>
                                                <span>{isDark ? 'Light Theme' : 'Dark Theme'}</span>
                                            </div>
                                            <div className={`w-8 h-4 flex items-center rounded-full p-0.5 transition-colors ${isDark ? 'bg-primary justify-end' : 'bg-outline-variant justify-start'}`}>
                                                <div className="w-3 h-3 rounded-full bg-white shadow-xs"></div>
                                            </div>
                                        </button>

                                        <div className="my-1.5 border-t border-outline-variant/60" />

                                        <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                                setIsMenuOpen(false);
                                                navigate('/login');
                                            }}
                                            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold text-on-surface hover:bg-surface-container transition-colors"
                                        >
                                            <span className="material-symbols-outlined text-[18px] text-primary">
                                                login
                                            </span>
                                            <span>Log in</span>
                                        </button>
                                        <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                                setIsMenuOpen(false);
                                                navigate('/signup');
                                            }}
                                            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold text-on-surface hover:bg-surface-container transition-colors"
                                        >
                                            <span className="material-symbols-outlined text-[18px] text-primary">
                                                person_add
                                            </span>
                                            <span>Sign up</span>
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </header>
    );
};

export default Navbar;
