import { Lecture } from '../lecture/lecture.model.js';
import { isOwnedBy } from '../../utils/ownership.js';
import catchAsync from '../../utils/catchAsync.js';
import AppError from '../../utils/AppError.js';
import * as flashcardService from './flashcard.service.js';

// BE-3 brought this module onto the shared error and logging mechanisms. BE-1
// moved the deck-building out from under them — card generation, AI enrichment,
// deduplication and persistence now live in `flashcard.service.js`.
//
// The ownership check stayed here on purpose: it decides whether any of that
// runs, and moving it into the service would put an authorization decision
// underneath the logic it guards.
//
// There is no `flashcard.validator.js`. The only input is a route parameter that
// is used to look up a record whose absence is already answered with a 404, so a
// schema would add a second failure mode for the same condition. BE-1 deleted the
// empty file rather than inventing content for it.

export const generateFlashcards = catchAsync(async (req, res, next) => {
    const { lectureId } = req.params;

    // Fetched before the cache read: a cached deck was once returned to anyone
    // who knew the lecture id, without the lecture — the only record carrying an
    // owner — ever being loaded.
    const lecture = await Lecture.findById(lectureId);
    if (!lecture) {
        return next(new AppError('Lecture not found', 404));
    }

    if (!isOwnedBy(lecture.uploadedBy, req.user._id)) {
        return next(new AppError('Not authorized to access this lecture', 403));
    }

    // Checked after ownership so a non-owner cannot learn whether a lecture
    // exists but is still processing.
    if (!lecture.structuredSummary) {
        return next(new AppError('Structured summary not generated yet for this lecture.', 404));
    }

    const existingDeck = await flashcardService.findDeckForLecture(lectureId);
    if (existingDeck) {
        if (existingDeck.metadata?.model === 'deterministic-only') {
            // BE-6: Regenerate the deck if it was previously saved in a degraded state
            const enriched = await flashcardService.enrichWithAi(
                lecture.structuredSummary,
                existingDeck.cards
            );
            
            if (!enriched.aiFailed) {
                existingDeck.cards = flashcardService.dedupeCards(enriched);
                existingDeck.metadata.model = 'qwen2.5:3b + deterministic';
                await existingDeck.save();
            }
        }

        return res.status(200).json({
            success: true,
            data: flashcardService.toDeckResponse(existingDeck)
        });
    }

    const deck = await flashcardService.createDeckForLecture(lectureId, lecture.structuredSummary);

    return res.status(200).json({
        success: true,
        data: flashcardService.toDeckResponse(deck)
    });
});
