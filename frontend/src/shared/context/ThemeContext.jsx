import React, { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext();

export const ThemeProvider = ({ children, initialTheme = null }) => {
    const [theme, setTheme] = useState(() => {
        if (initialTheme) return initialTheme;
        try {
            const saved = localStorage.getItem('studymate_theme');
            if (saved === 'dark' || saved === 'light') return saved;
            if (typeof window !== 'undefined' && window.matchMedia) {
                return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
            }
        } catch {
            // Ignore localStorage errors in SSR / restricted environments
        }
        return 'light';
    });

    useEffect(() => {
        const root = document.documentElement;
        if (theme === 'dark') {
            root.classList.add('dark');
        } else {
            root.classList.remove('dark');
        }
        try {
            localStorage.setItem('studymate_theme', theme);
        } catch {
            // Ignore
        }
    }, [theme]);

    const toggleTheme = () => {
        setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
    };

    return (
        <ThemeContext.Provider value={{ theme, isDark: theme === 'dark', toggleTheme, setTheme }}>
            {children}
        </ThemeContext.Provider>
    );
};

export const useTheme = () => {
    const context = useContext(ThemeContext);
    if (!context) {
        // Return default safe object if rendered without provider (for standalone tests)
        return {
            theme: 'light',
            isDark: false,
            toggleTheme: () => {},
            setTheme: () => {}
        };
    }
    return context;
};

export default ThemeContext;
