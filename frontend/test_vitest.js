/**
 * Verification suite for the frontend components and routes (technical debt TEST-2).
 *
 * This acts as a bridge between the central test runner (`node tests/run.mjs`)
 * and the Vitest suite.
 */

import { execFileSync } from 'node:child_process';

console.log('\nTEST-2 - frontend components and protected routes\n');

try {
    const output = execFileSync('npm', ['run', 'test:run'], { encoding: 'utf8', shell: true });
    // Vitest doesn't output "PASS" in exactly the way the runner looks for it.
    // The runner looks for `  PASS  ` but it relies entirely on the exit code
    // of this process for pass/fail logic.
    // We will just print the output.
    console.log(output);
    console.log('  PASS  vitest ran successfully');
    process.exit(0);
} catch (error) {
    console.log(error.stdout || '');
    console.log(error.stderr || '');
    console.log('  FAIL  vitest reported a failure');
    process.exit(1);
}
