import { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import Flashcard from '../components/Flashcard';
import { getFlashcardsByLecture } from '../../../services/flashcardApi.js';

const FlashcardDeck = () => {
    const { id } = useParams();
    const lectureId = id;

    const [cards, setCards] = useState([]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        if (!lectureId) {
            setLoading(false);
            return;
        }

        const fetchCards = async () => {
            try {
                setLoading(true);
                const data = await getFlashcardsByLecture(lectureId);
                
                if (data.success && data.data && data.data.cards) {
                    setCards(data.data.cards);
                } else {
                    setError('Failed to load flashcards. ' + (data.message || ''));
                }
            } catch (err) {
                console.error('Error fetching flashcards:', err);
                setError('Network error while fetching flashcards.');
            } finally {
                setLoading(false);
            }
        };

        fetchCards();
    }, [lectureId]);

    const nextCard = () => {
        if (currentIndex < cards.length - 1) setCurrentIndex(prev => prev + 1);
    };

    const prevCard = () => {
        if (currentIndex > 0) setCurrentIndex(prev => prev - 1);
    };

    // Keyboard navigation
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'ArrowRight') {
                nextCard();
            } else if (e.key === 'ArrowLeft') {
                prevCard();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [currentIndex, cards.length]);

    if (!lectureId) {
        return (
            <div className="p-8 text-center text-error bg-error-container rounded-2xl mt-8 mx-auto max-w-lg border border-error/30 shadow-sm">
                No lecture selected. Please select a lecture to view flashcards.
            </div>
        );
    }

    if (loading) {
        return (
            <div className="flex h-72 items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <div className="w-10 h-10 border-3 border-primary border-t-transparent rounded-full animate-spin"></div>
                    <p className="text-on-surface-variant font-medium text-xs">Generating AI Flashcards...</p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="p-8 text-center text-error bg-error-container rounded-2xl border border-error/30 max-w-lg mx-auto">
                {error}
            </div>
        );
    }

    if (!cards || cards.length === 0) {
        return (
            <div className="p-8 text-center text-on-surface-variant bg-surface-container rounded-2xl border border-outline-variant max-w-lg mx-auto">
                No flashcards found for this lecture.
            </div>
        );
    }

    const currentCard = cards[currentIndex];
    const progressPercent = Math.round(((currentIndex + 1) / cards.length) * 100);

    return (
        <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in duration-300">
            {/* Top Navigation Bar */}
            <div className="flex items-center justify-between pb-4 border-b border-outline-variant/60">
                <div className="flex items-center gap-3">
                    <Link 
                        to={`/lecture/${lectureId}`} 
                        className="p-2 hover:bg-surface-container rounded-full text-on-surface-variant transition-colors flex items-center justify-center"
                    >
                        <span className="material-symbols-outlined text-lg">arrow_back</span>
                    </Link>
                    <div>
                        <h2 className="font-headline-lg text-xl font-bold text-on-surface">Interactive Flashcards</h2>
                        <p className="text-xs text-on-surface-variant">Spaced repetition and active recall study mode</p>
                    </div>
                </div>

                {/* Counter & Progress Pill */}
                <div className="flex items-center gap-3">
                    <div className="hidden sm:flex items-center gap-2">
                        <div className="w-24 h-2 bg-outline-variant/40 rounded-full overflow-hidden">
                            <div 
                                className="h-full bg-gradient-to-r from-primary to-cyan-400 transition-all duration-500 ease-out rounded-full" 
                                style={{ width: `${progressPercent}%` }} 
                            />
                        </div>
                        <span className="text-[11px] font-bold text-primary font-mono">{progressPercent}%</span>
                    </div>

                    <div className="text-on-surface-variant font-semibold text-xs bg-surface-container px-3.5 py-1.5 rounded-full border border-outline-variant">
                        {currentIndex + 1} / {cards.length}
                    </div>
                </div>
            </div>
            
            {/* 3D Flashcard Display Area with Entry Transition */}
            <div className="flex flex-col items-center gap-8 py-4">
                <div key={currentIndex} className="question-enter w-full flex justify-center">
                    <Flashcard 
                        front={currentCard.front} 
                        back={currentCard.back} 
                        category={currentCard.category}
                    />
                </div>
                
                {/* Control Bar */}
                <div className="flex items-center gap-6">
                    <button 
                        onClick={prevCard} 
                        disabled={currentIndex === 0}
                        aria-label="Previous card"
                        className="w-12 h-12 rounded-full bg-surface-container hover:bg-surface-container-high disabled:opacity-40 transition-all duration-200 flex items-center justify-center border border-outline-variant shadow-sm active:scale-95"
                    >
                        <span className="material-symbols-outlined text-xl">chevron_left</span>
                    </button>
                    
                    <span className="text-xs font-semibold text-on-surface-variant hidden sm:flex items-center gap-1.5">
                        <kbd className="px-2 py-0.5 bg-surface-container border border-outline-variant/60 rounded text-[11px] font-mono">Space</kbd>
                        <span>flip</span>
                        <span>•</span>
                        <kbd className="px-2 py-0.5 bg-surface-container border border-outline-variant/60 rounded text-[11px] font-mono">←</kbd>
                        <kbd className="px-2 py-0.5 bg-surface-container border border-outline-variant/60 rounded text-[11px] font-mono">→</kbd>
                        <span>cards</span>
                    </span>

                    <button 
                        onClick={nextCard} 
                        disabled={currentIndex === cards.length - 1}
                        aria-label="Next card"
                        className="w-12 h-12 rounded-full bg-surface-container hover:bg-surface-container-high disabled:opacity-40 transition-all duration-200 flex items-center justify-center border border-outline-variant shadow-sm active:scale-95"
                    >
                        <span className="material-symbols-outlined text-xl">chevron_right</span>
                    </button>
                </div>
            </div>
        </div>
    );
};

export default FlashcardDeck;
