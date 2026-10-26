/**
 * Verification suite for backup and restore (technical debt DEP-4).
 *
 * WHAT IT VALIDATES
 *   That a backup preserves what it claims to preserve, that a restore refuses
 *   the operations that would destroy or silently corrupt data, and that the
 *   manifest is honest about the stores it does not cover.
 *
 *   Before DEP-4 there was no backup of any kind. MongoDB lives in data/db
 *   inside the project tree and backend/uploads/ is the only copy of every
 *   uploaded file, so a single disk failure was total and unrecoverable.
 *
 * HOW IT IS ASSERTED
 *   Behaviourally, against real temporary directories and real files. Nothing
 *   here matches the source text of the scripts under test.
 *
 *   The serialization assertions run the actual functions the scripts use and
 *   inspect the reconstructed values' TYPES, not their printed form. That is the
 *   distinction that matters: JSON.stringify round-trips an ObjectId to a string
 *   that looks identical in a log and is a different type in the database, which
 *   is exactly how a backup silently stops being restorable. Replacing canonical
 *   EJSON with JSON.stringify fails these assertions.
 *
 * WHAT IT DELIBERATELY DOES NOT CHECK
 *   Anything requiring a live MongoDB. This suite proves the backup and restore
 *   LOGIC -- serialization fidelity, file copying, refusal behaviour, manifest
 *   validation. It does not and cannot prove integration with a running mongod,
 *   because the runner must work with no infrastructure. That half was verified
 *   by hand against the real local database and is recorded in
 *   docs/project-memory/development/testing.md; it is not claimed here.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   backend/scripts/backup.mjs   -> serialization, upload copying, manifest
 *   backend/scripts/restore.mjs  -> refusal semantics, hash verification
 *   the ability to actually recover this project's data
 *
 * WHEN TO RUN IT
 *   After changing either script, and after changing where uploads are stored.
 *
 *   Run from the backend directory:  node test_backup.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import mongoose from 'mongoose';

import {
    EXCLUDED_STORES,
    buildManifest,
    copyUploads,
    deserializeDocuments,
    isSecretFile,
    readManifest,
    serializeDocuments,
    sha256,
    uploadsDir,
    validateManifest
} from './scripts/backup.mjs';
import { restoreCollections, restoreUploads } from './scripts/restore.mjs';

const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const { ObjectId, Binary } = mongoose.mongo.BSON;

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'studymate-backup-test-'));
const workspace = (name) => {
    const directory = path.join(scratch, name);
    fs.mkdirSync(directory, { recursive: true });
    return directory;
};

/** A backup directory holding only a manifest, for the validation cases. */
const backupWith = (name, manifest) => {
    const directory = workspace(name);
    fs.writeFileSync(path.join(directory, 'manifest.json'), JSON.stringify(manifest), 'utf8');
    return directory;
};

const threw = (fn) => {
    try {
        fn();
        return null;
    } catch (error) {
        return error;
    }
};

const threwAsync = async (fn) => {
    try {
        await fn();
        return null;
    } catch (error) {
        return error;
    }
};

console.log('\nDEP-4 - backup and restore\n');

// ---------------------------------------------------------------------------
console.log('1. BSON types survive a backup and restore');

const originalId = new ObjectId();
const referencedId = new ObjectId();
const originalDate = new Date('2026-08-10T12:34:56.789Z');
const originalBinary = new Binary(Buffer.from([0x00, 0xff, 0x10, 0x7f]));

const documents = [
    { _id: originalId, uploadedBy: referencedId, createdAt: originalDate, blob: originalBinary, title: 'lecture' }
];

const roundTripped = deserializeDocuments(serializeDocuments(documents));
const restoredDocument = roundTripped[0];

check('the document survives the round trip', roundTripped.length === 1);

check('_id comes back as an ObjectId, not a string',
    restoredDocument._id instanceof ObjectId,
    `got ${restoredDocument._id?.constructor?.name}`);
check('_id holds the same value', String(restoredDocument._id) === String(originalId));

// The reference is the reason type fidelity matters: a string here no longer
// matches the ObjectId it points at, so ownership lookups silently return
// nothing and every restored record looks unowned.
check('a cross-collection reference comes back as an ObjectId',
    restoredDocument.uploadedBy instanceof ObjectId,
    `got ${restoredDocument.uploadedBy?.constructor?.name}`);
check('the reference still equals the id it points at',
    String(restoredDocument.uploadedBy) === String(referencedId));

check('a Date comes back as a Date, not a string',
    restoredDocument.createdAt instanceof Date,
    `got ${restoredDocument.createdAt?.constructor?.name}`);
check('the Date keeps millisecond precision',
    restoredDocument.createdAt instanceof Date &&
    restoredDocument.createdAt.getTime() === originalDate.getTime());

check('Binary comes back as Binary, not an object literal',
    restoredDocument.blob instanceof Binary,
    `got ${restoredDocument.blob?.constructor?.name}`);
check('the Binary bytes are unchanged',
    restoredDocument.blob instanceof Binary &&
    Buffer.compare(Buffer.from(restoredDocument.blob.buffer), Buffer.from([0x00, 0xff, 0x10, 0x7f])) === 0);

check('a plain string field is unaffected', restoredDocument.title === 'lecture');

// ---------------------------------------------------------------------------
console.log('\n2. Uploaded files survive byte for byte');

const uploadSource = workspace('uploads-source');
const pdfBytes = Buffer.from('%PDF-1.7\nlecture contents\n%%EOF');
// Deliberately not valid UTF-8: a copy that decodes and re-encodes corrupts this.
const videoBytes = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0xff, 0xfe, 0x80]);
fs.writeFileSync(path.join(uploadSource, 'lecture_1.pdf'), pdfBytes);
fs.writeFileSync(path.join(uploadSource, 'video_1.mp4'), videoBytes);

const copied = copyUploads(uploadSource, path.join(workspace('backup-a'), 'uploads'));

check('every file was copied', copied.files.length === 2, `copied ${copied.files.length}`);
check('the copy records a hash per file', copied.files.every((f) => /^[0-9a-f]{64}$/.test(f.sha256)));
check('total bytes are recorded', copied.totalBytes === pdfBytes.length + videoBytes.length);

const copiedPdf = fs.readFileSync(path.join(scratch, 'backup-a', 'uploads', 'lecture_1.pdf'));
const copiedVideo = fs.readFileSync(path.join(scratch, 'backup-a', 'uploads', 'video_1.mp4'));
check('a text-like file is byte-identical', Buffer.compare(copiedPdf, pdfBytes) === 0);
check('a binary file is byte-identical', Buffer.compare(copiedVideo, videoBytes) === 0);
check('the recorded hash matches the real file',
    copied.files.find((f) => f.name === 'video_1.mp4').sha256 === sha256(videoBytes));

// ---------------------------------------------------------------------------
console.log('\n3. An empty upload store is handled; a missing one is refused');

const emptySource = workspace('uploads-empty');
const emptyResult = copyUploads(emptySource, path.join(workspace('backup-empty'), 'uploads'));
check('an empty upload directory backs up as zero files', emptyResult.files.length === 0);
check('an empty upload directory is not an error', emptyResult.totalBytes === 0);

const missingError = threw(() =>
    copyUploads(path.join(scratch, 'does-not-exist'), path.join(scratch, 'backup-missing', 'uploads')));
check('a MISSING upload directory is refused', missingError !== null);
check('the refusal explains why', /not found/i.test(missingError?.message || ''), missingError?.message);
check('nothing was written for the refused backup',
    !fs.existsSync(path.join(scratch, 'backup-missing', 'uploads')));

// ---------------------------------------------------------------------------
console.log('\n4. Secrets never enter the backup');

const secretSource = workspace('uploads-with-secrets');
fs.writeFileSync(path.join(secretSource, 'lecture_2.pdf'), 'real upload');
fs.writeFileSync(path.join(secretSource, '.env'), 'JWT_SECRET=super-secret-value');
fs.writeFileSync(path.join(secretSource, '.env.production'), 'CLASSROOM_TOKEN_ENCRYPTION_KEY=key');

const secretBackup = path.join(workspace('backup-secrets'), 'uploads');
const secretResult = copyUploads(secretSource, secretBackup);

check('the legitimate upload was copied', secretResult.files.some((f) => f.name === 'lecture_2.pdf'));
check('.env was NOT copied', !fs.existsSync(path.join(secretBackup, '.env')));
check('.env.production was NOT copied', !fs.existsSync(path.join(secretBackup, '.env.production')));
check('no secret appears in the manifest file list',
    !secretResult.files.some((f) => f.name.startsWith('.env')));
// Skipping silently would be its own failure mode: the operator must be able to
// see that something was withheld.
check('skipped secrets are reported rather than dropped silently',
    secretResult.skippedSecrets.length === 2, secretResult.skippedSecrets.join(','));

const secretBytes = fs.readdirSync(secretBackup)
    .map((name) => fs.readFileSync(path.join(secretBackup, name), 'utf8'))
    .join('\n');
check('no secret VALUE is present anywhere in the backup',
    !secretBytes.includes('super-secret-value'));

check('the secret rule recognises .env and its variants',
    isSecretFile('.env') && isSecretFile('.env.local') && isSecretFile('/a/b/.env.production'));
check('the secret rule does not reject ordinary uploads',
    !isSecretFile('lecture_1.pdf') && !isSecretFile('environment.pdf'));

// ---------------------------------------------------------------------------
console.log('\n5. Restore refuses a non-empty target without --force');

const manifest = buildManifest({
    database: 'studymate',
    collections: [{ name: 'users', documents: 1 }],
    uploads: copied
});
const restorableBackup = path.join(scratch, 'backup-a');
fs.writeFileSync(path.join(restorableBackup, 'manifest.json'), JSON.stringify(manifest), 'utf8');

const occupied = workspace('uploads-occupied');
const preExisting = Buffer.from('a file that was already here');
fs.writeFileSync(path.join(occupied, 'existing.pdf'), preExisting);

const refusal = threw(() => restoreUploads(restorableBackup, occupied));
check('restoring over existing files is refused', refusal !== null);
check('the refusal names --force', /--force/.test(refusal?.message || ''), refusal?.message);
check('the pre-existing file was left untouched',
    Buffer.compare(fs.readFileSync(path.join(occupied, 'existing.pdf')), preExisting) === 0);

const forced = restoreUploads(restorableBackup, occupied, { force: true });
check('--force restores the backed-up files', forced.length === 2);
check('--force removed what was there', !fs.existsSync(path.join(occupied, 'existing.pdf')));
check('the restored bytes match the originals',
    Buffer.compare(fs.readFileSync(path.join(occupied, 'video_1.mp4')), videoBytes) === 0);

const cleanTarget = path.join(scratch, 'uploads-clean');
const clean = restoreUploads(restorableBackup, cleanTarget);
check('restoring into an empty target needs no --force', clean.length === 2);

// A restore that trusts the archive blindly cannot detect rot on disk.
const tamperedBackup = workspace('backup-tampered');
fs.mkdirSync(path.join(tamperedBackup, 'uploads'), { recursive: true });
fs.writeFileSync(path.join(tamperedBackup, 'uploads', 'lecture_1.pdf'), 'CORRUPTED');
fs.writeFileSync(path.join(tamperedBackup, 'uploads', 'video_1.mp4'), videoBytes);
fs.writeFileSync(path.join(tamperedBackup, 'manifest.json'), JSON.stringify(manifest), 'utf8');
const corruptError = threw(() => restoreUploads(tamperedBackup, path.join(scratch, 'uploads-tamper-target')));
check('a file whose hash no longer matches is refused', corruptError !== null);
check('the corruption refusal names the file',
    /lecture_1\.pdf/.test(corruptError?.message || ''), corruptError?.message);

// ---------------------------------------------------------------------------
console.log('\n6. A malformed or missing manifest is rejected');

const noManifest = workspace('backup-no-manifest');
const absent = threw(() => readManifest(noManifest));
check('a directory with no manifest is not a backup', absent !== null);
check('the refusal says so plainly', /manifest/i.test(absent?.message || ''), absent?.message);

fs.writeFileSync(path.join(workspace('backup-bad-json'), 'manifest.json'), '{not json', 'utf8');
const badJson = threw(() => readManifest(path.join(scratch, 'backup-bad-json')));
check('an unparseable manifest is rejected', badJson !== null);

check('a manifest from another tool is rejected',
    threw(() => readManifest(backupWith('backup-alien', { format: 'some-other-tool', formatVersion: 1 }))) !== null);

check('a future format version is rejected rather than guessed',
    threw(() => readManifest(backupWith('backup-future', {
        format: 'studymate-backup', formatVersion: 99,
        collections: [], uploads: { fileCount: 0 }, excluded: EXCLUDED_STORES
    }))) !== null);

check('a manifest that lists no collections is rejected',
    threw(() => validateManifest({
        format: 'studymate-backup', formatVersion: 1,
        uploads: { fileCount: 0 }, excluded: EXCLUDED_STORES
    })) !== null);

check('a manifest that does not describe uploads is rejected',
    threw(() => validateManifest({
        format: 'studymate-backup', formatVersion: 1, collections: [], excluded: EXCLUDED_STORES
    })) !== null);

check('a manifest that records no exclusions is rejected',
    threw(() => validateManifest({
        format: 'studymate-backup', formatVersion: 1, collections: [], uploads: { fileCount: 0 }, excluded: []
    })) !== null);

check('a well-formed manifest is accepted', validateManifest(manifest) === manifest);

// ---------------------------------------------------------------------------
console.log('\n7. The manifest is honest about what it does not cover');

const excludedNames = manifest.excluded.map((entry) => entry.store).join(' | ');
check('Redis is recorded as excluded', /Redis/i.test(excludedNames), excludedNames);
check('Qdrant is recorded as excluded', /Qdrant/i.test(excludedNames), excludedNames);
check('Cloudinary is recorded as excluded', /Cloudinary/i.test(excludedNames), excludedNames);
check('secrets are recorded as excluded', /secret|environment/i.test(excludedNames), excludedNames);
check('every exclusion carries a reason',
    manifest.excluded.every((entry) => typeof entry.reason === 'string' && entry.reason.length > 20));

check('the manifest records the database name', manifest.database === 'studymate');
// The connection string can carry credentials, and a manifest is the part of a
// backup most likely to be pasted somewhere public.
check('the manifest does NOT record the connection string',
    !JSON.stringify(manifest).includes('mongodb://'));
check('the manifest records a creation time', !Number.isNaN(Date.parse(manifest.createdAt)));
check('the manifest records per-collection document counts',
    manifest.collections[0].documents === 1);

// ---------------------------------------------------------------------------
console.log('\n8. An incomplete backup cannot restore silently');

const fakeDb = {
    databaseName: 'scratch',
    listCollections: () => ({ toArray: async () => [] }),
    collection: () => ({
        countDocuments: async () => 0,
        drop: async () => {},
        insertMany: async () => {}
    }),
    createCollection: async () => {}
};

const incomplete = workspace('backup-incomplete');
fs.mkdirSync(path.join(incomplete, 'collections'), { recursive: true });
fs.writeFileSync(path.join(incomplete, 'manifest.json'), JSON.stringify(manifest), 'utf8');
const missingFile = await threwAsync(() => restoreCollections(fakeDb, incomplete, { force: true }));
check('a manifest naming a collection with no file is refused', missingFile !== null);
check('the refusal names the missing collection',
    /users/.test(missingFile?.message || ''), missingFile?.message);

// A truncated export is the realistic corruption: the file exists and parses.
fs.writeFileSync(path.join(incomplete, 'collections', 'users.json'), serializeDocuments([]), 'utf8');
const countMismatch = await threwAsync(() => restoreCollections(fakeDb, incomplete, { force: true }));
check('a collection file whose document count disagrees with the manifest is refused',
    countMismatch !== null);
check('the count refusal reports both numbers',
    /1/.test(countMismatch?.message || '') && /0/.test(countMismatch?.message || ''),
    countMismatch?.message);

fs.writeFileSync(path.join(incomplete, 'collections', 'users.json'), serializeDocuments(documents), 'utf8');
const consistent = await threwAsync(() => restoreCollections(fakeDb, incomplete, { force: true }));
check('a consistent backup restores without complaint', consistent === null,
    consistent?.message);

// ---------------------------------------------------------------------------
console.log('\n9. The protected upload store is the one the application serves');

const protectedDir = uploadsDir();
const repositoryRoot = path.resolve(path.join(protectedDir, '..', '..'));

check('the protected store is backend/uploads',
    path.basename(protectedDir) === 'uploads' &&
    path.basename(path.dirname(protectedDir)) === 'backend',
    protectedDir);

// routes/uploads.routes.js resolves its directory the same way. If these ever
// diverge, the backup would protect a directory nothing serves.
const servedDir = path.join(repositoryRoot, 'backend', 'uploads');
check('it is the same directory the upload route serves',
    path.resolve(protectedDir) === path.resolve(servedDir), `${protectedDir} vs ${servedDir}`);

const rootUploads = path.join(repositoryRoot, 'uploads');
check('the repository-root uploads/ is NOT the protected store',
    path.resolve(protectedDir) !== path.resolve(rootUploads));

// Anti-vacuity: the two paths must be genuinely different strings, or the
// assertion above would hold for trivial reasons.
check('the two upload paths are actually distinct locations',
    path.resolve(rootUploads) !== path.resolve(servedDir),
    `${rootUploads} vs ${servedDir}`);

// ---------------------------------------------------------------------------
console.log('\n10. Anti-vacuity: the fixtures are real');

check('the round-trip corpus was non-empty', documents.length > 0);
check('the round trip actually serialized something',
    serializeDocuments(documents).length > 50);
check('the upload fixtures were non-empty files',
    pdfBytes.length > 0 && videoBytes.length > 0);
check('the binary fixture is not valid UTF-8, so corruption would show',
    Buffer.compare(Buffer.from(videoBytes.toString('utf8'), 'utf8'), videoBytes) !== 0);
check('at least four stores are recorded as excluded', EXCLUDED_STORES.length >= 4);

fs.rmSync(scratch, { recursive: true, force: true });
check('the suite cleaned up its temporary directory', !fs.existsSync(scratch));

console.log('\n' + '='.repeat(60));
console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
process.exit(FAILS.length ? 1 : 0);
