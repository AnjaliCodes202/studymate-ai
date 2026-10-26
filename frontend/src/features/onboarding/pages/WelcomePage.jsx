import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createSemester } from '../../../services/semesterApi';

// API-6: this screen has always been step 1 of onboarding and has always asked
// which semester the student is in — and every one of the eight buttons ignored
// its own value and navigated on. The number reached nothing, so no semester was
// ever created, no subject could be attached to one, and Google Classroom sync
// refused every user for want of an active semester.
//
// The selection is now persisted before advancing. Semester 6 also used to be
// highlighted regardless of what the student had chosen; the highlight now
// follows the actual selection.

const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8];

const WelcomePage = () => {
    const navigate = useNavigate();
    const [selected, setSelected] = useState(null);
    const [error, setError] = useState('');

    const choose = async (number) => {
        setSelected(number);
        setError('');
        try {
            await createSemester(number);
            navigate('/connect-classroom');
        } catch (requestError) {
            setSelected(null);
            setError(
                requestError.response?.data?.message
                || 'Could not save your semester. Please try again.'
            );
        }
    };

    return (
        <div className="min-h-screen flex flex-col">
            <header className="p-10 flex justify-between items-center border-b">
                <h1 className="font-black text-primary text-2xl">StudyMate AI</h1>
                <span className="font-bold">Step 1 of 3</span>
            </header>
            <main className="flex-1 flex flex-col items-center justify-center p-10 text-center">
                <h1 className="text-4xl font-bold mb-4">Welcome to StudyMate!</h1>
                <p className="text-on-surface-variant max-w-xl mb-12">Select your current semester to personalize your dashboard.</p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-6 max-w-4xl w-full">
                    {SEMESTERS.map(s => (
                        <button
                            key={s}
                            disabled={selected !== null}
                            onClick={() => choose(s)}
                            className={`p-8 border-2 rounded-2xl font-bold text-xl hover:border-primary transition-all disabled:opacity-60 ${s === selected ? 'border-primary bg-primary/5' : ''}`}
                        >
                            Sem {s}
                        </button>
                    ))}
                </div>
                {error && (
                    <p className="mt-8 text-error font-medium">{error}</p>
                )}
            </main>
        </div>
    );
};

export default WelcomePage;
