import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
import DeadlineCalendar from './DeadlineCalendar';

describe('DeadlineCalendar', () => {
    it('renders the calendar header and weekdays', () => {
        render(
            <MemoryRouter>
                <DeadlineCalendar initialAssignments={[]} />
            </MemoryRouter>
        );

        expect(screen.getByText('Calendar')).toBeInTheDocument();
        expect(screen.getByText('Upcoming Deadlines')).toBeInTheDocument();
        expect(screen.getByText('Assignment deadlines are not available yet.')).toBeInTheDocument();
        // Check weekday initials
        expect(screen.getAllByText('M').length).toBeGreaterThan(0);
        expect(screen.getAllByText('T').length).toBeGreaterThan(0);
        expect(screen.getAllByText('W').length).toBeGreaterThan(0);
        expect(screen.getAllByText('F').length).toBeGreaterThan(0);
    });

    it('highlights a day with an assignment due in 2 days and shows subject on hover', async () => {
        const inTwoDays = new Date();
        inTwoDays.setDate(inTwoDays.getDate() + 2);

        const mockAssignments = [
            {
                _id: 'assign-1',
                title: 'Binary Search Tree Lab',
                category: 'Assignment',
                dueDate: inTwoDays.toISOString(),
                subjectId: {
                    _id: 'sub-1',
                    name: 'Data Structures'
                }
            }
        ];

        render(
            <MemoryRouter>
                <DeadlineCalendar initialAssignments={mockAssignments} />
            </MemoryRouter>
        );

        // Should appear in upcoming deadlines section
        expect(screen.getByText('Data Structures')).toBeInTheDocument();
        expect(screen.getByText('Binary Search Tree Lab')).toBeInTheDocument();
        expect(screen.getAllByText('Due in 2 days').length).toBeGreaterThan(0);

        // Find the date button corresponding to inTwoDays date
        const targetDayNum = inTwoDays.getDate().toString();
        const dayButtons = screen.getAllByRole('button');
        const targetButton = dayButtons.find(btn => btn.textContent.includes(targetDayNum));

        expect(targetButton).toBeDefined();

        // Hover over the target day button
        if (targetButton) {
            fireEvent.mouseEnter(targetButton.parentElement);

            // Popover should appear with subject and details
            expect(screen.getAllByText('Data Structures').length).toBeGreaterThan(1);
            expect(screen.getByText('View Details →')).toBeInTheDocument();
        }
    });

    it('navigates to previous and next months', () => {
        render(
            <MemoryRouter>
                <DeadlineCalendar initialAssignments={[]} />
            </MemoryRouter>
        );

        const nextBtn = screen.getByLabelText('Next Month');
        const prevBtn = screen.getByLabelText('Previous Month');

        fireEvent.click(nextBtn);
        // After clicking next month, "Today" button should appear to jump back
        expect(screen.getByText('Today')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Today'));
        // Jumped back to today
        expect(screen.queryByText('Today')).not.toBeInTheDocument();
    });
});
