import React, { createContext, useContext, useState, useEffect } from 'react';

const SidebarContext = createContext({
    isCollapsed: false,
    toggleSidebar: () => {},
    setIsCollapsed: () => {},
    isMobileOpen: false,
    setIsMobileOpen: () => {},
    toggleMobileSidebar: () => {},
    closeMobileSidebar: () => {},
});

export const SidebarProvider = ({ children }) => {
    const [isCollapsed, setIsCollapsedState] = useState(() => {
        try {
            return localStorage.getItem('study_mate_sidebar_collapsed') === 'true';
        } catch {
            return false;
        }
    });

    const [isMobileOpen, setIsMobileOpen] = useState(false);

    const setIsCollapsed = (collapsed) => {
        setIsCollapsedState(collapsed);
        try {
            localStorage.setItem('study_mate_sidebar_collapsed', String(collapsed));
        } catch {
            // ignore storage failure
        }
    };

    const toggleSidebar = () => {
        setIsCollapsed((prev) => !prev);
    };

    const toggleMobileSidebar = () => {
        setIsMobileOpen((prev) => !prev);
    };

    const closeMobileSidebar = () => {
        setIsMobileOpen(false);
    };

    // Keyboard shortcut: Ctrl + B or Cmd + B to toggle sidebar
    useEffect(() => {
        const handleKeyDown = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                // Don't trigger if user is actively typing in an input or textarea
                if (['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
                e.preventDefault();
                toggleSidebar();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    return (
        <SidebarContext.Provider
            value={{
                isCollapsed,
                toggleSidebar,
                setIsCollapsed,
                isMobileOpen,
                setIsMobileOpen,
                toggleMobileSidebar,
                closeMobileSidebar,
            }}
        >
            {children}
        </SidebarContext.Provider>
    );
};

export const useSidebar = () => useContext(SidebarContext);

export default SidebarContext;
