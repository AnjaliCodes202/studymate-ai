import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import FlashcardDeck from './FlashcardDeck';
import * as flashcardApi from '../../../services/flashcardApi';

vi.mock('../../../services/flashcardApi');

describe('FlashcardDeck', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders "No lecture selected" when no ID is provided in route', () => {
        render(
            <MemoryRouter initialEntries={['/flashcards']}>
                <Routes>
                    <Route path="/flashcards" element={<FlashcardDeck />} />
                </Routes>
            </MemoryRouter>
        );

        expect(screen.getByText(/No lecture selected/i)).toBeInTheDocument();
        expect(flashcardApi.getFlashcardsByLecture).not.toHaveBeenCalled();
    });

    it('fetches flashcards when lecture ID is present', async () => {
        flashcardApi.getFlashcardsByLecture.mockResolvedValue({
            success: true,
            data: { cards: [{ id: '1', front: 'Front', back: 'Back', difficulty: 'easy' }] }
        });

        render(
            <MemoryRouter initialEntries={['/flashcards/123']}>
                <Routes>
                    <Route path="/flashcards/:id" element={<FlashcardDeck />} />
                </Routes>
            </MemoryRouter>
        );

        expect(flashcardApi.getFlashcardsByLecture).toHaveBeenCalledWith('123');
        await waitFor(() => {
            expect(screen.getByText('Front')).toBeInTheDocument();
        });
    });
});
