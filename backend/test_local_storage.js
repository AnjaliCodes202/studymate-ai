/**
 * Verification suite for local file storage and its deletion (technical debt
 * ARCH-2, BE-7).
 *
 * WHAT IT VALIDATES
 *   That uploaded documents are stored on the gateway's own disk under a name
 *   the authenticated `/uploads` route can serve, that the URL written onto a
 *   record is built from configuration rather than a hardcoded origin, and that
 *   deleting a lecture removes the bytes it actually created.
 *
 *   Before ARCH-2 the storage helper was called `uploadToCloudinary` and
 *   returned Cloudinary's response shape — `public_id`, `secure_url` — while
 *   writing to `backend/uploads/` with `fs.writeFileSync` and returning the
 *   literal `http://localhost:5000`. Nothing about the name or the shape was
 *   true, so the code read as though object storage were solved. All three
 *   upload paths used it.
 *
 *   Before BE-7 `deleteLecture` called `cloudinary.uploader.destroy` on an
 *   object that had never been created. That call could not succeed — the
 *   credentials are the template's placeholders — so every deletion failed into
 *   a swallowed `console.error` and left the real file on disk forever.
 *
 * HOW IT IS ASSERTED
 *   By storing real bytes and reading the filesystem back. Nothing here trusts
 *   a return value on its own: a filename is only accepted once the file is
 *   found on disk, and a deletion only once the file is gone.
 *
 *   Section 5 is the one that would catch a return to a storage provider. It
 *   replaces `cloudinary.uploader`'s methods with recorders and drives a full
 *   store-and-delete cycle through the real functions, so a provider call is
 *   caught by having happened rather than by appearing in the source.
 *
 *   Section 4 drives the real `uploads` middlewares, so "servable" means the
 *   route resolved the owner and sent that exact path — not that the name looks
 *   plausible.
 *
 * WHAT IT DELIBERATELY DOES NOT COVER
 *   Who may read a stored file. That is `SEC-2` and `test_upload_access.js`
 *   owns it; this suite only proves a freshly stored file is reachable through
 *   the same route at all.
 *
 *   Video storage, which writes to the same directory through its own multer
 *   disk storage and is untouched by ARCH-2. The cross-service filesystem
 *   coupling behind it is `ARCH-3`.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   modules/lecture/lecture.service.js -> storeUploadedFile, deleteStoredFile,
 *                                         deleteLecture
 *   routes/uploads.routes.js           -> that a stored name is servable
 *
 * WHEN TO RUN IT
 *   After changing where uploads are written, how their URL is built, or what
 *   lecture deletion removes.
 *
 *   Run from the backend directory:  node test_local_storage.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import { fileURLToPath } from 'url';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-local-storage';
process.env.AI_SERVICE_TOKEN = 'test-service-token-' + Math.random().toString(16).slice(2);

import cloudinary from './src/config/cloudinary.js';
import { Lecture } from './src/modules/lecture/lecture.model.js';
import { Video } from './src/modules/video/video.model.js';
import { Assignment } from './src/modules/assignment/assignment.model.js';
import { Quiz } from './src/modules/quiz/quiz.model.js';
import { FlashcardDeck } from './src/modules/flashcard/flashcard.model.js';
import Conversation from './src/modules/chat/chat.model.js';
import { authenticateUploadRequest, serveUpload } from './src/routes/uploads.routes.js';
import * as lectureService from './src/modules/lecture/lecture.service.js';
import aiClient from './src/services/ai/ai.client.js';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_DIR = path.join(projectRoot, 'uploads');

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

const PDF = Buffer.from('%PDF-1.4 pretend document');
const DOCX = Buffer.from('PK pretend docx');
const PPTX = Buffer.from('PK pretend pptx');

// Every file this suite writes, removed in a `finally` whether or not the
// assertions passed. A suite that stores files must not leave any behind.
const written = new Set();
const store = async (buffer, folder, extension) => {
    const stored = await lectureService.storeUploadedFile(buffer, folder, extension);
    written.add(stored.filename);
    return stored;
};

const restorers = [];
const restoreAll = () => {
    while (restorers.length) {
        const undo = restorers.pop();
        try { undo(); } catch { /* a failed restore must not mask a real failure */ }
    }
};

// What was in the upload directory before this suite ran. Cleanup removes
// anything that is not in it.
//
// Tracking only the names the helper returned was not enough: the file is
// written before the function returns, so a helper that threw in between left a
// file nothing knew about. That is not hypothetical — a mutation run produced
// exactly one such orphan. A snapshot cannot miss it, and cannot touch a file
// that was already there.
const preExisting = new Set(fs.existsSync(UPLOAD_DIR) ? fs.readdirSync(UPLOAD_DIR) : []);

const cleanUp = () => {
    if (!fs.existsSync(UPLOAD_DIR)) return [];
    const strays = fs.readdirSync(UPLOAD_DIR).filter((name) => !preExisting.has(name));
    for (const name of strays) {
        fs.rmSync(path.join(UPLOAD_DIR, name), { force: true });
    }
    return strays;
};

const query = (doc) => ({
    select: () => Promise.resolve(doc),
    then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject)
});

// Every provider call made anywhere in this suite, recorded from before the
// first assertion runs.
//
// This was originally installed at section 5, which meant a provider call added
// to the storage helper itself was made for real during section 1 — the suite
// tried to reach api.cloudinary.com, threw, and reported a DNS error instead of
// naming the defect. Installed here it cannot: nothing in this process can reach
// a provider without being counted, and the suite never touches the network.
const providerCalls = [];
const watchProvider = () => {
    const real = { ...cloudinary.uploader };
    for (const method of ['destroy', 'upload', 'upload_stream', 'upload_large']) {
        cloudinary.uploader[method] = (...args) => {
            providerCalls.push(method);
            return Promise.resolve({ result: 'ok', args });
        };
    }
    return () => { Object.assign(cloudinary.uploader, real); };
};

const main = async () => {
    console.log('\nARCH-2 / BE-7 - uploads are stored locally, and deletion removes them\n');

    const realAiDelete = aiClient.delete;
    aiClient.delete = async () => {};
    restorers.push(() => { aiClient.delete = realAiDelete; });

    const realQuizDeleteMany = Quiz.deleteMany;
    const realFlashcardDeleteMany = FlashcardDeck.deleteMany;
    const realConversationDeleteMany = Conversation.deleteMany;
    Quiz.deleteMany = async () => ({ deletedCount: 1 });
    FlashcardDeck.deleteMany = async () => ({ deletedCount: 1 });
    Conversation.deleteMany = async () => ({ deletedCount: 1 });
    restorers.push(() => {
        Quiz.deleteMany = realQuizDeleteMany;
        FlashcardDeck.deleteMany = realFlashcardDeleteMany;
        Conversation.deleteMany = realConversationDeleteMany;
    });

    restorers.push(watchProvider());

    // -----------------------------------------------------------------------
    console.log('1. Bytes land on this machine\'s disk, under the returned name');

    const stored = await store(PDF, 'lectures', '.pdf');
    check('the helper returns a filename', typeof stored.filename === 'string' && stored.filename.length > 0,
        String(stored.filename));
    check('the returned name has no directory component',
        path.basename(stored.filename) === stored.filename, stored.filename);
    check('a file exists at backend/uploads/<filename>',
        fs.existsSync(path.join(UPLOAD_DIR, stored.filename)), stored.filename);
    check('the stored bytes are the bytes handed in',
        Buffer.compare(fs.readFileSync(path.join(UPLOAD_DIR, stored.filename)), PDF) === 0);
    check('the return shape no longer imitates a storage provider',
        !('public_id' in stored) && !('secure_url' in stored), Object.keys(stored).join(', '));
    check('it returns exactly filename and url',
        Object.keys(stored).sort().join(',') === 'filename,url', Object.keys(stored).join(', '));

    // -----------------------------------------------------------------------
    console.log('\n2. The URL is built from configuration, not hardcoded');

    const configured = process.env.GATEWAY_PUBLIC_URL;
    restorers.push(() => {
        if (configured === undefined) delete process.env.GATEWAY_PUBLIC_URL;
        else process.env.GATEWAY_PUBLIC_URL = configured;
    });

    delete process.env.GATEWAY_PUBLIC_URL;
    const defaulted = await store(PDF, 'lectures', '.pdf');
    check('unset, the URL keeps the pre-ARCH-2 origin so old records still resolve',
        defaulted.url === `http://localhost:5000/uploads/${defaulted.filename}`, defaulted.url);

    process.env.GATEWAY_PUBLIC_URL = 'https://gateway.example.edu';
    const remote = await store(PDF, 'lectures', '.pdf');
    check('set, the URL uses the configured origin',
        remote.url === `https://gateway.example.edu/uploads/${remote.filename}`, remote.url);
    check('changing the configuration changes the URL',
        remote.url.startsWith('https://gateway.example.edu/')
        && !remote.url.includes('localhost'), remote.url);

    process.env.GATEWAY_PUBLIC_URL = 'http://other.host:9090';
    const rotated = await store(PDF, 'lectures', '.pdf');
    check('it is read per call, not captured when the module loaded',
        rotated.url === `http://other.host:9090/uploads/${rotated.filename}`, rotated.url);

    process.env.GATEWAY_PUBLIC_URL = 'http://trailing.example/';
    const trailing = await store(PDF, 'lectures', '.pdf');
    check('a trailing slash does not produce a doubled path',
        trailing.url === `http://trailing.example/uploads/${trailing.filename}`, trailing.url);

    // The URL has to be absolute: the AI service fetches it from another
    // process, where a relative path resolves to nothing.
    check('the URL is absolute', /^https?:\/\//.test(trailing.url), trailing.url);
    check('the last path segment is the name on disk',
        trailing.url.endsWith(`/uploads/${trailing.filename}`), trailing.url);

    process.env.GATEWAY_PUBLIC_URL = 'http://localhost:5000';

    // -----------------------------------------------------------------------
    console.log('\n3. Every accepted format keeps its real extension');

    for (const [label, buffer, extension] of [
        ['PDF', PDF, '.pdf'], ['DOCX', DOCX, '.docx'], ['PPTX', PPTX, '.pptx']
    ]) {
        const result = await store(buffer, 'lectures', extension);
        check(`a ${label} is stored under ${extension}`,
            result.filename.endsWith(extension), result.filename);
        check(`the ${label} is on disk with its bytes intact`,
            fs.existsSync(path.join(UPLOAD_DIR, result.filename))
            && Buffer.compare(fs.readFileSync(path.join(UPLOAD_DIR, result.filename)), buffer) === 0);
        check(`the ${label} URL carries the same extension`,
            result.url.endsWith(extension), result.url);
    }

    const assignment = await store(PDF, 'assignments', '.pdf');
    check('an assignment PDF stores the same way', assignment.filename.endsWith('.pdf')
        && fs.existsSync(path.join(UPLOAD_DIR, assignment.filename)), assignment.filename);

    const omitted = await store(PDF, 'lectures');
    check('omitting the extension still defaults to .pdf, which is why callers pass it',
        omitted.filename.endsWith('.pdf'), omitted.filename);

    // The contract the callers rely on: a name predictable enough to persist and
    // resolve, and random enough that a sync loop storing two files in the same
    // millisecond cannot overwrite one with the other.
    const burst = await Promise.all([
        store(PDF, 'lectures', '.pdf'), store(PDF, 'lectures', '.pdf'),
        store(PDF, 'lectures', '.pdf'), store(PDF, 'lectures', '.pdf')
    ]);
    const names = burst.map((entry) => entry.filename);
    check('names stored in the same instant are distinct', new Set(names).size === names.length,
        names.join(', '));
    check('every name still follows the documented shape',
        names.every((name) => /^lecture_\d+_\d+\.pdf$/.test(name)), names[0]);
    check('every file in the burst exists separately',
        names.every((name) => fs.existsSync(path.join(UPLOAD_DIR, name))));

    // -----------------------------------------------------------------------
    console.log('\n4. A freshly stored file is servable through the real route');

    const servable = await store(PDF, 'lectures', '.pdf');

    Lecture.findOne = ({ cloudinaryPublicId }) =>
        query(cloudinaryPublicId === servable.filename
            ? { _id: 'lecture-servable', uploadedBy: OWNER } : null);
    Video.findOne = () => query(null);
    Assignment.findOne = () => query(null);
    restorers.push(() => { delete Lecture.findOne; delete Video.findOne; delete Assignment.findOne; });

    const served = await new Promise((resolve) => {
        const req = {
            params: { filename: servable.filename },
            cookies: { accessToken: jwt.sign({ id: OWNER }, process.env.JWT_SECRET) },
            headers: {},
            get() { return undefined; },
            user: { _id: OWNER }
        };
        const res = {
            statusCode: null,
            headersSent: false,
            status(code) { this.statusCode = code; return this; },
            json(payload) { resolve({ status: this.statusCode, sentFile: null, body: payload }); return this; },
            sendFile(filePath) { this.headersSent = true; resolve({ status: 200, sentFile: filePath }); }
        };
        // `protect` needs a real user lookup; the owner is already on req.
        serveUpload(req, res, (error) => resolve({ status: error?.statusCode, error }));
    });

    check('the uploads route serves the file that was just stored',
        served.sentFile !== null && served.sentFile !== undefined,
        String(served.error?.message || served.status));
    check('it serves the exact path the helper wrote to',
        served.sentFile === path.join(UPLOAD_DIR, servable.filename), String(served.sentFile));
    check('the served path really exists', fs.existsSync(String(served.sentFile)));
    check('the middleware pair is still exported for SEC-2',
        typeof authenticateUploadRequest === 'function' && typeof serveUpload === 'function');

    // -----------------------------------------------------------------------
    console.log('\n5. No storage provider is contacted, storing or deleting');

    const watched = await store(PDF, 'lectures', '.pdf');

    // Covers every file stored so far, not just this one — the recorder has been
    // in place since before section 1.
    check('storing a file contacts no provider', providerCalls.length === 0, providerCalls.join(', '));
    check('nothing earlier in this suite contacted one either',
        providerCalls.length === 0, providerCalls.join(', '));

    // -----------------------------------------------------------------------
    console.log('\n6. Deleting a lecture removes the file it actually created');

    const deletions = [];
    Lecture.findById = async (id) => (id === 'lecture-delete'
        ? { _id: 'lecture-delete', uploadedBy: OWNER, cloudinaryPublicId: watched.filename }
        : null);
    Lecture.findByIdAndDelete = async (id) => { deletions.push(id); return { _id: id }; };
    restorers.push(() => { delete Lecture.findById; delete Lecture.findByIdAndDelete; });

    const filePath = path.join(UPLOAD_DIR, watched.filename);
    check('the file is on disk before the delete', fs.existsSync(filePath));

    const deleted = await call(() => lectureService.deleteLecture('lecture-delete', OWNER));
    check('the delete succeeds', !deleted.error, String(deleted.error?.message));
    check('the local file is gone', !fs.existsSync(filePath), filePath);
    check('the lecture record was deleted', deletions.includes('lecture-delete'), deletions.join(', '));
    check('deleting contacts no provider', providerCalls.length === 0, providerCalls.join(', '));

    // The bytes are gone, so nothing is left for the delete to remove twice. An
    // already-absent file is not a failure: the postcondition holds, and
    // refusing here would make a lecture whose file went missing out of band
    // permanently undeletable.
    deletions.length = 0;
    const again = await call(() => lectureService.deleteLecture('lecture-delete', OWNER));
    check('an already-absent file is not treated as a failure', !again.error,
        String(again.error?.message));
    check('and the record is still deleted', deletions.includes('lecture-delete'),
        deletions.join(', '));

    // -----------------------------------------------------------------------
    console.log('\n6b. A file that cannot be deleted keeps its record, and reports failure');

    // A directory named like a stored file: `existsSync` is true and `unlinkSync`
    // raises, deterministically and on every platform. That is the shape of a
    // real unlink failure — a permission problem, or a file another process
    // holds open — without depending on one occurring.
    const stuckName = `lecture_${Date.now()}_stuck.pdf`;
    const stuckPath = path.join(UPLOAD_DIR, stuckName);
    fs.mkdirSync(stuckPath);
    written.add(stuckName);

    deletions.length = 0;
    Lecture.findById = async (id) => (id === 'lecture-stuck'
        ? { _id: 'lecture-stuck', uploadedBy: OWNER, cloudinaryPublicId: stuckName }
        : null);

    const stuck = await call(() => lectureService.deleteLecture('lecture-stuck', OWNER));
    check('the delete fails rather than reporting success', Boolean(stuck.error), 'it succeeded');
    check('it fails with a 500', stuck.error?.statusCode === 500, String(stuck.error?.statusCode));
    check('the message says the lecture was not deleted',
        /was not deleted/i.test(String(stuck.error?.message)), String(stuck.error?.message));
    // The assertion the whole change exists for. Deleting the record here would
    // strand the bytes: nothing would resolve their owner, so they would be
    // unreachable through the uploads route and invisible to every listing.
    check('the lecture record is KEPT, so the file is not orphaned',
        !deletions.includes('lecture-stuck'), deletions.join(', '));
    check('nothing was deleted at all', deletions.length === 0, deletions.join(', '));
    check('the file is still on disk to be retried', fs.existsSync(stuckPath));
    check('the failure names no filesystem path',
        !String(stuck.error?.message).includes(UPLOAD_DIR)
        && !String(stuck.error?.message).includes(stuckName), String(stuck.error?.message));

    // Once the obstruction is gone the same delete succeeds, which is what makes
    // keeping the record the retryable outcome rather than a dead end.
    fs.rmdirSync(stuckPath);
    const retried = await call(() => lectureService.deleteLecture('lecture-stuck', OWNER));
    check('with the obstruction gone the retry succeeds', !retried.error,
        String(retried.error?.message));
    check('and the retry deletes the record', deletions.includes('lecture-stuck'),
        deletions.join(', '));

    // -----------------------------------------------------------------------
    console.log('\n7. Deletion still respects ownership, and refuses before touching disk');

    const guarded = await store(PDF, 'lectures', '.pdf');
    const guardedPath = path.join(UPLOAD_DIR, guarded.filename);
    Lecture.findById = async (id) => (id === 'lecture-guarded'
        ? { _id: 'lecture-guarded', uploadedBy: OWNER, cloudinaryPublicId: guarded.filename }
        : null);

    const refused = await call(() => lectureService.deleteLecture('lecture-guarded', STRANGER));
    check('a stranger is refused', Boolean(refused.error), 'the delete succeeded');
    check('the refusal is a 403', refused.error?.statusCode === 403, String(refused.error?.statusCode));
    // The check that matters: an unauthorized call must not destroy the file on
    // its way to refusing.
    check('the stranger did not delete the file', fs.existsSync(guardedPath), guardedPath);
    check('the stranger did not delete the record',
        !deletions.includes('lecture-guarded'), deletions.join(', '));

    const missing = await call(() => lectureService.deleteLecture('no-such-lecture', OWNER));
    check('an unknown lecture is a 404', missing.error?.statusCode === 404,
        String(missing.error?.statusCode));

    const ownerDelete = await call(() => lectureService.deleteLecture('lecture-guarded', OWNER));
    check('the owner can still delete it', !ownerDelete.error, String(ownerDelete.error?.message));
    check('and that removes the file', !fs.existsSync(guardedPath));

    // -----------------------------------------------------------------------
    console.log('\n8. deleteStoredFile refuses to leave the upload directory');

    const escape = await store(PDF, 'lectures', '.pdf');
    check('a traversal attempt is refused',
        lectureService.deleteStoredFile(`../uploads/${escape.filename}`) === false);
    check('and the file it named is untouched',
        fs.existsSync(path.join(UPLOAD_DIR, escape.filename)));
    check('an absent name reports false', lectureService.deleteStoredFile('not_a_real_file.pdf') === false);
    check('an empty name reports false', lectureService.deleteStoredFile('') === false);
    check('a real name reports true', lectureService.deleteStoredFile(escape.filename) === true);
    check('and it is gone', !fs.existsSync(path.join(UPLOAD_DIR, escape.filename)));

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length ? FAILS.length + ' FAILED: ' + FAILS.join(', ') : 'ALL PASSED'}`);
    return FAILS.length ? 1 : 0;
};

let exitCode = 1;
try {
    exitCode = await main();
} catch (error) {
    console.error('\nSuite threw:', error);
} finally {
    restoreAll();
    cleanUp();
}

// Proved after the cleanup rather than assumed: a suite that writes into the
// real upload directory has to show the directory is as it found it.
const remaining = fs.existsSync(UPLOAD_DIR) ? fs.readdirSync(UPLOAD_DIR) : [];
const leftovers = remaining.filter((name) => !preExisting.has(name));
const removed = [...preExisting].filter((name) => !remaining.includes(name));

if (leftovers.length) {
    console.log(`  FAIL  the upload directory is as the suite found it  [left: ${leftovers.join(', ')}]`);
    exitCode = 1;
} else if (removed.length) {
    console.log(`  FAIL  the upload directory is as the suite found it  [removed: ${removed.join(', ')}]`);
    exitCode = 1;
} else {
    console.log(`  PASS  the upload directory is as the suite found it (${written.size} files written and removed)`);
}

process.exit(exitCode);
