/**
 * Verification suite for the manual subject-creation surface (technical debt FE-13).
 *
 * WHAT IT VALIDATES
 *   That the interface which creates a subject goes through the service layer,
 *   guards an empty name before requesting, surfaces a failure, and puts the new
 *   record into the visible list — and that no page in the subject or semester
 *   features has started calling the network directly.
 *
 *   `POST /subjects` was implemented and ownership-checked when `API-6` closed on
 *   2026-08-15, and nothing called it. A student whose courses do not come from
 *   Google Classroom could not create a subject at all.
 *
 * WHY THIS IS A SOURCE SCANNER, AND WHAT THAT COSTS
 *   This project has no React testing framework — no Vitest, Jest or Testing
 *   Library — and `FE-13` is not the item that should add one. A component
 *   cannot be rendered here, so the wiring is asserted by reading it.
 *
 *   The parts that *can* be tested behaviourally are, and they are not repeated
 *   here: `test_service_clients.js` drives the real `createSubject` against a
 *   recorder and asserts the method, the path, and that the body carries the
 *   name and semester and nothing else. `backend/test_academic_structure.js`
 *   proves the server refuses an empty name and another user's semester. This
 *   suite covers only the gap between those two — the component wiring.
 *
 *   Comments are stripped before scanning, for the reason `TEST-5` records: the
 *   files being scanned carry comments describing the very calls being asserted.
 *
 * WHAT IT DELIBERATELY DOES NOT COVER
 *   Rendering, clicking, or focus behaviour. A passing run means the wiring is
 *   present, not that the modal looks right.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   frontend/src/services/subjectApi.js                     -> createSubject
 *   features/subject/components/AddSubjectModal.jsx          -> the form
 *   features/semester/pages/SemesterOverviewPage.jsx         -> the surface
 *
 * WHEN TO RUN IT
 *   After changing the subject-creation modal, the semester overview, or the
 *   subject service client.
 *
 *   Run from the frontend directory:  node test_subject_creation_ui.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const withoutComments = (source) => source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const read = (file) => withoutComments(readFileSync(file, 'utf8'));

const MODAL = 'src/features/subject/components/AddSubjectModal.jsx';
const OVERVIEW = 'src/features/semester/pages/SemesterOverviewPage.jsx';
const CLIENT = 'src/services/subjectApi.js';

console.log('\nFE-13 - manual subject creation\n');

// ---------------------------------------------------------------------------
console.log('1. The files exist and carry content');

const modal = read(MODAL);
const overview = read(OVERVIEW);
const client = read(CLIENT);

check('the modal exists', modal.trim().length > 0);
check('the semester overview exists', overview.trim().length > 0);
check('the subject client exists', client.trim().length > 0);
check('comments are stripped before scanning',
    !withoutComments('// createSubject is called here').includes('createSubject'));

// ---------------------------------------------------------------------------
console.log('\n2. The client exposes a real create function');

check('subjectApi exports createSubject', /export const createSubject/.test(client));
check('it posts to /subjects', /api\.post\('\/subjects'/.test(client));
check('it sends only name and semesterId', /\{\s*name,\s*semesterId\s*\}/.test(client));

// ---------------------------------------------------------------------------
console.log('\n3. The modal goes through the service layer');

check('the modal imports createSubject from the service',
    /import \{ createSubject \} from '\.\.\/\.\.\/\.\.\/services\/subjectApi'/.test(modal));
check('the modal calls it', /await createSubject\(/.test(modal));
check('the modal makes no direct network call',
    !/\baxios\b/.test(modal) && !/\bfetch\(/.test(modal));

// ---------------------------------------------------------------------------
console.log('\n4. An empty or whitespace-only name cannot be submitted');

check('the name is trimmed', /name\.trim\(\)/.test(modal));
check('submission is gated on the trimmed length',
    /trimmedName\.length > 0/.test(modal));
check('the submit control honours that gate',
    /disabled=\{!canSubmit\}/.test(modal));
check('the handler returns early when the gate is closed',
    /if \(!canSubmit\) return;/.test(modal));

// The authoritative rejection is the backend validator, proved behaviourally by
// backend/test_academic_structure.js. This is the client-side guard only.
check('a semester must be chosen too', /Boolean\(semesterId\)/.test(modal));

// ---------------------------------------------------------------------------
console.log('\n5. Failure is surfaced, not swallowed');

check('the modal catches a failed request', /catch \(requestError\)/.test(modal));
check('it reads the backend message',
    /requestError\.response\?\.data\?\.message/.test(modal));
check('it has a fallback when the server sends none', /Could not create the subject/.test(modal));
check('the error is rendered', /\{error\}/.test(modal));
check('it does not invent its own validation messages',
    !/must be at least|invalid name|too short/i.test(modal));

// ---------------------------------------------------------------------------
console.log('\n6. Success reaches the visible list');

check('the modal reports the created subject upward', /onCreated\(subject\)/.test(modal));
check('the overview mounts the modal', /<AddSubjectModal/.test(overview));
check('the overview handles onCreated', /onCreated=\{/.test(overview));
check('the new subject is added to the rendered list',
    /(setSubjects|mutateSubjects)\(\(current( = \[\])?\) => \[\.\.\.current, subject\]/.test(overview));
check('the overview offers the action', /Add Subject/.test(overview));
check('the semester passed in comes from loaded data, not a literal',
    /defaultSemesterId=\{activeSemester\?\._id\}/.test(overview));

// ---------------------------------------------------------------------------
console.log('\n7. Nothing hardcodes identity or provenance');

for (const [label, source] of [['modal', modal], ['overview', overview], ['client', client]]) {
    check(`the ${label} hardcodes no ObjectId`, !/['"][0-9a-f]{24}['"]/.test(source));
    check(`the ${label} does not set source`, !/source:\s*['"]/.test(source));
    check(`the ${label} does not set googleCourseId`, !/googleCourseId\s*:/.test(source));
    check(`the ${label} sends no user id`, !/userId\s*:/.test(source));
}

// ---------------------------------------------------------------------------
console.log('\n8. The subject and semester features still route through services');

const jsxUnder = (directory) => {
    const found = [];
    for (const entry of readdirSync(directory)) {
        const full = path.join(directory, entry);
        if (statSync(full).isDirectory()) found.push(...jsxUnder(full));
        else if (entry.endsWith('.jsx') || entry.endsWith('.js')) found.push(full);
    }
    return found;
};

const featureFiles = [...jsxUnder('src/features/subject'), ...jsxUnder('src/features/semester')];
check('the sweep found files', featureFiles.length >= 3, String(featureFiles.length));

const directCallers = featureFiles.filter((file) => {
    const source = read(file);
    return /\bfetch\(/.test(source) || /\baxios\b/.test(source);
});
check('no subject or semester file calls the network directly',
    directCallers.length === 0, directCallers.join(', '));

// Prove the sweep can actually detect one, or the check above means nothing.
check('the sweep would notice a direct call',
    /\bfetch\(/.test(read(MODAL).replace('await createSubject(', 'await fetch(')));

console.log('\n' + '='.repeat(60));
console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
process.exit(FAILS.length ? 1 : 0);
