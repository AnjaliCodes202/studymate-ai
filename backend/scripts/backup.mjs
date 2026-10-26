/**
 * Manual backup of the irreplaceable stores (technical debt DEP-4).
 *
 * WHAT THIS BACKS UP
 *   MongoDB           every collection in the configured database
 *   backend/uploads/  every uploaded file, byte for byte
 *
 *   Those are the two stores that cannot be reconstructed from anything else.
 *   Everything else is excluded on purpose, and the manifest says so in writing
 *   rather than leaving the reader to infer coverage -- see EXCLUDED_STORES.
 *
 * WHAT THIS IS NOT
 *   Not scheduled, not automatic, not offsite, and not point-in-time. It reads
 *   collections one after another from a running database, so a write landing
 *   mid-run can be caught by one collection and missed by another. For a
 *   consistent copy, stop the gateway first. Automating any of this needs an
 *   operational layer the project does not have yet (DEP-5).
 *
 * WHY NOT mongodump
 *   The MongoDB Database Tools are a separate install and are not present on the
 *   development machine. Requiring them would repeat DEP-3 -- an undeclared
 *   external binary that fails at the moment of use. This uses the driver that
 *   ships with mongoose, which is already a declared dependency.
 *
 * WHY CANONICAL EJSON
 *   JSON.stringify turns an ObjectId into a string and a Date into text, so a
 *   restore would rebuild documents whose types no longer match and whose
 *   cross-collection references no longer resolve. Canonical EJSON preserves
 *   ObjectId, Date and Binary exactly. That is the difference between a backup
 *   and a file that merely looks like one.
 *
 * USAGE
 *   node scripts/backup.mjs               into the default location, outside the repo
 *   node scripts/backup.mjs --out <dir>   into a chosen directory
 *
 * Restore with scripts/restore.mjs. Secrets are never included: provision
 * backend/.env and ai-service/.env separately when restoring.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import mongoose from 'mongoose';

// The driver ships with mongoose, so canonical EJSON needs no extra dependency.
const { EJSON } = mongoose.mongo.BSON;

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const BACKUP_FORMAT = 'studymate-backup';
export const BACKUP_FORMAT_VERSION = 1;

/**
 * The authoritative upload store.
 *
 * backend/uploads/ -- NOT the uploads/ directory at the repository root. The
 * root one exists and holds an orphaned file, because video upload resolves its
 * destination relative to the working directory while the route that serves
 * files resolves it relative to the source. Only this directory is read by
 * routes/uploads.routes.js, so only this one holds files a user can retrieve.
 * The split is a real defect, but it belongs to ARCH-2 and is not repaired here.
 */
export const uploadsDir = () => path.join(__dirname, '..', 'uploads');

/** Default destination, deliberately outside the repository. */
export const defaultBackupRoot = () => path.join(os.homedir(), 'studymate-backups');

/**
 * Stores this backup does not cover, and why. Recorded in every manifest so the
 * artifact can never imply protection it does not provide.
 */
export const EXCLUDED_STORES = [
    {
        store: 'Redis / BullMQ',
        reason:
            'Transient job state. Restoring it would replay stale jobs against restored data, ' +
            're-running video transcription and Classroom syncs. Excluded deliberately, not overlooked.'
    },
    {
        store: 'Qdrant',
        reason:
            'Derived embeddings. Not covered here, and AI-4 means the vector store cannot currently ' +
            'be rebuilt from the source material either, so this remains an open gap.'
    },
    {
        store: 'Cloudinary',
        reason:
            'Configured but holds no data: ARCH-2 means uploads are written to the local filesystem ' +
            'instead, so there is nothing stored remotely to back up.'
    },
    {
        store: 'Environment files and secrets',
        reason:
            'Never included by design. A dump already carries password hashes and encrypted OAuth ' +
            'tokens; storing the keys beside it would defeat the encryption. Provision backend/.env ' +
            'and ai-service/.env separately when restoring.'
    }
];

/** Secrets must never be copied, even if one is sitting in the upload store. */
export const isSecretFile = (name) => {
    const base = path.basename(name).toLowerCase();
    return base === '.env' || base.startsWith('.env.');
};

export const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

/** Canonical mode is what preserves types; relaxed mode would not. */
export const serializeDocuments = (documents) => EJSON.stringify(documents, { relaxed: false });

export const deserializeDocuments = (text) => EJSON.parse(text, { relaxed: false });

/**
 * Copies the upload store into the backup, skipping secrets and recording a
 * hash per file so a restore can be checked rather than assumed.
 *
 * A missing source directory is an error: it means the store being backed up is
 * not where this script thinks it is, and writing an empty backup in that case
 * would produce something that restores nothing. An *empty* directory is fine
 * and is recorded as zero files.
 */
export const copyUploads = (sourceDir, destinationDir) => {
    if (!fs.existsSync(sourceDir)) {
        throw new Error(
            `Upload store not found at ${sourceDir}. Refusing to write a backup that ` +
            `silently contains no files.`
        );
    }

    fs.mkdirSync(destinationDir, { recursive: true });

    const files = [];
    const skippedSecrets = [];

    for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;

        if (isSecretFile(entry.name)) {
            skippedSecrets.push(entry.name);
            continue;
        }

        const contents = fs.readFileSync(path.join(sourceDir, entry.name));
        fs.writeFileSync(path.join(destinationDir, entry.name), contents);
        files.push({ name: entry.name, bytes: contents.length, sha256: sha256(contents) });
    }

    files.sort((a, b) => a.name.localeCompare(b.name));
    return { files, skippedSecrets, totalBytes: files.reduce((sum, f) => sum + f.bytes, 0) };
};

export const buildManifest = ({ database, collections, uploads }) => ({
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    createdAt: new Date().toISOString(),
    // The database name only. The connection string is deliberately absent --
    // it can carry credentials, and a manifest is the part of a backup most
    // likely to be pasted into a message or an issue.
    database,
    collections,
    uploads: {
        fileCount: uploads.files.length,
        totalBytes: uploads.totalBytes,
        files: uploads.files,
        skippedSecrets: uploads.skippedSecrets
    },
    excluded: EXCLUDED_STORES
});

/**
 * Rejects anything that is not a backup this tool wrote and can restore.
 * Returns the manifest; throws with the reason otherwise.
 */
export const validateManifest = (manifest) => {
    if (!manifest || typeof manifest !== 'object') {
        throw new Error('Manifest is missing or not an object.');
    }
    if (manifest.format !== BACKUP_FORMAT) {
        throw new Error(`Not a ${BACKUP_FORMAT} manifest (found format: ${manifest.format}).`);
    }
    if (manifest.formatVersion !== BACKUP_FORMAT_VERSION) {
        throw new Error(
            `Unsupported backup format version ${manifest.formatVersion}; ` +
            `this tool writes and reads version ${BACKUP_FORMAT_VERSION}.`
        );
    }
    if (!Array.isArray(manifest.collections)) {
        throw new Error('Manifest does not list collections.');
    }
    if (!manifest.uploads || typeof manifest.uploads.fileCount !== 'number') {
        throw new Error('Manifest does not describe the upload store.');
    }
    if (!Array.isArray(manifest.excluded) || manifest.excluded.length === 0) {
        throw new Error('Manifest does not record which stores were excluded.');
    }
    return manifest;
};

export const readManifest = (backupDir) => {
    const manifestPath = path.join(backupDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
        throw new Error(`No manifest.json in ${backupDir}. This is not a backup directory.`);
    }
    let parsed;
    try {
        parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (error) {
        throw new Error(`manifest.json in ${backupDir} is not readable JSON: ${error.message}`);
    }
    return validateManifest(parsed);
};

// --- The MongoDB half, which needs a live database ---------------------------

/**
 * Writes every collection to <backupDir>/collections/<name>.json.
 *
 * A database with no collections is treated as an error rather than an empty
 * backup: in practice it means the URI points somewhere unintended, and the
 * failure should be loud at backup time, not discovered at restore time.
 */
export const exportCollections = async (db, backupDir) => {
    const collectionsDir = path.join(backupDir, 'collections');
    fs.mkdirSync(collectionsDir, { recursive: true });

    const present = await db.listCollections().toArray();
    const names = present
        .filter((entry) => entry.type !== 'view' && !entry.name.startsWith('system.'))
        .map((entry) => entry.name)
        .sort();

    if (names.length === 0) {
        throw new Error(
            'The database contains no collections. Refusing to write an empty backup — ' +
            'check MONGO_URI points at the intended database.'
        );
    }

    const collections = [];
    for (const name of names) {
        const documents = await db.collection(name).find({}).toArray();
        fs.writeFileSync(
            path.join(collectionsDir, `${name}.json`),
            serializeDocuments(documents),
            'utf8'
        );
        collections.push({ name, documents: documents.length });
    }
    return collections;
};

const parseOutputArgument = (argv) => {
    const index = argv.indexOf('--out');
    if (index === -1) return null;
    const value = argv[index + 1];
    if (!value) throw new Error('--out needs a directory path.');
    return path.resolve(value);
};

const main = async () => {
    const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/studymate';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupDir = parseOutputArgument(process.argv) || path.join(defaultBackupRoot(), stamp);

    fs.mkdirSync(backupDir, { recursive: true });
    console.log(`Backing up to ${backupDir}`);

    await mongoose.connect(mongoUri);
    try {
        const db = mongoose.connection.db;
        const collections = await exportCollections(db, backupDir);
        console.log(`  collections: ${collections.length}`);

        const uploads = copyUploads(uploadsDir(), path.join(backupDir, 'uploads'));
        console.log(`  uploaded files: ${uploads.files.length}`);
        if (uploads.skippedSecrets.length > 0) {
            console.log(`  skipped secrets: ${uploads.skippedSecrets.join(', ')}`);
        }

        const manifest = buildManifest({ database: db.databaseName, collections, uploads });
        fs.writeFileSync(
            path.join(backupDir, 'manifest.json'),
            `${JSON.stringify(manifest, null, 2)}\n`,
            'utf8'
        );

        console.log('\nBackup complete.');
        console.log('Not included: Redis, Qdrant, and all environment files — see manifest.json.');
    } finally {
        await mongoose.disconnect();
    }
};

// Only run when invoked directly, so the suite can import the helpers above
// without opening a database connection.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch((error) => {
        console.error(`\nBackup failed: ${error.message}`);
        process.exit(1);
    });
}
