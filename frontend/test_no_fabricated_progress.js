/**
 * Verification suite for fabricated academic data in rendered pages
 * (technical debt FE-7 and FE-10).
 *
 * WHAT IT VALIDATES
 *   That no page renders a progress percentage, or a list of subjects, lectures
 *   or assignments, that was typed into the markup rather than fetched.
 *
 *   Before FE-7 the dashboard rendered a fixed student — "Alex", a five-day
 *   streak, three pending assignments, a current course at 85%, a deadline, and
 *   four subjects all at 78% — and the semester overview rendered four invented
 *   subjects at 75/45/90/65%.
 *
 *   Before FE-10 the subject page rendered one invented course, "Machine
 *   Learning" under "Semester 6", with three invented lectures, whatever subject
 *   the URL asked for; and the assignment workspace rendered four invented
 *   assignments, one at `progress: 35`, a full detail pane for one of them, and
 *   an assistant claiming the student had struggled with a quiz they never took.
 *
 *   None of it had a source. `Subject.progress` and `User.streak` are declared,
 *   defaulted to 0 and never written (PROG-1); subject and semester reads return
 *   an empty object (API-1); and there is no route that lists assignments
 *   (API-3).
 *
 * WHY THIS IS A SOURCE SCANNER
 *   Node cannot import `.jsx`, and this project adds no frontend test framework,
 *   so the pages cannot be rendered here. That is acceptable because the defect
 *   is the *presence of a literal in the source*, not a behaviour — the same
 *   shape as `backend/test_secret_hygiene.js`, which scans for secrets. It is
 *   not a substitute for behavioural testing of logic, and it does not pretend
 *   to be one.
 *
 *   Comments are stripped before scanning. A guard that reads prose can be
 *   defeated by prose, and it can also be tripped by an explanatory comment that
 *   quotes the very number it is guarding against — which both fixes do. That is
 *   the TEST-5 lesson applied in both directions.
 *
 * WHAT IT DELIBERATELY DOES NOT COVER
 *   `FlashcardDeck.jsx` and `LectureSummaryPage.jsx` each fall back to a fixed
 *   test ObjectId when the route param is missing. That is a hardcoded
 *   identifier rather than fabricated content shown to a student, so it is a
 *   different defect and is registered as `FE-11`. The ObjectId check below is
 *   therefore scoped to the subject page rather than run across the corpus.
 *
 * WHEN TO RUN IT
 *   After changing any page that displays progress, subjects, lectures or
 *   assignments.
 *
 *   Run from the frontend directory:  node test_no_fabricated_progress.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

// Pages carrying fabrication an item did not close. Each must name the entry
// that owns it, so an allowlist entry can never be a quiet exemption. FE-10
// emptied this: the two pages it held are now fixed.
const ALLOWED = {};

/** Strips comments so neither prose nor a quoted number can satisfy or trip a check. */
const withoutComments = (source) => source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')      // block and {/* jsx */} comments
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');  // line comments, but not the // in a URL

/**
 * Strips className attributes. Tailwind arbitrary values carry percentages —
 * `max-w-[85%]`, `w-[calc(100%-260px)]` — which are layout, not data. Scanning
 * them produced four false positives and would have made this suite noise.
 */
const withoutClassNames = (source) => source
    .replace(/className\s*=\s*"[^"]*"/g, 'className=""')
    .replace(/className\s*=\s*\{`[^`]*`\}/g, 'className={``}')
    .replace(/className\s*=\s*\{[^}]*\}/g, 'className={}');

const jsxFilesUnder = (directory) => {
    const found = [];
    for (const entry of readdirSync(directory)) {
        const full = path.join(directory, entry);
        if (statSync(full).isDirectory()) {
            // Contexts are FE-2's subject: mounted, but rendered by nothing.
            if (entry !== 'context') found.push(...jsxFilesUnder(full));
        } else if (entry.endsWith('.jsx') && !entry.endsWith('.test.jsx')) {
            found.push(full);
        }
    }
    return found;
};

// A literal percentage in rendered text. `{value}%` is fine — that is real data.
const LITERAL_PERCENT = /(?<![}\w.])\d{1,3}%/;
// A progress value passed as a number literal rather than from state or props.
const LITERAL_PROGRESS_PROP = /progress=\{\s*\d+\s*\}/;
const LITERAL_PROGRESS_FIELD = /\bprog(ress)?\s*:\s*\d+/;
// A hardcoded list of titled items — the shape every fabricated list of
// lectures, assignments and subjects in this codebase took. Checked against all
// 38 page and component files: before FE-10 it matched the two fabricating
// pages and nothing else, so it is narrow enough to be worth having.
const LITERAL_TITLED_LIST = /\{\s*title:\s*['"`]/;

console.log('\nFE-7 / FE-10 - fabricated academic data in rendered pages\n');

// ---------------------------------------------------------------------------
console.log('1. The scanner has a real corpus');

const roots = ['src/features', 'src/shared'];
const files = roots.flatMap((root) => jsxFilesUnder(root));

check('page and component files were found', files.length > 0, `${files.length} files`);
check('enough files to be meaningful', files.length >= 20, `${files.length} files`);
check('every file has content',
    files.every((file) => readFileSync(file, 'utf8').trim().length > 0));

// A scanner that cannot detect the defect reports none. Prove the matchers fire.
const SAMPLE = `<div><ProgressBar progress={85} /><span>78%</span>{ prog: 65 }</div>`;
check('the matcher detects a literal percentage', LITERAL_PERCENT.test(SAMPLE));
check('the matcher detects a literal progress prop', LITERAL_PROGRESS_PROP.test(SAMPLE));
check('the matcher detects a literal progress field', LITERAL_PROGRESS_FIELD.test(SAMPLE));
check('the matcher detects a hardcoded titled list',
    LITERAL_TITLED_LIST.test(`[{ title: 'Intro to ML', date: 'Oct 12' }].map(x => x)`));
check('a value rendered from data is not mistaken for a literal',
    !LITERAL_TITLED_LIST.test('{ title: lecture.title }') && !LITERAL_PERCENT.test('<span>{progress}%</span>'));

// And prove the comment stripper works, or a commented defect would hide.
check('comments are stripped before scanning',
    !withoutComments('// a course at 85% complete').includes('85%'));
check('stripping does not eat a URL',
    withoutComments('src="https://example.com/a.png"').includes('https://example.com'));

// Layout percentages are not data. Without this the suite reported four files
// that only use Tailwind arbitrary values such as max-w-[85%].
check('Tailwind arbitrary values are not mistaken for data',
    !LITERAL_PERCENT.test(withoutClassNames('<div className="max-w-[85%] w-[calc(100%-260px)]" />')));
check('stripping classNames keeps rendered text',
    withoutClassNames('<span className="x">78%</span>').includes('78%'));

// ---------------------------------------------------------------------------
console.log('\n2. No rendered page fabricates progress or a titled list');

for (const file of files.sort()) {
    const relative = file.replace(/\\/g, '/').replace('src/', '');
    const source = withoutClassNames(withoutComments(readFileSync(file, 'utf8')));

    const findings = [];
    if (LITERAL_PERCENT.test(source)) findings.push(`percentage ${source.match(LITERAL_PERCENT)[0]}`);
    if (LITERAL_PROGRESS_PROP.test(source)) findings.push(source.match(LITERAL_PROGRESS_PROP)[0]);
    if (LITERAL_PROGRESS_FIELD.test(source)) findings.push(source.match(LITERAL_PROGRESS_FIELD)[0]);
    if (LITERAL_TITLED_LIST.test(source)) findings.push(`hardcoded list ${source.match(LITERAL_TITLED_LIST)[0].trim()}`);

    const allowed = ALLOWED[relative];
    if (allowed) {
        check(`${relative} is a known exception, owned by ${allowed}`, true);
        continue;
    }
    check(`${relative} renders no fabricated academic data`, findings.length === 0, findings.join('; '));
}

// ---------------------------------------------------------------------------
console.log('\n3. The two pages FE-7 named are clean');

const read = (file) => withoutClassNames(withoutComments(readFileSync(file, 'utf8')));

const dashboard = read('src/features/dashboard/pages/DashboardPage.jsx');
const semester = read('src/features/semester/pages/SemesterOverviewPage.jsx');

check('the dashboard no longer hardcodes a student name', !/Good morning,\s*Alex/.test(dashboard));
check('the dashboard no longer claims pending assignments',
    !/\d+\s*pending assignments/.test(dashboard));
check('the dashboard no longer shows an invented streak', !/5 Days/.test(dashboard));
check('the dashboard no longer lists invented subjects',
    !/'Operating Systems'|'Database Systems'/.test(dashboard));
check('the semester page no longer lists invented subjects',
    !/Operating Systems|Database Systems|Computer Networks/.test(semester));

// The honest replacement has to actually be there, or "no fabrication" would
// also pass on a blank page.
check('the dashboard says progress is unavailable',
    /not available yet/.test(dashboard));
// API-1 replaced this page's placeholder with the real subject list, so the
// assertion that it says "not available yet" would now fail on correct code.
// Replaced by the stronger property: the list must come from the service layer.
check('the semester page loads subjects from the API',
    /from '\.\.\/\.\.\/\.\.\/services\/subjectApi'/.test(semester) && /getSubjects/.test(semester));
check('the semester page still has an honest empty state',
    /No subjects yet/.test(semester));
check('the dashboard still greets the real user from /auth/me',
    /user\?\.name/.test(dashboard));

// ---------------------------------------------------------------------------
console.log('\n4. The two pages FE-10 named are clean');

const subject = read('src/features/subject/pages/SubjectDetailsPage.jsx');
const workspace = read('src/features/assignment/pages/AssignmentWorkspace.jsx');

check('the subject page no longer names one invented course',
    !/Machine Learning/.test(subject));
check('the subject page no longer claims a fixed semester',
    !/Semester 6/.test(subject));
check('the subject page no longer lists invented lectures',
    !/Intro to ML|Gradient Descent|Regularization/.test(subject));
check('the subject page no longer hardcodes a subject id',
    !/['"][0-9a-f]{24}['"]/.test(subject));

check('the workspace no longer lists invented assignments',
    !/Neural Network Implementation|B-Tree Rebalancing|Bias in LLM Training/.test(workspace));
check('the workspace no longer invents a grade', !/98\/100|Graded:/.test(workspace));
check('the workspace no longer invents a course code or due date',
    !/CS501|Oct 24, 2023|150 Points/.test(workspace));
check('the workspace no longer invents the student\'s own history',
    !/previously struggled/.test(workspace));
check('the workspace no longer invents a support library',
    !/Lecture 4: Backprop|Intro to Neural Nets/.test(workspace));

// API-1 gave this page the real subject, so its placeholder is gone too. The
// replacement property is that the name comes from the API rather than the file.
check('the subject page loads the subject from the API',
    /from '\.\.\/\.\.\/\.\.\/services\/subjectApi'/.test(subject) && /getSubject/.test(subject));
check('the subject page renders the fetched name',
    /subject\?\.name/.test(subject));

// PROG-1: API-1 made `progress` reachable for the first time — it is on every
// subject record and is always 0 because nothing computes it. Rendering it would
// put a permanently meaningless number back where FE-7 and FE-10 removed the
// invented ones, and it would be harder to spot because the value is now "real".
check('the subject page does not render subject.progress',
    !/subject\?\.progress|subject\.progress/.test(subject));
check('the semester page does not render subject.progress',
    !/\.progress/.test(semester));

// FE-12 replaced the lecture placeholder with a real list. The assertion that
// used to look for "Lectures for this subject are not available yet" would now
// fail on correct code, so it is replaced by the stronger property: the page
// must get its lectures from the service rather than from the file.
check('the subject page loads lectures from the API',
    /from '\.\.\/\.\.\/\.\.\/services\/lectureApi'/.test(subject) && /getLectures/.test(subject));
check('the subject page still has an honest empty state',
    /No lectures for this subject yet/.test(subject));
check('the subject page does not fabricate a lecture when the list is empty',
    !/Intro to|Lecture 1|Sample lecture/i.test(subject));
check('the workspace says its assignments are unavailable',
    /not available yet/.test(workspace));

// The subject id had a real source all along — the route is /subject/:id.
check('the subject page takes its id from the route',
    /useParams\(\)/.test(subject) && /subjectId=\{\s*id\s*\}/.test(subject));

// ---------------------------------------------------------------------------
console.log('\n5. Nothing is exempt any more');

check('the allowlist is empty', Object.keys(ALLOWED).length === 0,
    Object.keys(ALLOWED).join(', '));
check('every allowlisted page still exists',
    Object.keys(ALLOWED).every((allowed) =>
        files.some((f) => f.replace(/\\/g, '/').replace('src/', '') === allowed)));
check('every allowlist entry names the debt item that owns it',
    Object.values(ALLOWED).every((item) => /^[A-Z]+-\d+$/.test(item)));
check('both pages FE-10 covered are in the scanned corpus',
    ['features/subject/pages/SubjectDetailsPage.jsx',
     'features/assignment/pages/AssignmentWorkspace.jsx']
        .every((page) => files.some((f) => f.replace(/\\/g, '/').replace('src/', '') === page)));

console.log('\n' + '='.repeat(60));
console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
process.exit(FAILS.length ? 1 : 0);
