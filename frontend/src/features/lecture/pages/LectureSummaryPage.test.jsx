import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import LectureSummaryPage from './LectureSummaryPage';
import * as lectureApi from '../../../services/lectureApi';

vi.mock('../../../services/lectureApi');

describe('LectureSummaryPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders "No lecture selected" when no ID is provided in route', () => {
        render(
            <MemoryRouter initialEntries={['/lecture/summary']}>
                <Routes>
                    <Route path="/lecture/summary" element={<LectureSummaryPage />} />
                </Routes>
            </MemoryRouter>
        );

        expect(screen.getByText(/No lecture selected/i)).toBeInTheDocument();
        expect(lectureApi.getLectureSummary).not.toHaveBeenCalled();
    });

    it('fetches summary when lecture ID is present', async () => {
        lectureApi.getLectureSummary.mockResolvedValue({
            success: true,
            data: {
                overview: 'Test overview',
                keyConcepts: [],
                terminologies: [],
                examTopics: [],
                generatedAt: new Date().toISOString()
            }
        });

        render(
            <MemoryRouter initialEntries={['/lecture/123/summary']}>
                <Routes>
                    <Route path="/lecture/:id/summary" element={<LectureSummaryPage />} />
                </Routes>
            </MemoryRouter>
        );

        expect(lectureApi.getLectureSummary).toHaveBeenCalledWith('123');
        await waitFor(() => {
            expect(screen.getByText('Test overview')).toBeInTheDocument();
        });
    });
});
