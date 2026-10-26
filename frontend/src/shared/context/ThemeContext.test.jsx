import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach } from 'vitest';
import { ThemeProvider, useTheme } from './ThemeContext';

const ThemeConsumer = () => {
    const { theme, isDark, toggleTheme } = useTheme();
    return (
        <div>
            <span data-testid="theme-val">{theme}</span>
            <span data-testid="is-dark-val">{isDark ? 'true' : 'false'}</span>
            <button onClick={toggleTheme}>Toggle Theme</button>
        </div>
    );
};

describe('ThemeContext', () => {
    beforeEach(() => {
        localStorage.clear();
        document.documentElement.classList.remove('dark');
    });

    it('defaults to light theme when no storage preference is set', () => {
        render(
            <ThemeProvider initialTheme="light">
                <ThemeConsumer />
            </ThemeProvider>
        );

        expect(screen.getByTestId('theme-val').textContent).toBe('light');
        expect(screen.getByTestId('is-dark-val').textContent).toBe('false');
        expect(document.documentElement.classList.contains('dark')).toBe(false);
    });

    it('toggles from light to dark and applies dark class to documentElement', () => {
        render(
            <ThemeProvider initialTheme="light">
                <ThemeConsumer />
            </ThemeProvider>
        );

        const btn = screen.getByText('Toggle Theme');
        fireEvent.click(btn);

        expect(screen.getByTestId('theme-val').textContent).toBe('dark');
        expect(screen.getByTestId('is-dark-val').textContent).toBe('true');
        expect(document.documentElement.classList.contains('dark')).toBe(true);
        expect(localStorage.getItem('studymate_theme')).toBe('dark');

        // Toggle back to light
        fireEvent.click(btn);
        expect(screen.getByTestId('theme-val').textContent).toBe('light');
        expect(screen.getByTestId('is-dark-val').textContent).toBe('false');
        expect(document.documentElement.classList.contains('dark')).toBe(false);
        expect(localStorage.getItem('studymate_theme')).toBe('light');
    });
});
