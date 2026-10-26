/**
 * Verification suite for the frontend lint setup (technical debt FE-9).
 *
 * WHAT IT VALIDATES
 *   That `npm run lint` actually lints — that it loads its configuration, reads
 *   the source tree, and reports zero errors — rather than aborting on a
 *   configuration or version mismatch.
 *
 *   Before FE-9 it exited 2 without examining a single file. Three faults, only
 *   the first of which the register recorded:
 *
 *     1. `eslint.config.js` imports `eslint/config`, a subpath ESLint 8.57 does
 *        not export, so the run died while loading the config.
 *     2. It asked for `reactHooks.configs.flat.recommended`, a shape no released
 *        version of that plugin has.
 *     3. Nothing taught `no-unused-vars` about JSX, so once it did run it
 *        reported roughly sixty components referenced only in markup — `Routes`,
 *        `Link`, `Sidebar` — as unused imports. A run that is wrong about sixty
 *        files is not linting either.
 *
 * HOW IT IS ASSERTED
 *   Behaviourally, by running the real ESLint binary over the real source tree
 *   and reading its JSON report. Nothing here inspects the config file's text:
 *   a config that parses but reports nothing would fail the corpus checks below.
 *
 *   It is the one registered suite that shells out. That is deliberate — the
 *   defect being guarded is "the linter does not run", which cannot be observed
 *   without running it.
 *
 * WHAT IT DELIBERATELY DOES NOT COVER
 *   Which rules are enabled beyond the two invariants asserted in section 4.
 *   Rule selection is a standing decision, not a regression surface.
 *
 *   Warnings are allowed. `eslint .` exits 0 with warnings, and one is currently
 *   outstanding — an exhaustive-deps finding in `FlashcardDeck.jsx` that is a
 *   real code question rather than a lint-setup one. FE-9 was about making the
 *   linter work, not about resolving everything it finds.
 *
 * WHEN TO RUN IT
 *   After changing `eslint.config.js`, the lint script, or any lint-affecting
 *   dependency.
 *
 *   Run from the frontend directory:  node test_lint_runs.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

console.log('\nFE-9 - the frontend linter actually runs\n');

// ---------------------------------------------------------------------------
console.log('1. The declared dependencies match what the config imports');

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const dev = pkg.devDependencies || {};

// The register's stated defect: the config imported packages nobody declared.
for (const name of ['eslint', '@eslint/js', 'globals', 'eslint-plugin-react',
    'eslint-plugin-react-hooks', 'eslint-plugin-react-refresh']) {
    check(`${name} is declared`, Boolean(dev[name]), Object.keys(dev).join(', '));
}

const installed = (name) =>
    JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8')).version;

const eslintMajor = Number(installed('eslint').split('.')[0]);
check('the installed ESLint is 9 or newer, which is what the config is written for',
    eslintMajor >= 9, installed('eslint'));
check('@eslint/js matches the ESLint major',
    Number(installed('@eslint/js').split('.')[0]) === eslintMajor,
    `${installed('@eslint/js')} vs ${installed('eslint')}`);
check('the react-hooks plugin is v5 or newer, which exposes the flat config',
    Number(installed('eslint-plugin-react-hooks').split('.')[0]) >= 5,
    installed('eslint-plugin-react-hooks'));

// ---------------------------------------------------------------------------
console.log('\n2. The linter runs and reads the source tree');

let report;
let exitCode = 0;
try {
    report = JSON.parse(execFileSync('npx', ['eslint', '.', '-f', 'json'],
        { encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'ignore'] }));
} catch (error) {
    exitCode = error.status ?? 1;
    try {
        report = JSON.parse(error.stdout);
    } catch {
        report = null;
    }
}

check('eslint produced a report', Array.isArray(report), String(exitCode));
if (!Array.isArray(report)) {
    console.log('\nRESULT: 1 FAILED: eslint did not produce a report');
    process.exit(1);
}

check('it examined a real corpus', report.length >= 40, `${report.length} files`);
check('it examined the application source',
    report.some((f) => /src[\\/]features[\\/]/.test(f.filePath)));
check('it examined the config files',
    report.some((f) => /vite\.config\.js$/.test(f.filePath)));
check('it examined the verification suites',
    report.some((f) => /test_service_clients\.js$/.test(f.filePath)));

// ---------------------------------------------------------------------------
console.log('\n3. It reports no errors');

const errors = report.flatMap((f) =>
    f.messages.filter((m) => m.severity === 2)
        .map((m) => `${f.filePath.replace(/^.*frontend[\\/]/, '')}:${m.line} ${m.ruleId}`));

check('zero error-level findings', errors.length === 0, errors.slice(0, 5).join(' | '));
check('no file failed to parse',
    report.every((f) => !f.messages.some((m) => m.fatal)),
    report.filter((f) => f.messages.some((m) => m.fatal))
        .map((f) => f.filePath).join(', '));

// ---------------------------------------------------------------------------
console.log('\n4. The two invariants that made the run meaningless are held');

// JSX awareness. Without react/jsx-uses-vars every component used only in
// markup is reported unused — the sixty false positives FE-9 found.
// Comments are stripped first: this config carries a comment explaining why
// `jsx-uses-react` is *not* enabled, and an unstripped scan would find that
// comment and conclude the opposite. The TEST-5 trap, in a new file.
const stripComments = (source) => source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const config = stripComments(readFileSync('eslint.config.js', 'utf8'));
check('the config enables jsx-uses-vars', /'react\/jsx-uses-vars':\s*'error'/.test(config));
check('a JSX-only import is not reported as unused',
    !errors.some((e) => /AppRoutes|MainLayout/.test(e)));

// Node-context files were being linted as browser code, so `process` and
// `require` were undefined globals.
check('the config gives Node globals to config and test files',
    /files:\s*\['\*\.config\.js',\s*'test_\*\.js'\]/.test(config)
    && /globals\.node/.test(config));

// The classic runtime is not in use, so an unused React import is a real finding
// rather than something to be excused.
check('the comment stripper works, so the check below means something',
    !stripComments('// jsx-uses-react is not enabled').includes('jsx-uses-react'));
check('jsx-uses-react is not enabled, because the runtime is automatic',
    !/jsx-uses-react/.test(config));
check('no rule was disabled to make the run pass',
    !/'off'/.test(config) && !/eslint-disable/.test(config));

// ---------------------------------------------------------------------------
console.log('\n5. Anti-vacuity');

// If the report were empty, "zero errors" would pass for the wrong reason.
const totalMessages = report.reduce((n, f) => n + f.messages.length, 0);
check('the linter is capable of reporting something', totalMessages >= 1,
    `${totalMessages} messages`);
check('the corpus includes files with real content',
    report.some((f) => /SubjectDetailsPage\.jsx$/.test(f.filePath)));

// The lint script must be the thing being asserted, not a bare binary call.
check('package.json still defines the lint script', pkg.scripts?.lint === 'eslint .',
    pkg.scripts?.lint);

console.log('\n' + '='.repeat(60));
console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
process.exit(FAILS.length ? 1 : 0);
