/**
 * Verification suite for repository secret hygiene (technical debt SEC-6).
 *
 * WHAT IT VALIDATES
 *   That initializing version control cannot commit a secret.
 *
 *   Before SEC-6 the only ignore file in the project was frontend/.gitignore,
 *   which covers the frontend alone. A `git init` at the root would have
 *   committed, permanently and in the first commit: backend/.env (session
 *   signing secrets, Google OAuth credentials, the Google token encryption key,
 *   the AI service token), ai-service/.env (the matching service token), every
 *   uploaded document, the local MongoDB data directory, and both dependency
 *   trees.
 *
 *   Separately, .env.example shipped the literal strings "supersecret" and
 *   "superrefreshsecret" as the session signing secrets, so an instance started
 *   from the template unmodified signed every session with a publicly known
 *   value.
 *
 *   This suite proves both are closed, and that no secret has leaked into a
 *   file that would be tracked.
 *
 * HOW THE IGNORE RULES ARE CHECKED
 *   Not by re-implementing gitignore matching, which would prove only that this
 *   file agrees with itself. A throwaway repository is created in the system
 *   temp directory, the project's root .gitignore is copied into it, the paths
 *   under test are created as empty files, and `git check-ignore` is asked.
 *   That is git's own matcher, so a rule that does not work here does not work
 *   in the real repository either.
 *
 *   The throwaway repository is deleted afterwards. THE PROJECT IS NEVER
 *   INITIALIZED — that is DEP-1, and it must happen only after this suite passes.
 *
 * WHICH PUBLIC APIS IT PROTECTS
 *   .gitignore                 -> every rule below
 *   backend/.env.example       -> template completeness, no usable secrets
 *   backend/uploads/.gitkeep   -> multer's destination surviving a clone
 *
 * WHEN TO RUN IT
 *   Before initializing version control, and after any change to .gitignore, to
 *   either .env.example, or to how configuration is stored. Needs no
 *   infrastructure. Requires git on the path for the ignore-rule section.
 *
 *   Run from the backend directory:  node test_secret_hygiene.js
 *   Exits 0 when everything passes, 1 otherwise.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const BACKEND = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(BACKEND, '..');
const FAILS = [];

const check = (name, cond, extra = '') => {
    console.log((cond ? '  PASS  ' : '  FAIL  ') + name + (!cond && extra ? `  [${extra}]` : ''));
    if (!cond) FAILS.push(name);
};

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

// --- Paths that must never be committed, and paths that must always be -------

const MUST_IGNORE = [
    'backend/.env',
    'ai-service/.env',
    '.env',
    'backend/uploads/lecture_1781796889301.pdf',
    'backend/uploads/1717000000-123456789.mp4',
    'uploads/stray.pdf',
    'node_modules/express/index.js',
    'backend/node_modules/express/index.js',
    'frontend/node_modules/react/index.js',
    'ai-service/.venv/Scripts/python.exe',
    'ai-service/venv/bin/python',
    'ai-service/app/__pycache__/main.cpython-311.pyc',
    'frontend/dist/index.html',
    'frontend/dist/assets/app-abc123.js',
    'data/db/collection-0.wt',
    'docker.out',
    'docker.err',
    'backend/server.log',
    'logs/app.log',
    '.claude/settings.local.json',
    '.vscode/settings.json',
    '.idea/workspace.xml',
    'certs/server.pem',
    'certs/server.key',
    'credentials.json',
    'service-account-key.json',
    '.DS_Store',
    'Thumbs.db',
    'scratch.tmp',
    'src/app.js.bak',
    'sample_video.mp4',
    'speech.wav',
    'results.json',
    'payload_retrieval.json',
    'qdrant_query_specific.json'
];

const MUST_TRACK = [
    'backend/.env.example',
    'backend/src/app.js',
    'backend/src/routes/uploads.routes.js',
    'backend/uploads/.gitkeep',
    'backend/package.json',
    'backend/test_secret_hygiene.js',
    'ai-service/app/main.py',
    'ai-service/requirements.txt',
    'frontend/src/App.jsx',
    'frontend/package.json',
    'docs/project-memory/master-project-context.md',
    '.claude/settings.json',
    '.gitignore',
    // Verification scripts and their fixtures are the project's only testing today.
    'run_e2e_verification.py',
    'check_qdrant.py',
    'gen_speech.ps1',
    'test_lecture_real.pdf'
];

const gitIgnoreCheck = () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sec6-'));
    try {
        execFileSync('git', ['init', '-q', tmp], { stdio: 'pipe' });

        for (const rel of [...MUST_IGNORE, ...MUST_TRACK]) {
            const full = path.join(tmp, rel);
            fs.mkdirSync(path.dirname(full), { recursive: true });
            fs.writeFileSync(full, '');
        }

        // Copied AFTER the placeholders, not before: '.gitignore' is itself one
        // of the paths under test, so creating the placeholders second would
        // blank the very file being tested and every rule would report as
        // absent while every MUST_TRACK assertion passed vacuously.
        fs.copyFileSync(path.join(ROOT, '.gitignore'), path.join(tmp, '.gitignore'));

        // check-ignore exits 0 for ignored paths, 1 for non-ignored. Ask once per
        // path so one answer cannot be mistaken for another.
        const ignored = new Set();
        for (const rel of [...MUST_IGNORE, ...MUST_TRACK]) {
            try {
                execFileSync('git', ['check-ignore', '-q', '--', rel], { cwd: tmp, stdio: 'pipe' });
                ignored.add(rel);
            } catch { /* exit 1 => not ignored */ }
        }
        return ignored;
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
};

const main = () => {
    console.log('\n== The ignore file exists at the repository root ==');
    check('a root .gitignore exists', exists('.gitignore'),
        'git init would commit everything');
    check('the project is still NOT a git repository', !exists('.git'),
        'DEP-1 was started before this suite passed');

    let gitAvailable = true;
    try {
        execFileSync('git', ['--version'], { stdio: 'pipe' });
    } catch {
        gitAvailable = false;
    }

    if (!gitAvailable) {
        check('git is available to verify the ignore rules', false,
            'cannot prove the rules work without git');
    } else {
        const ignored = gitIgnoreCheck();

        console.log('\n== Secrets would not be committed ==');
        for (const p of ['backend/.env', 'ai-service/.env', '.env',
            'credentials.json', 'service-account-key.json', 'certs/server.key', 'certs/server.pem']) {
            check(`${p} is ignored`, ignored.has(p), 'it would be committed');
        }

        console.log('\n== Uploaded material would not be committed ==');
        for (const p of ['backend/uploads/lecture_1781796889301.pdf',
            'backend/uploads/1717000000-123456789.mp4', 'uploads/stray.pdf']) {
            check(`${p} is ignored`, ignored.has(p));
        }

        console.log('\n== Dependencies, build output and local data ==');
        for (const p of ['node_modules/express/index.js', 'backend/node_modules/express/index.js',
            'frontend/node_modules/react/index.js', 'ai-service/.venv/Scripts/python.exe',
            'ai-service/venv/bin/python', 'ai-service/app/__pycache__/main.cpython-311.pyc',
            'frontend/dist/index.html', 'frontend/dist/assets/app-abc123.js',
            'data/db/collection-0.wt']) {
            check(`${p} is ignored`, ignored.has(p));
        }

        console.log('\n== Logs, editor state and temporary files ==');
        for (const p of ['docker.out', 'docker.err', 'backend/server.log', 'logs/app.log',
            '.claude/settings.local.json', '.vscode/settings.json', '.idea/workspace.xml',
            '.DS_Store', 'Thumbs.db', 'scratch.tmp', 'src/app.js.bak',
            'sample_video.mp4', 'speech.wav', 'results.json',
            'payload_retrieval.json', 'qdrant_query_specific.json']) {
            check(`${p} is ignored`, ignored.has(p));
        }

        console.log('\n== Source and templates are still tracked ==');
        for (const p of MUST_TRACK) {
            check(`${p} is NOT ignored`, !ignored.has(p),
                'an ignore rule is too broad and would hide source');
        }
    }

    console.log('\n== backend/uploads survives a fresh clone ==');
    check('backend/uploads/.gitkeep exists', exists('backend/uploads/.gitkeep'),
        'multer diskStorage does not create its destination; video upload would fail');
    const ignoreSource = read('.gitignore');
    check('the .gitkeep is negated after the directory is ignored',
        ignoreSource.indexOf('backend/uploads/*') < ignoreSource.indexOf('!backend/uploads/.gitkeep')
        && ignoreSource.includes('!backend/uploads/.gitkeep'));

    console.log('\n== The template ships no usable secret ==');
    const template = read('backend/.env.example');
    check('JWT_SECRET is empty in the template', /^JWT_SECRET=\s*$/m.test(template),
        'the template ships a signing secret');
    check('JWT_REFRESH_SECRET is empty in the template', /^JWT_REFRESH_SECRET=\s*$/m.test(template),
        'the template ships a signing secret');
    // Assigned values, not bare mentions — the comment above them names both
    // literals deliberately so a reader knows what was removed and why.
    check('nothing assigns the old literal "supersecret"',
        !/^\s*JWT_SECRET\s*=\s*supersecret\s*$/m.test(template));
    check('nothing assigns the old literal "superrefreshsecret"',
        !/^\s*JWT_REFRESH_SECRET\s*=\s*superrefreshsecret\s*$/m.test(template));
    check('AI_SERVICE_TOKEN is empty in the template', /^AI_SERVICE_TOKEN=\s*$/m.test(template),
        'the template ships the service token');
    check('the template still explains how to generate the secrets',
        /randomBytes\(32\)/.test(template), 'the template lost its instructions');

    console.log('\n== The template is still a complete template ==');
    const keysOf = (s) => new Set((s.match(/^[A-Z][A-Z0-9_]*=/gm) || []).map(k => k.slice(0, -1)));
    const templateKeys = keysOf(template);
    for (const required of ['PORT', 'NODE_ENV', 'MONGO_URI', 'JWT_SECRET', 'JWT_REFRESH_SECRET',
        'AI_SERVICE_URL', 'AI_SERVICE_TOKEN', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET',
        'GOOGLE_REDIRECT_URI', 'GOOGLE_OAUTH_STATE_SECRET', 'CLASSROOM_TOKEN_ENCRYPTION_KEY',
        'FRONTEND_URL']) {
        check(`the template documents ${required}`, templateKeys.has(required));
    }

    if (exists('backend/.env')) {
        const live = keysOf(read('backend/.env'));
        const undocumented = [...live].filter(k => !templateKeys.has(k));
        check('every key in the live .env is documented in the template',
            undocumented.length === 0, undocumented.join(', '));
    }

    console.log('\n== No secret has leaked into a file that would be tracked ==');
    // The live values, read from the files that are allowed to hold them, then
    // searched for everywhere else. This is what caught the SEC-2 service token
    // sitting in .claude/settings.json.
    const liveSecrets = [];
    for (const envFile of ['backend/.env', 'ai-service/.env']) {
        if (!exists(envFile)) continue;
        // split on \r?\n, not \n: JavaScript treats \r as a line terminator, so
        // a trailing \r is not matched by '.' and every CRLF line would fail to
        // parse — leaving nothing to scan for and passing vacuously. The
        // "at least one live secret was found" assertion above exists to catch
        // exactly that, and did.
        for (const line of read(envFile).split(/\r?\n/)) {
            const m = line.match(/^[A-Z][A-Z0-9_]*=(.+)$/);
            if (!m) continue;
            const value = m[1].trim();
            // Only values long enough to be a real credential, and not obvious
            // placeholders or non-secret configuration.
            if (value.length >= 20 && !/^(https?:|mongodb:|redis:|\.\/)/.test(value)) {
                liveSecrets.push(value);
            }
        }
    }
    // The two services share one token by design, so the same value is collected
    // twice; de-duplicate so a single leak is reported once.
    const uniqueSecrets = [...new Set(liveSecrets)];
    check('at least one live secret was found to search for', uniqueSecrets.length > 0,
        'the scan would pass vacuously');

    const ALLOWED = new Set([
        path.join(ROOT, 'backend', '.env'),
        path.join(ROOT, 'ai-service', '.env')
    ]);
    const SKIP_DIRS = new Set(['node_modules', '.venv', 'venv', '__pycache__', 'dist', 'data', '.git']);

    const leaks = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (!SKIP_DIRS.has(entry.name)) walk(full);
                continue;
            }
            if (ALLOWED.has(full)) continue;
            let content;
            try {
                if (fs.statSync(full).size > 2_000_000) continue;
                content = fs.readFileSync(full, 'utf8');
            } catch { continue; }
            for (const secret of uniqueSecrets) {
                if (content.includes(secret)) leaks.push(path.relative(ROOT, full));
            }
        }
    };
    walk(ROOT);

    check('no live secret appears outside backend/.env and ai-service/.env',
        leaks.length === 0, leaks.join(', '));

    console.log('\n== Documentation exposes no live credential ==');
    const docLeaks = leaks.filter(f => f.replace(/\\/g, '/').startsWith('docs/'));
    check('no live secret appears anywhere under docs/', docLeaks.length === 0, docLeaks.join(', '));
    check('.claude/settings.json holds no credential-shaped literal',
        !/[0-9a-f]{32,}/.test(read('.claude/settings.json')),
        'a secret is embedded in a shared settings file');

    console.log('\n' + '='.repeat(60));
    console.log(`RESULT: ${FAILS.length === 0 ? 'ALL PASSED' : `${FAILS.length} FAILED: ${FAILS.join(', ')}`}`);
    process.exit(FAILS.length ? 1 : 0);
};

main();
