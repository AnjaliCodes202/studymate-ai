/**
 * Verification suite for the module convention (technical debt BE-1).
 *
 * WHAT IT VALIDATES
 *   That the business logic of quiz, flashcard and assignment lives in their
 *   services and can be exercised **without constructing a request** — which is
 *   the impact BE-1 recorded — and that moving it changed no observable API
 *   behaviour.
 *
 *   Before BE-1 those three services were 0-byte files while every line of
 *   generation, scoring, deduplication, storage and queueing sat in the
 *   controllers. Testing any of it meant building a `req`/`res` pair. Most of
 *   this suite is the proof that is no longer true: it calls the real functions
 *   with plain arguments.
 *
 * WHAT THE REGISTER GOT WRONG, VERIFIED AGAINST THE CODE
 *   The entry named four controller-heavy modules — quiz, flashcard, assignment
 *   and **video**. Video was already conformant: `video.service.js` is 4 KB with
 *   five exported functions and its own validator. The entry also listed
 *   semester and subject as empty stubs; `API-6` and `API-1` implemented both.
 *   Those claims are asserted here so the correction cannot silently rot.
 *
 * WHERE AUTHORIZATION LIVES, AND WHY IT DID NOT MOVE
 *   In the controllers. An ownership check decides whether the work below it may
 *   happen; moving it into the service would place it underneath the logic it
 *   guards. `test_ownership_enforcement.js` asserts the ordering across the
 *   boundary; this suite asserts the services contain no authorization at all,
 *   so the decision cannot quietly become duplicated.
 *
 * WHAT IT DELIBERATELY DOES NOT COVER
 *   The response envelope (`API-2`) and the shared error/logging mechanisms
 *   (`BE-3`), both of which have their own suites.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   modules/quiz/quiz.service.js      -> stripAnswers, scoreSubmission, generateQuizForLecture
 *   modules/flashcard/flashcard.service.js -> buildDeterministicCards, dedupeCards, enrichWithAi
 *   modules/assignment/assignment.service.js -> storeAssignmentFile, createAssignmentRecord
 *
 * WHEN TO RUN IT
 *   After changing any of those services or the controllers that call them.
 *
 *   Run from the backend directory:  node test_module_services.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import AppError from './src/utils/AppError.js';
import * as quizService from './src/modules/quiz/quiz.service.js';
import * as flashcardService from './src/modules/flashcard/flashcard.service.js';
import * as assignmentService from './src/modules/assignment/assignment.service.js';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

// Comments are stripped before any source is scanned. Both services carry a
// comment explaining why they use the module logger rather than `req.log`, and
// an unstripped scan for `req.` would find that explanation and conclude the
// service reads the request. The TEST-5 lesson, hit again.
const withoutComments = (source) => source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const read = (relativePath) =>
    withoutComments(fs.readFileSync(path.join(projectRoot, relativePath), 'utf8'));
const sizeOf = (relativePath) => {
    const full = path.join(projectRoot, relativePath);
    return fs.existsSync(full) ? fs.statSync(full).size : -1;
};

const main = async () => {
    console.log('\nBE-1 - business logic lives in the services\n');

    // -----------------------------------------------------------------------
    console.log('1. Quiz logic runs without a request');

    const quiz = {
        _id: 'quiz-1',
        metadata: { sourceType: 'lecture' },
        questions: [
            { _id: 'q1', question: 'What is entropy?', options: ['a', 'b'], correctOptionIndex: 1, explanation: 'because', difficulty: 'easy' },
            { _id: 'q2', question: 'What is a gradient?', options: ['c', 'd'], correctOptionIndex: 0, explanation: 'slope', difficulty: 'hard' }
        ]
    };

    const stripped = quizService.stripAnswers(quiz);
    check('stripAnswers reports the question count', stripped.questionCount === 2);
    check('it keeps the question and options', stripped.questions[0].question === 'What is entropy?'
        && stripped.questions[0].options.length === 2);
    check('it withholds the correct answer',
        stripped.questions.every((q) => q.correctOptionIndex === undefined),
        JSON.stringify(stripped.questions[0]));
    check('it withholds the explanation',
        stripped.questions.every((q) => q.explanation === undefined));

    const perfect = quizService.scoreSubmission(quiz, [1, 0]);
    check('a fully correct submission scores every question', perfect.score === 2 && perfect.total === 2);
    check('each result reports the correct answer', perfect.results[0].correctAnswer === 1);
    check('each result carries its explanation', perfect.results[0].explanation === 'because');

    const partial = quizService.scoreSubmission(quiz, [1]);
    check('an unanswered question scores as incorrect', partial.score === 1 && partial.total === 2,
        JSON.stringify(partial.score));
    check('the unanswered result records no user answer',
        partial.results[1].userAnswer === undefined && partial.results[1].isCorrect === false);

    const wrong = quizService.scoreSubmission(quiz, [0, 1]);
    check('a fully wrong submission scores zero', wrong.score === 0);

    // -----------------------------------------------------------------------
    console.log('\n2. Flashcard logic runs without a request');

    const summary = {
        terminologies: [
            { term: 'Entropy', definition: 'Disorder' },
            { term: 'Missing definition' }
        ],
        keyConcepts: [{ title: 'Backprop', description: 'Chain rule', category: 'Maths' }],
        examTopics: [{ topic: 'Gradients', importance: 'High' }]
    };

    const built = flashcardService.buildDeterministicCards(summary);
    check('a card is built per complete source entry', built.length === 3, String(built.length));
    check('an incomplete terminology is skipped',
        !built.some((c) => c.front === 'Missing definition'));
    check('the concept category is preserved',
        built.find((c) => c.front === 'Backprop')?.category === 'Maths');
    check('an exam topic without history says so',
        /History: Unknown/.test(built.find((c) => c.front === 'Gradients')?.back || ''));
    check('an empty summary yields no cards', flashcardService.buildDeterministicCards({}).length === 0);
    check('a missing summary does not throw', flashcardService.buildDeterministicCards().length === 0);

    const deduped = flashcardService.dedupeCards([
        { front: 'Entropy', back: 'first' },
        { front: '  entropy  ', back: 'second' },
        { front: 'Gradient', back: 'third' }
    ]);
    check('duplicate faces are dropped case- and space-insensitively', deduped.length === 2);
    check('the first occurrence wins', deduped[0].back === 'first');

    // The AI service is not running here, so this exercises the failure path.
    // Core Principle 4: a failure there costs quality, not availability, so it
    // must return rather than throw. Caught explicitly so that a regression is
    // reported as a failed assertion instead of crashing the suite.
    const seed = [{ front: 'Entropy', back: 'Disorder' }];
    let enriched = null;
    let enrichThrew = null;
    try {
        enriched = await flashcardService.enrichWithAi(summary, seed);
    } catch (error) {
        enrichThrew = error;
    }
    check('a failed enrichment does not throw', enrichThrew === null,
        enrichThrew ? String(enrichThrew.message) : '');
    check('a failed enrichment returns the cards it was given',
        Array.isArray(enriched) && enriched.length === 1 && enriched[0].front === 'Entropy',
        JSON.stringify(enriched));

    const deck = { _id: 'deck-1', generatedAt: 'now', cards: [1, 2, 3], metadata: { sourceType: 'lecture' } };
    const response = flashcardService.toDeckResponse(deck);
    check('the deck projection reports its card count', response.cardCount === 3);
    check('it defaults the source type when metadata is absent',
        flashcardService.toDeckResponse({ ...deck, metadata: undefined }).sourceType === 'lecture');

    // -----------------------------------------------------------------------
    console.log('\n3. Assignment storage rejects what it should, without a request');

    let rejected = null;
    try {
        await assignmentService.storeAssignmentFile({ mimetype: 'image/png', buffer: Buffer.from('x') });
    } catch (error) {
        rejected = error;
    }
    check('an unsupported type is refused', rejected instanceof AppError);
    check('it is a 400', rejected?.statusCode === 400, String(rejected?.statusCode));
    check('the message is the one the API returned before',
        rejected?.message === 'Invalid file type. Only PDF, DOCX, and PPTX are supported.',
        rejected?.message);
    check('it is marked operational', rejected?.isOperational === true);

    // -----------------------------------------------------------------------
    console.log('\n4. The services hold no authorization decisions');

    check('the comment stripper works, so the scans below mean something',
        !withoutComments('// this mentions req.log and isOwnedBy').includes('isOwnedBy'));

    const services = {
        quiz: read('src/modules/quiz/quiz.service.js'),
        flashcard: read('src/modules/flashcard/flashcard.service.js'),
        assignment: read('src/modules/assignment/assignment.service.js')
    };
    for (const [name, source] of Object.entries(services)) {
        check(`the ${name} service does not resolve or compare an owner`,
            !/isOwnedBy|resolveMaterialOwner|resolveSubjectOwner/.test(source));
        check(`the ${name} service does not read req`, !/\breq\./.test(source));
    }

    // -----------------------------------------------------------------------
    console.log('\n5. The controllers kept only request concerns');

    const controllers = {
        quiz: read('src/modules/quiz/quiz.controller.js'),
        flashcard: read('src/modules/flashcard/flashcard.controller.js'),
        assignment: read('src/modules/assignment/assignment.controller.js')
    };
    for (const [name, source] of Object.entries(controllers)) {
        check(`the ${name} controller delegates to its service`,
            new RegExp(`${name}Service\\.`).test(source));
        check(`the ${name} controller still decides authorization`,
            /isOwnedBy/.test(source));
    }
    check('quiz no longer builds its own model documents', !/new Quiz\(/.test(controllers.quiz));
    check('flashcard no longer builds its own model documents',
        !/new FlashcardDeck\(/.test(controllers.flashcard));
    check('assignment no longer builds its own model documents',
        !/new Assignment\(/.test(controllers.assignment));
    check('no controller calls the AI service directly',
        !Object.values(controllers).some((s) => /axios/.test(s)));
    check('no controller enqueues work directly',
        !Object.values(controllers).some((s) => /assignmentQueue/.test(s)));

    // -----------------------------------------------------------------------
    console.log('\n6. The register\'s claims, corrected against the code');

    // "Four have empty service and validator files: quiz, flashcard, assignment,
    // video." Video was already done before BE-1 was taken.
    check('video already had a real service', sizeOf('src/modules/video/video.service.js') > 1000,
        String(sizeOf('src/modules/video/video.service.js')));
    check('video already had a real validator', sizeOf('src/modules/video/video.validator.js') > 500);

    // "Three are empty stubs behind live routes: semester, subject, notification."
    check('semester was implemented by API-6 and API-1',
        sizeOf('src/modules/semester/semester.service.js') > 500);
    check('subject was implemented by API-6 and API-1',
        sizeOf('src/modules/subject/subject.service.js') > 500);
    check('notification is no longer behind a live route',
        sizeOf('src/modules/notification/notification.routes.js') === -1);

    // "Delete the empty files rather than leaving them as false signposts."
    for (const dead of [
        'src/modules/assignment/assignment.validator.js',
        'src/modules/flashcard/flashcard.validator.js',
        'src/modules/notification/notification.controller.js',
        'src/modules/notification/notification.service.js',
        'src/modules/notification/notification.validator.js',
        'src/modules/user/user.controller.js',
        'src/modules/user/user.service.js',
        'src/modules/user/user.validator.js'
    ]) {
        check(`${dead.split('/').pop()} is gone`, sizeOf(dead) === -1, String(sizeOf(dead)));
    }

    // The model that the user module exists for is deliberately kept.
    check('the User model is kept', sizeOf('src/modules/user/user.model.js') > 0);

    // No module under src/modules/ should carry a 0-byte file any more.
    const emptyModuleFiles = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir)) {
            const full = path.join(dir, entry);
            if (fs.statSync(full).isDirectory()) walk(full);
            else if (entry.endsWith('.js') && fs.statSync(full).size === 0) emptyModuleFiles.push(entry);
        }
    };
    walk(path.join(projectRoot, 'src/modules'));
    check('no module file is empty', emptyModuleFiles.length === 0, emptyModuleFiles.join(', '));

    // -----------------------------------------------------------------------
    console.log('\n7. Anti-vacuity');

    check('the services are real files, not stubs',
        Object.values(services).every((s) => s.length > 800),
        Object.entries(services).map(([k, v]) => `${k}:${v.length}`).join(' '));
    check('every asserted quiz function exists',
        ['stripAnswers', 'scoreSubmission', 'generateQuizForLecture', 'findQuizById',
            'findQuizForLecture'].every((f) => typeof quizService[f] === 'function'));
    check('every asserted flashcard function exists',
        ['buildDeterministicCards', 'dedupeCards', 'enrichWithAi', 'createDeckForLecture',
            'toDeckResponse', 'findDeckForLecture'].every((f) => typeof flashcardService[f] === 'function'));
    check('every asserted assignment function exists',
        ['storeAssignmentFile', 'createAssignmentRecord', 'findAssignmentById',
            'findAssignmentStatusById'].every((f) => typeof assignmentService[f] === 'function'));
    // If scoring were a no-op every score assertion above would still read 0.
    check('the scorer distinguishes right from wrong', perfect.score !== wrong.score);

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
