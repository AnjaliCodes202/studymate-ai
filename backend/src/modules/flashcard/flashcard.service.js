import { FlashcardDeck } from './flashcard.model.js';
import aiClient from '../../services/ai/ai.client.js';
import logger from '../../utils/logger.js';

// BE-1: this file was 0 bytes and all of the deck-building logic lived in the
// controller, so none of it could be tested without constructing a request. The
// three stages below — deterministic cards, AI enrichment, deduplication — are
// the parts worth testing directly, and now can be.
//
// The ownership check stayed in the controller. It decides whether any of this
// runs, and moving it under the logic it guards would invert `SEC-3`.
//
// The module-level logger is used rather than `req.log`, because a service has
// no request. That is the precedent `BE-3` set for `chat.service.js`.

/** The deck already generated for a lecture, or null. */
export const findDeckForLecture = (lectureId) => FlashcardDeck.findOne({ lectureId });

/**
 * Cards derivable from a structured summary without asking the model anything.
 *
 * Each source contributes only when both of its fields are present, so a partial
 * summary yields fewer cards rather than cards with empty faces.
 */
export const buildDeterministicCards = (summary = {}) => {
    const cards = [];

    for (const term of summary.terminologies || []) {
        if (term.term && term.definition) {
            cards.push({ front: term.term, back: term.definition, category: 'Terminology' });
        }
    }

    for (const concept of summary.keyConcepts || []) {
        if (concept.title && concept.description) {
            cards.push({
                front: concept.title,
                back: concept.description,
                category: concept.category || 'Key Concept'
            });
        }
    }

    for (const topic of summary.examTopics || []) {
        if (topic.topic && topic.importance) {
            cards.push({
                front: topic.topic,
                back: `Importance: ${topic.importance}\nHistory: ${topic.historicalAppearance || 'Unknown'}`,
                category: 'Exam Topic'
            });
        }
    }

    return cards;
};

/**
 * Asks the AI service for extra cards, and **never fails the request**.
 *
 * A failure here costs quality, not availability: the deterministic cards are
 * still a usable deck, which is Core Principle 4. So every failure path returns
 * the cards it was given rather than throwing.
 */
export const enrichWithAi = async (summary, cards) => {
    try {
        logger.info({ summaryKeys: Object.keys(summary || {}) }, 'Sending summary to FastAPI');
        const response = await aiClient.post('/api/v1/flashcards/enrich', { summary });

        if (response.status !== 200) {
            logger.warn({ response: response.data },
                'AI Enrichment failed, falling back to deterministic cards only');
            const result = [...cards];
            result.aiFailed = true;
            return result;
        }

        const aiCards = response.data?.cards;
        if (!Array.isArray(aiCards)) {
            const result = [...cards];
            result.aiFailed = true;
            return result;
        }
        const result = [...cards, ...aiCards];
        result.model = response.data.model;
        return result;
    } catch (error) {
        logger.error({ err: error }, 'FastAPI error during enrichment');
        const result = [...cards];
        result.aiFailed = true;
        return result;
    }
};

/**
 * Drops cards whose front repeats one already seen, compared case- and
 * whitespace-insensitively. The first occurrence wins, so deterministic cards
 * take precedence over enriched ones with the same face.
 */
export const dedupeCards = (cards) => {
    const seen = new Set();
    const unique = [];

    for (const card of cards) {
        if (!card.front || !card.front.trim() || !card.back || !card.back.trim()) continue;
        
        card.front = card.front.trim();
        card.back = card.back.trim();
        if (!card.category || !card.category.trim()) card.category = 'Flashcard';
        
        const normalized = card.front.toLowerCase();
        if (!seen.has(normalized)) {
            seen.add(normalized);
            unique.push(card);
        }
    }

    return unique;
};

const inFlightDecks = new Map();

/** Builds and stores a deck for a lecture from its structured summary. */
export const createDeckForLecture = async (lectureId, summary) => {
    const key = String(lectureId);
    if (inFlightDecks.has(key)) {
        return inFlightDecks.get(key);
    }

    const task = (async () => {
        const deterministic = buildDeterministicCards(summary);
        const enriched = await enrichWithAi(summary, deterministic);

        const deck = new FlashcardDeck({
            lectureId,
            cards: dedupeCards(enriched),
            metadata: {
                sourceType: 'lecture',
                model: enriched.aiFailed ? 'deterministic-only' : (enriched.model ? `${enriched.model} + deterministic` : 'qwen2.5:3b + deterministic')
            }
        });

        try {
            await deck.save();
            return deck;
        } catch (error) {
            if (error?.code === 11000) {
                const existing = await findDeckForLecture(lectureId);
                if (existing) return existing;
            }
            throw error;
        }
    })();

    inFlightDecks.set(key, task);
    try {
        return await task;
    } finally {
        inFlightDecks.delete(key);
    }
};

/**
 * The deck as the API returns it. Shared by the cache-hit and freshly-generated
 * paths, which answered with identical shapes assembled separately before.
 */
export const toDeckResponse = (deck) => ({
    deckId: deck._id,
    generatedAt: deck.generatedAt,
    sourceType: deck.metadata?.sourceType || 'lecture',
    cardCount: deck.cards.length,
    cards: deck.cards
});
