/**
 * Regression test runner (technical debt TEST-1).
 *
 * WHAT IT DOES
 *   Discovers, schedules and aggregates the asserting verification suites
 *   listed in registry.mjs. Before it existed, a developer had to know nine
 *   filenames and run each by hand from the right directory, so the security
 *   properties closed by SEC-1, SEC-2, SEC-3, SEC-6, BE-4 and AI-4 were
 *   guarded only if someone remembered to invoke the guard.
 *
 * WHAT IT DELIBERATELY DOES NOT DO
 *   It does not assert anything itself, and it does not reimplement any part of
 *   a suite. Each suite is executed as its own process, exactly as it is
 *   documented to be run by hand, and its EXIT CODE is authoritative. The
 *   PASS/FAIL counts in the summary are read back out of the suite's own output
 *   for reporting only — a suite that crashes before printing a single line is
 *   still a failure, because its exit code says so.
 *
 *   This is what keeps the runner and the suites independent: the suites remain
 *   standalone and individually runnable, and this file holds no knowledge of
 *   what any of them check.
 *
 * USAGE
 *   node tests/run.mjs                 run every suite whose requirements are met
 *   node tests/run.mjs --list          show the registry without running anything
 *   node tests/run.mjs --group backend run one group
 *   node tests/run.mjs --only upload   run suites whose file or item matches
 *   node tests/run.mjs --verbose       stream each suite's full output live
 *   node tests/run.mjs --strict        treat a SKIP as a failure
 *
 * ENVIRONMENT
 *   STUDYMATE_PYTHON   path to the interpreter for the ai-service group,
 *                      overriding the search below. Set this in CI to pin one.
 *   NO_COLOR           disable colour.
 *
 * EXIT CODES
 *   0  every suite that ran passed
 *   1  at least one suite failed (or was skipped under --strict)
 *   2  the runner itself could not proceed — bad arguments, empty selection
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { GROUPS, DEFAULT_TIMEOUT_MS } from './registry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// --- Presentation ------------------------------------------------------------

const useColour = !process.env.NO_COLOR && process.stdout.isTTY;
const paint = (code, s) => (useColour ? `\x1b[${code}m${s}\x1b[0m` : s);
const green = (s) => paint('32', s);
const red = (s) => paint('31', s);
const yellow = (s) => paint('33', s);
const dim = (s) => paint('2', s);
const bold = (s) => paint('1', s);

const RULE = '='.repeat(72);
const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`;

const BADGE = {
    pass: green('PASS'),
    fail: red('FAIL'),
    skip: yellow('SKIP')
};

// --- Arguments ---------------------------------------------------------------

const parseArgs = (argv) => {
    const opts = { list: false, verbose: false, strict: false, group: null, only: null };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        switch (arg) {
            case '--list': opts.list = true; break;
            case '--verbose': case '-v': opts.verbose = true; break;
            case '--strict': opts.strict = true; break;
            case '--group': opts.group = argv[++i]; break;
            case '--only': opts.only = argv[++i]; break;
            case '--help': case '-h': opts.help = true; break;
            default:
                console.error(`Unknown argument: ${arg}`);
                console.error('Try: node tests/run.mjs --help');
                process.exit(2);
        }
    }
    if ((opts.group !== null && !opts.group) || (opts.only !== null && !opts.only)) {
        console.error('--group and --only each require a value.');
        process.exit(2);
    }
    return opts;
};

const usage = () => {
    console.log(`
StudyMate AI regression runner

  node tests/run.mjs [options]

  --list             show the registry without running anything
  --group <name>     run one group (${GROUPS.map(g => g.name).join(', ')})
  --only <pattern>   run suites whose filename or debt item contains <pattern>
  --verbose, -v      stream each suite's full output as it runs
  --strict           treat a skipped suite as a failure
  --help, -h         this message

Exit codes: 0 all passed, 1 a suite failed, 2 the runner could not proceed.
`);
};

// --- Requirements ------------------------------------------------------------
//
// Resolved once per run and memoized, so eight suites sharing a requirement
// probe for it once. Each returns { ok } or { ok: false, reason, remedy }.

const resolved = new Map();

const commandWorks = (cmd, args) => {
    try {
        return spawnSync(cmd, args, { stdio: 'pipe', timeout: 15_000 }).status === 0;
    } catch {
        return false;
    }
};

// A candidate naming a directory is checked on disk first; a bare command name
// is left to the OS to resolve. Both separators are recognised, because a
// Windows user overriding this will typically type forward slashes.
const looksLikePath = (candidate) => /[\\/]/.test(candidate);

/** Interpreter search: the service's own virtual environment first, then
 *  whatever is on the path. The venv is preferred because the path interpreter
 *  is frequently a different Python without the packages installed. */
const findPython = () => {
    const candidates = [
        path.join(ROOT, 'ai-service', '.venv', 'Scripts', 'python.exe'),
        path.join(ROOT, 'ai-service', '.venv', 'bin', 'python'),
        'python3',
        'python'
    ];
    for (const candidate of candidates) {
        if (looksLikePath(candidate) && !existsSync(candidate)) continue;
        if (commandWorks(candidate, ['--version'])) return candidate;
    }
    return null;
};

const REQUIREMENTS = {
    'backend-dependencies': () =>
        existsSync(path.join(ROOT, 'backend', 'node_modules'))
            ? { ok: true }
            : {
                ok: false,
                reason: 'backend/node_modules is absent',
                remedy: 'run `npm install` in backend/'
            },

    'frontend-dependencies': () =>
        existsSync(path.join(ROOT, 'frontend', 'node_modules'))
            ? { ok: true }
            : {
                ok: false,
                reason: 'frontend/node_modules is absent',
                remedy: 'run `npm install` in frontend/'
            },

    git: () =>
        commandWorks('git', ['--version'])
            ? { ok: true }
            : {
                ok: false,
                reason: 'git is not on the path',
                remedy: 'install git — the suite asks git\'s own ignore matcher'
            },

    // DEP-12's end-to-end group needs the deployment actually up. It asks the
    // gateway rather than asking Docker: what the suite needs is a reachable
    // API, and a stack started some other way is just as good.
    'stack-running': () => {
        const base = (process.env.E2E_BASE_URL || 'http://localhost:5000').replace(/\/+$/, '');
        const probe = spawnSync(process.execPath, ['-e',
            `fetch('${base}/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))`],
            { timeout: 15000 });
        return probe.status === 0
            ? { ok: true }
            : {
                ok: false,
                reason: `no gateway answering at ${base}/health`,
                remedy: 'start the stack: `docker compose up -d` (see DEPLOYMENT.md)'
            };
    },

    // DEP-5's suite reads the RESOLVED compose configuration, which only the
    // docker CLI can produce. The CLI alone is enough — `docker compose config`
    // parses and validates locally and never contacts the daemon, so this stays
    // true to the rule that no suite requires running infrastructure.
    docker: () =>
        commandWorks('docker', ['compose', 'version'])
            ? { ok: true }
            : {
                ok: false,
                reason: 'the docker CLI with Compose v2 is not on the path',
                remedy: 'install Docker — the suite reads `docker compose config`'
            },

    python: () => {
        // An explicitly pinned interpreter is authoritative. Falling back to a
        // different one would run the suites against an environment nobody
        // asked for and report it as though the pin had been honoured.
        const pinned = process.env.STUDYMATE_PYTHON;
        if (pinned) {
            if (looksLikePath(pinned) && !existsSync(pinned)) {
                return {
                    ok: false,
                    reason: `STUDYMATE_PYTHON points at nothing: ${pinned}`,
                    remedy: 'correct STUDYMATE_PYTHON, or unset it to search for an interpreter'
                };
            }
            if (!commandWorks(pinned, ['--version'])) {
                return {
                    ok: false,
                    reason: `STUDYMATE_PYTHON is not a working interpreter: ${pinned}`,
                    remedy: 'correct STUDYMATE_PYTHON, or unset it to search for an interpreter'
                };
            }
            return { ok: true, value: pinned };
        }

        const interpreter = findPython();
        return interpreter
            ? { ok: true, value: interpreter }
            : {
                ok: false,
                reason: 'no Python interpreter found',
                remedy: 'create ai-service/.venv, or set STUDYMATE_PYTHON'
            };
    },

    'python-imports': () => {
        const python = requirement('python');
        if (!python.ok) {
            return { ok: false, reason: 'no Python interpreter', remedy: python.remedy };
        }
        // Import the module the suites import. This is the honest probe: it
        // fails exactly when the suites would fail on an import error.
        const probe = spawnSync(python.value, ['-c', 'import app.api.chat'], {
            cwd: path.join(ROOT, 'ai-service'),
            stdio: 'pipe',
            timeout: 300_000
        });
        if (probe.status === 0) return { ok: true };
        const stderr = (probe.stderr?.toString() || '').trim().split(/\r?\n/).pop() || 'import failed';
        return {
            ok: false,
            reason: `AI service imports unavailable — ${stderr}`,
            remedy: 'install the AI service dependencies: pip install -r ai-service/requirements.txt'
        };
    }
};

const requirement = (name) => {
    if (!resolved.has(name)) {
        const check = REQUIREMENTS[name];
        if (!check) throw new Error(`registry names an unknown requirement: ${name}`);
        resolved.set(name, check());
    }
    return resolved.get(name);
};

/** The first unmet requirement for a suite, or null when all are met. */
const firstUnmet = (group, suite) => {
    for (const name of [...(group.requirements || []), ...(suite.requirements || [])]) {
        const result = requirement(name);
        if (!result.ok) return result;
    }
    return null;
};

// --- Execution ---------------------------------------------------------------

const commandFor = (group, suite) => {
    if (group.runtime === 'node') return { cmd: process.execPath, args: [suite.file] };
    if (group.runtime === 'python') return { cmd: requirement('python').value, args: [suite.file] };
    throw new Error(`registry names an unknown runtime: ${group.runtime}`);
};

const runSuite = (group, suite, opts) => new Promise((resolve) => {
    const { cmd, args } = commandFor(group, suite);
    const timeoutMs = suite.timeoutMs ?? group.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const started = Date.now();

    const child = spawn(cmd, args, {
        cwd: path.join(ROOT, group.cwd),
        stdio: ['ignore', 'pipe', 'pipe']
    });

    let output = '';
    let timedOut = false;

    const timer = setTimeout(() => {
        timedOut = true;
        child.kill('SIGKILL');
    }, timeoutMs);

    const collect = (buf) => {
        const text = buf.toString();
        output += text;
        if (opts.verbose) process.stdout.write(text);
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);

    const finish = (code, spawnError) => {
        clearTimeout(timer);
        const durationMs = Date.now() - started;

        // Read the suites' own reporting format back for the summary. This is
        // presentation only — `code` decides pass or fail.
        const passed = (output.match(/^ {2}PASS {2}/gm) || []).length;
        const failed = (output.match(/^ {2}FAIL {2}/gm) || []).length;

        let note = null;
        if (spawnError) note = `could not start: ${spawnError.message}`;
        else if (timedOut) note = `timed out after ${seconds(timeoutMs)}`;
        else if (code !== 0 && failed === 0) note = `exited ${code} without reporting a failure`;

        resolve({
            group, suite, output, durationMs, passed, failed, note,
            status: code === 0 && !spawnError && !timedOut ? 'pass' : 'fail'
        });
    };

    child.on('error', (err) => finish(null, err));
    child.on('close', (code) => finish(code, null));
});

// --- Reporting ---------------------------------------------------------------

const suiteLine = (result) => {
    const { suite, status } = result;
    const name = suite.file.padEnd(32);
    const item = `[${suite.item}]`.padEnd(14);

    if (status === 'skip') {
        return `  ${BADGE.skip}  ${name}${item}${dim(result.reason)}`;
    }
    const counts = result.failed > 0
        ? `${result.passed} passed, ${red(`${result.failed} failed`)}`
        : `${result.passed} assertions`;
    return `  ${BADGE[status]}  ${name}${item}${counts}  ${dim(seconds(result.durationMs))}`;
};

const report = (results, opts, totalMs) => {
    const failures = results.filter(r => r.status === 'fail');

    if (failures.length && !opts.verbose) {
        console.log(`\n${RULE}\n${bold(' FAILURE DETAIL')}\n${RULE}`);
        for (const result of failures) {
            console.log(`\n${red('---')} ${bold(result.suite.file)} ${dim(`(${result.group.cwd})`)} ${red('---')}`);
            if (result.note) console.log(red(`  ${result.note}`));
            const lines = result.output.split(/\r?\n/);
            const relevant = lines.filter(l => /^ {2}FAIL {2}/.test(l));
            // Show the failing assertions when the suite reported some, and the
            // tail of the output when it died before it could.
            if (relevant.length) relevant.forEach(l => console.log(red(l)));
            else lines.slice(-25).forEach(l => console.log(dim(l)));
        }
    }

    console.log(`\n${RULE}\n${bold(' REGRESSION SUMMARY')}\n${RULE}`);
    let currentGroup = null;
    for (const result of results) {
        if (result.group !== currentGroup) {
            currentGroup = result.group;
            console.log(`\n ${bold(currentGroup.label)}  ${dim(currentGroup.cwd + '/')}`);
        }
        console.log(suiteLine(result));
    }

    const passed = results.filter(r => r.status === 'pass').length;
    const failed = failures.length;
    const skipped = results.filter(r => r.status === 'skip').length;
    const assertions = results.reduce((sum, r) => sum + (r.passed || 0), 0);

    const parts = [`${passed} passed`];
    if (failed) parts.push(red(`${failed} failed`));
    if (skipped) parts.push(yellow(`${skipped} skipped`));

    console.log(`\n${RULE}`);
    console.log(` ${results.length} suites: ${parts.join(', ')}`);
    console.log(dim(` ${assertions} assertions in ${seconds(totalMs)}`));

    const strictFail = opts.strict && skipped > 0;
    if (failed) {
        console.log(` ${red(bold('REGRESSION — a guarded defect has returned.'))}`);
    } else if (strictFail) {
        console.log(` ${yellow(bold('INCOMPLETE — suites were skipped and --strict is set.'))}`);
    } else if (skipped) {
        console.log(` ${green(bold('PASSED'))} ${dim(`— ${skipped} skipped, see reasons above`)}`);
    } else {
        console.log(` ${green(bold('PASSED'))}`);
    }
    console.log(`${RULE}\n`);

    return failed > 0 || strictFail ? 1 : 0;
};

// --- Entry point -------------------------------------------------------------

const main = async () => {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) { usage(); return 0; }

    const matches = (group, suite) => {
        // An opt-in group runs only when asked for by name. `DEP-12` added the
        // first one: its suites need a deployed stack, and the defining
        // property of a plain `node tests/run.mjs` is that it needs nothing
        // running. Skipping them would report them as skipped every single run,
        // which trains people to ignore skips; excluding them says nothing at
        // all until someone asks.
        if (group.optIn && opts.group !== group.name) return false;
        if (opts.group && group.name !== opts.group) return false;
        if (opts.only) {
            const needle = opts.only.toLowerCase();
            return suite.file.toLowerCase().includes(needle)
                || suite.item.toLowerCase().includes(needle);
        }
        return true;
    };

    const selected = GROUPS.flatMap(group =>
        group.suites.filter(suite => matches(group, suite)).map(suite => ({ group, suite })));

    if (!selected.length) {
        console.error('No suites matched that selection. Try --list.');
        return 2;
    }

    if (opts.list) {
        for (const group of GROUPS) {
            console.log(`\n ${bold(group.label)}  ${dim(group.cwd + '/')}`);
            for (const suite of group.suites) {
                console.log(`   ${suite.file.padEnd(32)}${`[${suite.item}]`.padEnd(14)}${dim(suite.guards)}`);
            }
        }
        console.log(`\n ${selected.length} of ${GROUPS.reduce((n, g) => n + g.suites.length, 0)} suites selected.\n`);
        return 0;
    }

    console.log(`\n${RULE}\n${bold(' StudyMate AI — regression suites')}  ${dim(`(${selected.length} selected)`)}\n${RULE}`);

    const results = [];
    const startedAll = Date.now();
    let currentGroup = null;

    for (const { group, suite } of selected) {
        if (group !== currentGroup) {
            currentGroup = group;
            console.log(`\n ${bold(group.label)}`);
        }

        const unmet = firstUnmet(group, suite);
        if (unmet) {
            const result = {
                group, suite, status: 'skip', reason: unmet.reason,
                remedy: unmet.remedy, passed: 0, failed: 0, durationMs: 0
            };
            results.push(result);
            console.log(suiteLine(result));
            if (unmet.remedy) console.log(dim(`          ${unmet.remedy}`));
            continue;
        }

        // Carriage-return progress only where it can actually be overwritten.
        // Piped or redirected, \r does not clear the line and every suite would
        // be reported twice.
        if (process.stdout.isTTY && !opts.verbose) {
            process.stdout.write(`  ${dim('....')}  ${suite.file}\r`);
        }
        const result = await runSuite(group, suite, opts);
        results.push(result);
        if (opts.verbose) console.log('');
        console.log(suiteLine(result));
        if (result.note) console.log(red(`          ${result.note}`));
    }

    return report(results, opts, Date.now() - startedAll);
};

main().then(
    (code) => process.exit(code),
    (err) => {
        console.error(`\nThe runner failed to complete: ${err.stack || err.message}`);
        process.exit(2);
    }
);
