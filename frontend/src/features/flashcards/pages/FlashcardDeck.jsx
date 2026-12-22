import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import useSWR from 'swr';
import Flashcard from '../components/Flashcard';
import { getFlashcardsByLecture } from '../../../services/flashcardApi.js';
import { getLecture, isLecturePending } from '../../../services/lectureApi.js';

const FlashcardDeck = () => {
    const { id } = useParams();
    const lectureId = id;

    const [cards, setCards] = useState([]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const inFlightRef = useRef(false);
    const loadedRef = useRef(false);

    const { data: lectureData } = useSWR(
        lectureId ? ['lectureDetails', lectureId] : null,
        async ([, fetchId]) => {
            const res = await getLecture(fetchId);
            return res?.success ? res.data : null;
        },
        { refreshInterval: (data) => (isLecturePending(data?.status) ? 5000 : 0) }
    );

    const isLectureProcessing = isLecturePending(lectureData?.status);

    const fetchCards = useCallback(async () => {
        if (inFlightRef.current || loadedRef.current) return;
        inFlightRef.current = true;
        try {
            setLoading(true);
            setError(null);
            const data = await getFlashcardsByLecture(lectureId);

            if (data.success && data.data && data.data.cards) {
                loadedRef.current = true;
                setCards(data.data.cards);
            } else {
                setError('Failed to load flashcards. ' + (data.message || ''));
            }
        } catch (err) {
            if (err?.response?.status === 404 && isLectureProcessing) {
                return;
            }
            console.error('Error fetching flashcards:', err);
            setError(err?.response?.data?.message || 'Network error while fetching flashcards.');
        } finally {
            inFlightRef.current = false;
            setLoading(false);
        }
    }, [lectureId, isLectureProcessing]);

    useEffect(() => {
        loadedRef.current = false;
        inFlightRef.current = false;
    }, [lectureId]);

    useEffect(() => {
        if (!lectureId) {
            setLoading(false);
            return;
        }

        fetchCards();
    }, [lectureId, lectureData?.status, fetchCards]);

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
            <div className="anime-hud-card p-8 text-center text-rose-500 max-w-lg mx-auto mt-8 font-semibold text-sm">
                No lecture selected. Please select a lecture to view flashcards.
            </div>
        );
    }

    if (loading || (isLectureProcessing && cards.length === 0)) {
        return (
            <div className="flex h-72 items-center justify-center">
                <div className="flex flex-col items-center gap-3 text-center">
                    <div className="w-8 h-8 border-2 border-rose-500 border-t-transparent rounded-full animate-spin"></div>
                    <p className="text-xs text-on-surface-variant font-medium">
                        {isLectureProcessing
                            ? 'Processing PDF and Preparing Active Recall Deck…'
                            : 'Generating Active Recall Deck…'}
                    </p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="anime-hud-card p-8 text-center text-rose-500 max-w-lg mx-auto mt-8 border-rose-500/40">
                {error}
            </div>
        );
    }

    if (!cards || cards.length === 0) {
        return (
            <div className="anime-hud-card p-8 text-center text-on-surface-variant max-w-lg mx-auto mt-8">
                No flashcards found for this lecture.
            </div>
        );
    }

    const currentCard = cards[currentIndex];
    const progressPercent = Math.round(((currentIndex + 1) / cards.length) * 100);

    return (
        <div className="space-y-6 max-w-4xl mx-auto">
            {/* Top Navigation Bar */}
            <div className="flex items-center justify-between pb-4 border-b border-border-subtle">
                <div className="flex items-center gap-3">
                    <Link 
                        to={`/lecture/${lectureId}`} 
                        className="p-2.5 border border-border-subtle hover:border-blue-400/50 hover:bg-surface-subtle rounded-xl text-on-surface-variant hover:text-blue-500 transition-colors flex items-center justify-center cursor-pointer shadow-2xs"
                    >
                        <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                    </Link>
                    <div>
                        <h2 className="text-2xl font-extrabold text-on-surface tracking-tight">Active Recall 3D Deck</h2>
                        <p className="text-xs text-on-surface-variant font-medium">Spaced repetition and tactile memory retention</p>
                    </div>
                </div>

                {/* Counter & Progress */}
                <div className="flex items-center gap-4">
                    <div className="hidden sm:flex items-center gap-2">
                        <div className="w-28 h-2 bg-surface-subtle border border-border-subtle rounded-full overflow-hidden">
                            <div 
                                className="h-full bg-gradient-to-r from-blue-600 via-blue-500 to-lime-400 transition-all duration-300 rounded-full" 
                                style={{ width: `${progressPercent}%` }} 
                            />
                        </div>
                        <span className="text-xs font-bold text-on-surface">{progressPercent}%</span>
                    </div>

                    <div className="text-blue-600 dark:text-blue-400 font-bold text-xs bg-blue-500/10 px-3 py-1 rounded-lg border border-blue-500/25">
                        {currentIndex + 1} / {cards.length}
                    </div>
                </div>
            </div>
            
            {/* 3D Flashcard Display Area */}
            <div className="min-h-[calc(100vh-14rem)] flex flex-col items-center justify-center gap-8 py-4">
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
                        className="w-11 h-11 rounded-xl border border-border-subtle bg-surface-card hover:bg-surface-subtle hover:border-blue-400/50 disabled:opacity-30 disabled:pointer-events-none transition-all flex items-center justify-center text-on-surface shadow-xs cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-lg">chevron_left</span>
                    </button>
                    
                    <span className="text-xs text-on-surface-variant hidden sm:flex items-center gap-2 font-medium">
                        <kbd className="px-2 py-0.5 bg-surface-subtle border border-border-subtle rounded-md text-[10px] font-bold">Space</kbd>
                        <span>flip</span>
                        <span>•</span>
                        <kbd className="px-2 py-0.5 bg-surface-subtle border border-border-subtle rounded-md text-[10px] font-bold">←</kbd>
                        <kbd className="px-2 py-0.5 bg-surface-subtle border border-border-subtle rounded-md text-[10px] font-bold">→</kbd>
                        <span>navigate</span>
                    </span>

                    <button 
                        onClick={nextCard} 
                        disabled={currentIndex === cards.length - 1}
                        aria-label="Next card"
                        className="w-11 h-11 rounded-xl border border-border-subtle bg-surface-card hover:bg-surface-subtle hover:border-blue-400/50 disabled:opacity-30 disabled:pointer-events-none transition-all flex items-center justify-center text-on-surface shadow-xs cursor-pointer"
                    >
                        <span className="material-symbols-outlined text-lg">chevron_right</span>
                    </button>
                </div>
            </div>
        </div>
    );
};

export default FlashcardDeck;
