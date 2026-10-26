/**
 * Restores a backup written by scripts/backup.mjs (technical debt DEP-4).
 *
 * A backup nobody has restored is a guess. This is the other half, and it is
 * deliberately the more suspicious of the two: it refuses more than it accepts.
 *
 * WHAT IT RESTORES
 *   MongoDB collections   from <backup>/collections/*.json, types preserved
 *   backend/uploads/      from <backup>/uploads/, byte for byte
 *
 * WHAT IT WILL NOT DO
 *   Restore Redis. Job state is transient, and replaying stale jobs against
 *   restored data would re-run transcription and Classroom syncs.
 *
 *   Restore Qdrant. Nothing in the backup contains it, and pretending otherwise
 *   would be worse than the gap. Re-indexing is AI-4.
 *
 *   Restore secrets. backend/.env and ai-service/.env must be provisioned by
 *   hand. A restored database is unusable without them -- specifically,
 *   CLASSROOM_TOKEN_ENCRYPTION_KEY must be the SAME value that was in use when
 *   the backup was taken, or every stored Google token is undecryptable.
 *
 *   Merge into existing data. Restoring on top of a populated database or a
 *   populated upload directory needs --force, which DROPS what is there first.
 *
 * USAGE
 *   node scripts/restore.mjs <backup-dir>                     into the configured database
 *   node scripts/restore.mjs <backup-dir> --force             overwrite what is there
 *   node scripts/restore.mjs <backup-dir> --uri <mongo-uri>   into a different database
 *   node scripts/restore.mjs <backup-dir> --uploads <dir>     into a different upload directory
 *
 * The --uri form is how the restore is verified without touching the working
 * database: restore into a scratch database and compare.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import mongoose from 'mongoose';

import { deserializeDocuments, readManifest, sha256, uploadsDir } from './backup.mjs';

/**
 * Restores the upload store. Refuses a target that already holds files unless
 * forced, so a restore cannot quietly interleave two different backups.
 * Verifies each file against the hash recorded at backup time.
 */
export const restoreUploads = (backupDir, targetDir, { force = false } = {}) => {
    const manifest = readManifest(backupDir);
    const sourceDir = path.join(backupDir, 'uploads');

    if (!fs.existsSync(sourceDir)) {
        throw new Error(`Backup has no uploads directory at ${sourceDir}.`);
    }

    const existing = fs.existsSync(targetDir)
        ? fs.readdirSync(targetDir).filter((name) => name !== '.gitkeep')
        : [];

    if (existing.length > 0 && !force) {
        throw new Error(
            `${targetDir} already contains ${existing.length} file(s). ` +
            `Refusing to restore over it. Re-run with --force to replace its contents.`
        );
    }

    fs.mkdirSync(targetDir, { recursive: true });
    for (const name of existing) {
        fs.rmSync(path.join(targetDir, name), { recursive: true, force: true });
    }

    const restored = [];
    for (const record of manifest.uploads.files) {
        const contents = fs.readFileSync(path.join(sourceDir, record.name));
        const actual = sha256(contents);
        if (actual !== record.sha256) {
            throw new Error(
                `${record.name} is corrupt: manifest records ${record.sha256}, file hashes ${actual}.`
            );
        }
        fs.writeFileSync(path.join(targetDir, record.name), contents);
        restored.push(record.name);
    }
    return restored;
};

/**
 * Restores collections. A target that already holds documents needs --force,
 * which drops each collection before writing it.
 */
export const restoreCollections = async (db, backupDir, { force = false } = {}) => {
    const manifest = readManifest(backupDir);
    const collectionsDir = path.join(backupDir, 'collections');

    if (!force) {
        const present = await db.listCollections().toArray();
        for (const entry of present) {
            if (entry.name.startsWith('system.')) continue;
            const count = await db.collection(entry.name).countDocuments();
            if (count > 0) {
                throw new Error(
                    `Target database "${db.databaseName}" already holds data ` +
                    `(${entry.name}: ${count} documents). Refusing to merge. ` +
                    `Re-run with --force to drop and replace.`
                );
            }
        }
    }

    const restored = [];
    for (const record of manifest.collections) {
        const file = path.join(collectionsDir, `${record.name}.json`);
        if (!fs.existsSync(file)) {
            throw new Error(
                `Backup is incomplete: manifest lists "${record.name}" but ${file} is missing.`
            );
        }

        const documents = deserializeDocuments(fs.readFileSync(file, 'utf8'));
        if (documents.length !== record.documents) {
            throw new Error(
                `Backup is inconsistent: manifest records ${record.documents} documents in ` +
                `"${record.name}", file holds ${documents.length}.`
            );
        }

        await db.collection(record.name).drop().catch(() => {});
        if (documents.length > 0) {
            await db.collection(record.name).insertMany(documents);
        } else {
            await db.createCollection(record.name);
        }
        restored.push({ name: record.name, documents: documents.length });
    }
    return restored;
};

const flagValue = (argv, flag) => {
    const index = argv.indexOf(flag);
    if (index === -1) return null;
    const value = argv[index + 1];
    if (!value) throw new Error(`${flag} needs a value.`);
    return value;
};

const main = async () => {
    const argv = process.argv.slice(2);
    const backupDir = argv.find((argument) => !argument.startsWith('--'));
    if (!backupDir) {
        throw new Error('Usage: node scripts/restore.mjs <backup-dir> [--force] [--uri <uri>] [--uploads <dir>]');
    }

    const force = argv.includes('--force');
    const mongoUri = flagValue(argv, '--uri') || process.env.MONGO_URI || 'mongodb://localhost:27017/studymate';
    const targetUploads = flagValue(argv, '--uploads') || uploadsDir();

    const manifest = readManifest(path.resolve(backupDir));
    console.log(`Restoring backup taken ${manifest.createdAt} of database "${manifest.database}"`);
    if (force) console.log('--force: existing collections and uploaded files will be REPLACED.');

    await mongoose.connect(mongoUri);
    try {
        const collections = await restoreCollections(mongoose.connection.db, path.resolve(backupDir), { force });
        console.log(`  collections restored: ${collections.length}`);

        const files = restoreUploads(path.resolve(backupDir), targetUploads, { force });
        console.log(`  uploaded files restored: ${files.length}`);

        console.log('\nRestore complete.');
        console.log('NOT restored: Redis, Qdrant, and environment files.');
        console.log('Provision backend/.env and ai-service/.env before starting the services —');
        console.log('CLASSROOM_TOKEN_ENCRYPTION_KEY must match the value used when the backup was taken.');
    } finally {
        await mongoose.disconnect();
    }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch((error) => {
        console.error(`\nRestore failed: ${error.message}`);
        process.exit(1);
    });
}
