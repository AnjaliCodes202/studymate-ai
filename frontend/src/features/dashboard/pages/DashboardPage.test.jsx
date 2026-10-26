import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, describe, it, expect } from 'vitest';
import DashboardPage from './DashboardPage';
import { useAuth } from '../../auth/context/useAuth';
import { useClassroomSync } from '../../../shared/hooks/useClassroomSync';

vi.mock('../../auth/context/useAuth');
vi.mock('../../../shared/hooks/useClassroomSync');
vi.mock('../../../services/assignmentApi', () => ({
    getAssignments: vi.fn().mockResolvedValue([])
}));

describe('DashboardPage', () => {
    it('renders the user name from auth context', () => {
        useAuth.mockReturnValue({ user: { name: 'Alex' } });
        useClassroomSync.mockReturnValue({ syncStatus: null, isActive: false });

        render(
            <MemoryRouter>
                <DashboardPage />
            </MemoryRouter>
        );

        expect(screen.getByText('Good morning, Alex 👋')).toBeInTheDocument();
    });

    it('renders a generic greeting when user name is absent', () => {
        useAuth.mockReturnValue({ user: null });
        useClassroomSync.mockReturnValue({ syncStatus: null, isActive: false });

        render(
            <MemoryRouter>
                <DashboardPage />
            </MemoryRouter>
        );

        expect(screen.getByText('Good morning 👋')).toBeInTheDocument();
    });

    it('displays sync progress banner when sync is active', () => {
        useAuth.mockReturnValue({ user: { name: 'Alex' } });
        useClassroomSync.mockReturnValue({ syncStatus: { progress: 42 }, isActive: true });

        render(
            <MemoryRouter>
                <DashboardPage />
            </MemoryRouter>
        );

        expect(screen.getByText('Importing from Google Classroom — 42% complete.')).toBeInTheDocument();
    });

    it('displays error banner when last sync had errors and is not active', () => {
        useAuth.mockReturnValue({ user: { name: 'Alex' } });
        useClassroomSync.mockReturnValue({ syncStatus: { status: 'partial', errorCount: 3 }, isActive: false });

        render(
            <MemoryRouter>
                <DashboardPage />
            </MemoryRouter>
        );

        expect(screen.getByText('The last Classroom sync finished with 3 error(s).')).toBeInTheDocument();
    });

    it('displays empty state messages for progress, deadlines, and subjects', () => {
        useAuth.mockReturnValue({ user: { name: 'Alex' } });
        useClassroomSync.mockReturnValue({ syncStatus: null, isActive: false });

        render(
            <MemoryRouter>
                <DashboardPage />
            </MemoryRouter>
        );

        expect(screen.getByText('Progress tracking is not available yet.')).toBeInTheDocument();
        expect(screen.getByText('Assignment deadlines are not available yet.')).toBeInTheDocument();
        expect(screen.getByText('Your subjects are not available yet.')).toBeInTheDocument();
    });
});
