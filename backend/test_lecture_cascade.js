/**
 * Verification suite for lecture deletion cascade (technical debt BE-5).
 *
 * WHAT IT VALIDATES
 *   That deleting a lecture also removes its derived state (quizzes, flashcards,
 *   conversations) and its Qdrant vectors, preventing orphaned data.
 *
 *   Before BE-5, deleting a lecture left all its derived data intact.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   modules/lecture/lecture.controller.js -> deleteLecture
 *   modules/lecture/lecture.service.js    -> deleteLecture (the cascade)
 *
 * WHEN TO RUN IT
 *   After any changes to lecture deletion. Needs no MongoDB, no Redis and no
 *   AI service. It uses an in-memory mock of the collections.
 *
 *   Run from the backend directory: node test_lecture_cascade.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

process.env.AI_SERVICE_TOKEN = 'test-token';

import { Lecture } from './src/modules/lecture/lecture.model.js';
import { Quiz } from './src/modules/quiz/quiz.model.js';
import { FlashcardDeck } from './src/modules/flashcard/flashcard.model.js';
import Conversation from './src/modules/chat/chat.model.js';
import * as lectureService from './src/modules/lecture/lecture.service.js';
import aiClient from './src/services/ai/ai.client.js';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const call = async (fn) => {
    try { return { value: await fn(), error: null }; }
    catch (error) { return { value: null, error }; }
};

const OWNER = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const STRANGER = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const LECTURE_ID = 'cccccccccccccccccccccccc';
const OTHER_LECTURE_ID = 'dddddddddddddddddddddddd';

// In-memory collections
let lectures = [];
let quizzes = [];
let flashcards = [];
let conversations = [];
let vectors = [];
let qdrantDeleteCalls = [];

const restorers = [];
const restoreAll = () => {
    while (restorers.length) {
        try { restorers.pop()(); } catch {}
    }
};

const resetState = () => {
    lectures = [
        { _id: LECTURE_ID, uploadedBy: OWNER, title: 'L1', cloudinaryPublicId: 'f1.pdf' },
        { _id: OTHER_LECTURE_ID, uploadedBy: OWNER, title: 'L2', cloudinaryPublicId: 'f2.pdf' }
    ];
    quizzes = [{ _id: 'q1', lectureId: LECTURE_ID }, { _id: 'q2', lectureId: OTHER_LECTURE_ID }];
    flashcards = [{ _id: 'f1', lectureId: LECTURE_ID }, { _id: 'f2', lectureId: OTHER_LECTURE_ID }];
    conversations = [{ _id: 'c1', lectureId: LECTURE_ID }, { _id: 'c2', lectureId: OTHER_LECTURE_ID }];
    vectors = [{ id: 'v1', lecture_id: LECTURE_ID }, { id: 'v2', lecture_id: OTHER_LECTURE_ID }];
    qdrantDeleteCalls = [];
};

const main = async () => {
    console.log('\nBE-5 - Lecture deletion cascades to derived state and Qdrant\n');

    const realAiClientDelete = aiClient.delete;
    aiClient.delete = async (url) => {
        qdrantDeleteCalls.push(url);
        const match = url.match(/\/api\/v1\/lecture\/(.+)/);
        if (match) {
            const lId = match[1];
            vectors = vectors.filter(v => v.lecture_id !== lId);
        }
    };

    const realFindById = Lecture.findById;
    const realFindByIdAndDelete = Lecture.findByIdAndDelete;
    const realQuizDeleteMany = Quiz.deleteMany;
    const realFlashcardDeleteMany = FlashcardDeck.deleteMany;
    const realConversationDeleteMany = Conversation.deleteMany;

    Lecture.findById = async (id) => lectures.find(l => l._id === id);
    Lecture.findByIdAndDelete = async (id) => {
        lectures = lectures.filter(l => l._id !== id);
    };
    
    Quiz.deleteMany = async (filter) => {
        quizzes = quizzes.filter(q => String(q.lectureId) !== String(filter.lectureId));
    };
    FlashcardDeck.deleteMany = async (filter) => {
        flashcards = flashcards.filter(f => String(f.lectureId) !== String(filter.lectureId));
    };
    Conversation.deleteMany = async (filter) => {
        conversations = conversations.filter(c => String(c.lectureId) !== String(filter.lectureId));
    };

    restorers.push(() => {
        aiClient.delete = realAiClientDelete;
        Lecture.findById = realFindById;
        Lecture.findByIdAndDelete = realFindByIdAndDelete;
        Quiz.deleteMany = realQuizDeleteMany;
        FlashcardDeck.deleteMany = realFlashcardDeleteMany;
        Conversation.deleteMany = realConversationDeleteMany;
    });

    // We also mock the filesystem operations to prevent touching real files
    const fsUnlinkSync = fs.unlinkSync;
    const fsExistsSync = fs.existsSync;
    fs.existsSync = () => true;
    fs.unlinkSync = () => {};
    restorers.push(() => {
        fs.unlinkSync = fsUnlinkSync;
        fs.existsSync = fsExistsSync;
    });

    // 1. Success case
    console.log('1. Deleting a lecture cascades to its derived state and vectors');
    resetState();
    
    let result = await call(() => lectureService.deleteLecture(LECTURE_ID, OWNER));
    check('deletion succeeds', !result.error, result.error?.message);
    
    check('the lecture itself is deleted', lectures.length === 1);
    check('the other lecture remains', lectures[0]._id === OTHER_LECTURE_ID);
    
    check('the derived quiz is deleted', quizzes.length === 1);
    check('the other quiz remains', quizzes[0].lectureId === OTHER_LECTURE_ID);
    
    check('the derived flashcard deck is deleted', flashcards.length === 1);
    check('the other flashcard deck remains', flashcards[0].lectureId === OTHER_LECTURE_ID);
    
    check('the derived conversation is deleted', conversations.length === 1);
    check('the other conversation remains', conversations[0].lectureId === OTHER_LECTURE_ID);

    check('the AI service was called to delete vectors', qdrantDeleteCalls.includes(`/api/v1/lecture/${LECTURE_ID}`));
    check('the vectors are removed', vectors.length === 1);
    check('the other vectors remain', vectors[0].lecture_id === OTHER_LECTURE_ID);

    // 2. Ownership
    console.log('\n2. Ownership is enforced');
    resetState();
    result = await call(() => lectureService.deleteLecture(LECTURE_ID, STRANGER));
    check('a stranger cannot delete the lecture', Boolean(result.error));
    check('the refusal is a 403', result.error?.statusCode === 403);
    check('the lecture was not deleted', lectures.length === 2);
    check('derived records were not deleted', quizzes.length === 2);
    check('vectors were not deleted', vectors.length === 2);

    // 3. Failure semantics: Qdrant fails
    console.log('\n3. If Qdrant deletion fails, the lecture and derived state remain');
    resetState();
    aiClient.delete = async () => { throw new Error('AI Service Down'); };
    result = await call(() => lectureService.deleteLecture(LECTURE_ID, OWNER));
    check('deletion fails with 500', result.error?.statusCode === 500);
    check('the lecture was NOT deleted', lectures.length === 2);
    check('derived records were NOT deleted', quizzes.length === 2);

    // 4. Failure semantics: Mongo fails
    console.log('\n4. If Mongo derived records deletion fails, the lecture remains');
    resetState();
    aiClient.delete = async () => {}; // Succeeds
    Quiz.deleteMany = async () => { throw new Error('Mongo Error'); };
    result = await call(() => lectureService.deleteLecture(LECTURE_ID, OWNER));
    check('deletion fails with 500', result.error?.statusCode === 500);
    check('the lecture was NOT deleted', lectures.length === 2);
    // (Vectors would be gone here, but we are asserting the Lecture isn't lost).

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length ? FAILS.length + ' FAILED: ' + FAILS.join(', ') : 'ALL PASSED'}`);
    return FAILS.length ? 1 : 0;
};

let exitCode = 1;
try {
    exitCode = await main();
} catch (error) {
    console.log(`  FAIL  the suite ran to completion  [${error.message}]`);
    console.error(error);
} finally {
    restoreAll();
}
process.exit(exitCode);
