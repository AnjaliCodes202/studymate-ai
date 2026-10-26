/**
 * Verification suite for accepted upload formats (technical debt AI-3).
 *
 * WHAT IT VALIDATES
 *   That the gateway accepts exactly the formats the ingestion pipeline can
 *   extract, refuses the ones it cannot, and stores every file under its real
 *   extension.
 *
 *   Before AI-3 the filter accepted five formats: PDF, DOC, DOCX, PPT and PPTX.
 *   Two of those — DOC and PPT — are legacy OLE2 containers that neither PyMuPDF
 *   nor Docling can read, so they were accepted with a 201 and failed later in
 *   the worker. Separately, uploadLecture stored every manual upload under the
 *   storage helper's '.pdf' default whatever the file actually was, and the AI
 *   service routes on that stored extension — so a PPTX was read as a flat PDF
 *   page and lost its slide boundaries.
 *
 * HOW IT IS ASSERTED
 *   Behaviourally. The real multer middleware is run against real multipart
 *   request bodies, so what is asserted is what an actual upload would do —
 *   not the contents of the filter's source. Storage naming is asserted by
 *   calling the real storage helper and reading back the name it assigned.
 *
 *   Deleting a MIME type from the accepted map fails this suite, and restoring
 *   the '.pdf' default in either controller fails the storage assertions.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   middlewares/upload.middleware.js  -> what the gateway accepts and refuses
 *   modules/lecture/lecture.service.js -> the stored filename's extension
 *   the promise that an accepted upload can actually be processed
 *
 * WHEN TO RUN IT
 *   After changing the accepted formats, or how uploads are named at rest.
 *
 *   Run from the backend directory:  node test_upload_formats.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

import {
    ACCEPTED_UPLOAD_FORMATS,
    extensionForMimeType,
    uploadLectureFile
} from './src/middlewares/upload.middleware.js';
import { storeUploadedFile } from './src/modules/lecture/lecture.service.js';
// Importing the controller opens the BullMQ queue connection, so this suite
// logs Redis ECONNREFUSED when Redis is absent. It tolerates that rather than
// requiring it, exactly as test_classroom_sync.js does.
import { uploadLecture } from './src/modules/lecture/lecture.controller.js';
import mongoose from 'mongoose';

// The controller reaches the database after writing the file. Without a
// connection that call would otherwise sit in mongoose's buffer for 10s.
mongoose.set('bufferTimeoutMS', 500);

const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const MIME = {
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    doc: 'application/msword',
    ppt: 'application/vnd.ms-powerpoint'
};

/**
 * Runs the real middleware against a real multipart body.
 * Resolves { error, file } exactly as the route handler would receive them.
 */
const upload = (mimetype, filename, bytes) => new Promise((resolve) => {
    const boundary = '----studymateAI3TestBoundary';
    const head =
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
        `Content-Type: ${mimetype}\r\n\r\n`;
    const body = Buffer.concat([
        Buffer.from(head),
        bytes,
        Buffer.from(`\r\n--${boundary}--\r\n`)
    ]);

    const req = Readable.from([body]);
    req.method = 'POST';
    req.url = '/upload';
    req.headers = {
        'content-type': `multipart/form-data; boundary=${boundary}`,
        'content-length': String(body.length)
    };

    uploadLectureFile.single('file')(req, {}, (error) => {
        resolve({ error, file: req.file });
    });
});

const CONTENTS = Buffer.from('AI3 upload fixture payload');

const main = async () => {
    console.log('\nAI-3 - accepted upload formats\n');

    // -----------------------------------------------------------------------
    console.log('1. The three extractable formats are accepted');

    for (const format of ['pdf', 'docx', 'pptx']) {
        const { error, file } = await upload(MIME[format], `lecture.${format}`, CONTENTS);
        check(`${format.toUpperCase()} is accepted`, !error, error?.message);
        check(`${format.toUpperCase()} reaches the handler with its bytes`,
            Boolean(file) && Buffer.compare(file.buffer, CONTENTS) === 0);
        check(`${format.toUpperCase()} keeps its MIME type`,
            file?.mimetype === MIME[format], file?.mimetype);
    }

    // -----------------------------------------------------------------------
    console.log('\n2. The legacy formats are refused, with a truthful reason');

    for (const format of ['doc', 'ppt']) {
        const { error, file } = await upload(MIME[format], `old.${format}`, CONTENTS);
        check(`${format.toUpperCase()} is refused`, Boolean(error));
        check(`${format.toUpperCase()} never reaches the handler`, !file);
        check(`the ${format.toUpperCase()} refusal is a 400, not a 500`,
            error?.statusCode === 400, String(error?.statusCode));
        // The old message advertised the very formats it could not process.
        check(`the ${format.toUpperCase()} refusal does not advertise DOC or PPT as supported`,
            !/\bDOC\b|\bPPT\b/.test((error?.message || '').replace(/DOCX|PPTX/g, '')) ||
            /cannot be processed/i.test(error?.message || ''),
            error?.message);
        check(`the ${format.toUpperCase()} refusal names what IS supported`,
            /PDF/.test(error?.message || '') && /DOCX/.test(error?.message || '') &&
            /PPTX/.test(error?.message || ''),
            error?.message);
    }

    const { error: imageError } = await upload('image/png', 'photo.png', CONTENTS);
    check('an unrelated type is still refused', Boolean(imageError));

    // -----------------------------------------------------------------------
    console.log('\n3. Exactly three formats are accepted');

    check('the accepted map holds exactly three MIME types',
        Object.keys(ACCEPTED_UPLOAD_FORMATS).length === 3,
        Object.keys(ACCEPTED_UPLOAD_FORMATS).join(', '));
    check('legacy DOC is absent from the accepted map',
        !(MIME.doc in ACCEPTED_UPLOAD_FORMATS));
    check('legacy PPT is absent from the accepted map',
        !(MIME.ppt in ACCEPTED_UPLOAD_FORMATS));

    check('every accepted MIME type maps to an extension',
        Object.keys(ACCEPTED_UPLOAD_FORMATS).every((mime) => extensionForMimeType(mime)));
    check('a refused MIME type maps to nothing', extensionForMimeType(MIME.doc) === null);
    check('an unknown MIME type maps to nothing', extensionForMimeType('text/plain') === null);

    check('PDF maps to .pdf', extensionForMimeType(MIME.pdf) === '.pdf');
    check('DOCX maps to .docx', extensionForMimeType(MIME.docx) === '.docx');
    check('PPTX maps to .pptx', extensionForMimeType(MIME.pptx) === '.pptx');

    // -----------------------------------------------------------------------
    console.log('\n4. The real extension reaches storage');

    // The AI service routes on the stored filename, so this is the assertion
    // that decides whether a PPTX is read as slides or as a flat page.
    const uploadsDir = path.join(
        path.dirname(fileURLToPath(import.meta.url)), 'uploads'
    );
    const written = [];
    try {
        for (const format of ['pdf', 'docx', 'pptx']) {
            const extension = extensionForMimeType(MIME[format]);
            const stored = await storeUploadedFile(CONTENTS, 'lectures', extension);
            written.push(stored.filename);

            check(`a ${format.toUpperCase()} is stored under .${format}`,
                stored.filename.endsWith(`.${format}`), stored.filename);
            check(`the stored ${format.toUpperCase()} file exists on disk`,
                fs.existsSync(path.join(uploadsDir, stored.filename)));
        }

        // The defect in one line: the helper's default is still .pdf, so a
        // caller that omits the extension mis-stores every non-PDF upload.
        const defaulted = await storeUploadedFile(CONTENTS, 'lectures');
        written.push(defaulted.filename);
        check('omitting the extension still defaults to .pdf, which is why the controllers pass it',
            defaulted.filename.endsWith('.pdf'), defaulted.filename);
    } finally {
        for (const name of written) {
            fs.rmSync(path.join(uploadsDir, name), { force: true });
        }
    }

    check('the suite removed every file it wrote',
        written.every((name) => !fs.existsSync(path.join(uploadsDir, name))));

    // The assertion that catches the original defect at its source. The helper
    // above will happily store a .docx when told to; the bug was that the
    // controller never told it. So drive the real controller and read back what
    // it actually put on disk. It fails at the database, which is expected and
    // irrelevant — the file is written first.
    const before = new Set(fs.readdirSync(uploadsDir));
    const controllerReq = {
        file: { buffer: CONTENTS, mimetype: MIME.pptx, size: CONTENTS.length },
        body: { title: 'Slides', semesterId: null, subjectId: null },
        user: { _id: 'aaaaaaaaaaaaaaaaaaaaaaaa' }
    };
    await new Promise((resolve) => {
        const done = () => resolve();
        uploadLecture(controllerReq, { status: () => ({ json: done }) }, done);
    });

    const created = fs.readdirSync(uploadsDir).filter((name) => !before.has(name));
    try {
        check('uploadLecture wrote exactly one file', created.length === 1, created.join(', '));
        check('uploadLecture stored a PPTX under .pptx, not .pdf',
            created.length === 1 && created[0].endsWith('.pptx'), created.join(', '));
    } finally {
        for (const name of created) {
            fs.rmSync(path.join(uploadsDir, name), { force: true });
        }
    }
    check('the controller fixture was removed',
        created.every((name) => !fs.existsSync(path.join(uploadsDir, name))));

    // -----------------------------------------------------------------------
    console.log('\n5. The assignment path is unchanged for PDF');

    // Assignments share this middleware. The frontend restricts them to PDF, so
    // the PDF path is the one that must not regress.
    const assignment = await upload(MIME.pdf, 'assignment.pdf', CONTENTS);
    check('an assignment PDF is still accepted', !assignment.error, assignment.error?.message);
    check('an assignment PDF still arrives with its bytes',
        Boolean(assignment.file) && Buffer.compare(assignment.file.buffer, CONTENTS) === 0);

    const assignmentStored = await storeUploadedFile(
        CONTENTS, 'assignments', extensionForMimeType(MIME.pdf)
    );
    check('an assignment PDF is stored under .pdf',
        assignmentStored.filename.endsWith('.pdf'), assignmentStored.filename);
    fs.rmSync(path.join(uploadsDir, assignmentStored.filename), { force: true });
    check('the assignment fixture was removed',
        !fs.existsSync(path.join(uploadsDir, assignmentStored.filename)));

    // -----------------------------------------------------------------------
    console.log('\n6. Anti-vacuity: the middleware really ran');

    // If the multipart harness silently produced nothing, every "is refused"
    // assertion above would pass for the wrong reason.
    const control = await upload(MIME.pdf, 'control.pdf', CONTENTS);
    check('the harness produces a real parsed file, so refusals mean something',
        Boolean(control.file) && control.file.size === CONTENTS.length,
        String(control.file?.size));
    check('the fixture payload is non-empty', CONTENTS.length > 0);

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
