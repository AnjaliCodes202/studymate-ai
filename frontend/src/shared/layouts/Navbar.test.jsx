import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Navbar from './Navbar';
import { useAuth } from '../../features/auth/context/useAuth';

vi.mock('../../features/auth/context/useAuth');

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual('react-router-dom');
    return {
        ...actual,
        useNavigate: () => mockNavigate
    };
});

describe('Navbar', () => {
    const mockLogout = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders profile button with user initials when signed in', () => {
        useAuth.mockReturnValue({
            user: { name: 'Anjali Kumari', email: '2305599@kiit.ac.in' },
            isAuthenticated: true,
            logout: mockLogout
        });

        render(
            <MemoryRouter>
                <Navbar />
            </MemoryRouter>
        );

        // Shows initials "AK"
        expect(screen.getByText('AK')).toBeInTheDocument();
    });

    it('opens dropdown menu on click with Profile, Dashboard, and Logout options', async () => {
        useAuth.mockReturnValue({
            user: { name: 'Anjali Kumari', email: '2305599@kiit.ac.in' },
            isAuthenticated: true,
            logout: mockLogout
        });

        render(
            <MemoryRouter>
                <Navbar />
            </MemoryRouter>
        );

        const profileButton = screen.getByRole('button', { name: /Anjali Kumari/i });
        fireEvent.click(profileButton);

        // Dropdown menu elements
        expect(screen.getByText('2305599@kiit.ac.in')).toBeInTheDocument();
        expect(screen.getByText('Profile & Settings')).toBeInTheDocument();
        expect(screen.getByText('Dashboard')).toBeInTheDocument();
        expect(screen.getByText('Log out')).toBeInTheDocument();

        // Clicking Profile & Settings
        fireEvent.click(screen.getByText('Profile & Settings'));
        expect(mockNavigate).toHaveBeenCalledWith('/settings');
    });

    it('handles logout and navigates to /login', async () => {
        useAuth.mockReturnValue({
            user: { name: 'Anjali Kumari', email: '2305599@kiit.ac.in' },
            isAuthenticated: true,
            logout: mockLogout
        });

        render(
            <MemoryRouter>
                <Navbar />
            </MemoryRouter>
        );

        const profileButton = screen.getByRole('button', { name: /Anjali Kumari/i });
        fireEvent.click(profileButton);

        const logoutBtn = screen.getByText('Log out');
        fireEvent.click(logoutBtn);

        await waitFor(() => {
            expect(mockLogout).toHaveBeenCalled();
            expect(mockNavigate).toHaveBeenCalledWith('/login');
        });
    });

    it('closes dropdown menu when pressing Escape', () => {
        useAuth.mockReturnValue({
            user: { name: 'Anjali Kumari', email: '2305599@kiit.ac.in' },
            isAuthenticated: true,
            logout: mockLogout
        });

        render(
            <MemoryRouter>
                <Navbar />
            </MemoryRouter>
        );

        const profileButton = screen.getByRole('button', { name: /Anjali Kumari/i });
        fireEvent.click(profileButton);
        expect(screen.getByText('Profile & Settings')).toBeInTheDocument();

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByText('Profile & Settings')).not.toBeInTheDocument();
    });

    it('renders theme toggle button in navbar', () => {
        useAuth.mockReturnValue({
            user: { name: 'Anjali Kumari' },
            isAuthenticated: true,
            logout: mockLogout
        });

        render(
            <MemoryRouter>
                <Navbar />
            </MemoryRouter>
        );

        const themeToggleBtn = screen.getByRole('button', { name: /switch to/i });
        expect(themeToggleBtn).toBeInTheDocument();
    });
});
