/**
 * Runs every tools/test-*.mjs regression script and summarises the result.
 *
 * Each test file is a standalone Node script that sets a non-zero exit code on
 * failure, so this runner just executes them in turn and aggregates. Output is
 * captured per file and only printed in full when that file fails, which keeps
 * a passing run to one line per file.
 *
 * Every file is capped at 180s. A file that legitimately needs longer declares
 * its own cap near the top (`// test-timeout: 240000`, in milliseconds) rather
 * than raising the cap for every other test.
 *
 * Run: npm test   (or: node tools/run-tests.mjs)
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = join(ROOT, 'tools');

const files = readdirSync(TOOLS)
  .filter((name) => /^test-.*\.mjs$/.test(name))
  .sort();

if (files.length === 0) {
  console.error('No tools/test-*.mjs files found.');
  process.exit(1);
}

const failures = [];
let checks = 0;

const DEFAULT_TIMEOUT_MS = 180000;

/** The cap this file declares in its header, or the default. */
function timeoutFor(name) {
  const head = readFileSync(join(TOOLS, name), 'utf8').slice(0, 2048);
  const match = head.match(/^\/\/\s*test-timeout:\s*(\d+)/m);
  return match ? Number(match[1]) : DEFAULT_TIMEOUT_MS;
}

for (const name of files) {
  const started = Date.now();
  const timeout = timeoutFor(name);
  const result = spawnSync(process.execPath, [join(TOOLS, name)], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout
  });
  const output = `${result.stdout || ''}${result.stderr || ''}`;
  const passed = (output.match(/^PASS /gm) || []).length;
  const failed = (output.match(/^FAIL /gm) || []).length;
  checks += passed;
  const ms = Date.now() - started;

  if (result.status === 0) {
    console.log(`PASS  ${name}  (${passed} checks, ${ms} ms)`);
  } else {
    const reason =
      result.error && result.error.code === 'ETIMEDOUT'
        ? `timed out after ${timeout / 1000}s`
        : `exit ${result.status === null ? 'signal ' + result.signal : result.status}`;
    console.log(`FAIL  ${name}  (${passed} passed, ${failed} failed, ${ms} ms) — ${reason}`);
    if (output.trim()) {
      console.log(
        output
          .trim()
          .split('\n')
          .map((line) => `      ${line}`)
          .join('\n')
      );
    }
    failures.push(name);
  }
}

console.log('');
if (failures.length === 0) {
  console.log(`${files.length} test files passed, ${checks} checks total.`);
} else {
  console.log(`${files.length - failures.length}/${files.length} test files passed, ${checks} checks total.`);
  console.log(`Failed: ${failures.join(', ')}`);
  process.exitCode = 1;
}
