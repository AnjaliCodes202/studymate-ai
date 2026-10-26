/**
 * Verification suite for lecture ownership null-safety (BE-10).
 *
 * WHAT IT VALIDATES
 *   That legacy lecture records without an `uploadedBy` field are treated as
 *   unowned and safely refused with a 403 Forbidden, rather than throwing a
 *   TypeError (500) during the ownership comparison.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   modules/lecture/lecture.service.js -> getLectureById, deleteLecture, getLectureStatus
 */

import { Lecture } from './src/modules/lecture/lecture.model.js';
import * as lectureService from './src/modules/lecture/lecture.service.js';

const FAILS = [];
const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const USER_A = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const USER_B = 'bbbbbbbbbbbbbbbbbbbbbbbb';

const query = (doc) => ({
    select: () => Promise.resolve(doc),
    then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject)
});

// Mock aiClient, Quiz, FlashcardDeck, Conversation to prevent actual side effects in deleteLecture
import aiClient from './src/services/ai/ai.client.js';
import { Quiz } from './src/modules/quiz/quiz.model.js';
import { FlashcardDeck } from './src/modules/flashcard/flashcard.model.js';
import Conversation from './src/modules/chat/chat.model.js';

aiClient.delete = async () => {};
Quiz.deleteMany = async () => {};
FlashcardDeck.deleteMany = async () => {};
Conversation.deleteMany = async () => {};
Lecture.findByIdAndDelete = async () => {};

const runMethod = async (method, id, userId) => {
    try {
        await method(id, userId);
        return { statusCode: 200, error: null };
    } catch (error) {
        return { statusCode: error.statusCode || 500, error };
    }
};

const main = async () => {
    console.log('\n== BE-10: Ownership Null-Safety (lecture.service.js) ==\n');

    // Mocks for legacy (missing uploadedBy), owner (USER_A), and non-owner (USER_B) cases.
    const LECTURE_LEGACY = 'lec-legacy';
    const LECTURE_NORMAL = 'lec-normal';

    Lecture.findById = (id) => {
        if (id === LECTURE_LEGACY) return query({ _id: id }); // No uploadedBy
        if (id === LECTURE_NORMAL) return query({ _id: id, uploadedBy: USER_A, cloudinaryPublicId: 'dummy.pdf' });
        return query(null);
    };

    const operations = [
        { name: 'getLectureById', method: lectureService.getLectureById },
        { name: 'deleteLecture', method: lectureService.deleteLecture },
        { name: 'getLectureStatus', method: lectureService.getLectureStatus }
    ];

    for (const op of operations) {
        console.log(`\nTesting ${op.name}...`);

        // A. Existing owner succeeds.
        const resOwner = await runMethod(op.method, LECTURE_NORMAL, USER_A);
        check(`${op.name}: existing owner succeeds`, resOwner.statusCode === 200, `status ${resOwner.statusCode}`);

        // B. Non-owner receives 403.
        const resNonOwner = await runMethod(op.method, LECTURE_NORMAL, USER_B);
        check(`${op.name}: non-owner receives 403`, resNonOwner.statusCode === 403, `status ${resNonOwner.statusCode}`);

        // C. Missing uploadedBy receives 403 rather than 500.
        const resLegacy = await runMethod(op.method, LECTURE_LEGACY, USER_A);
        check(`${op.name}: missing uploadedBy receives 403`, resLegacy.statusCode === 403, `status ${resLegacy.statusCode}`);
        check(`${op.name}: does not throw 500`, resLegacy.statusCode !== 500, `error: ${resLegacy.error?.message}`);
    }

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
