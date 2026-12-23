/**
 * Runs every tools/test-*.mjs regression script and summarises the result.
 *
 * Each test file is a standalone Node script that sets a non-zero exit code on
 * failure, so this runner executes them in a pool of parallel Node workers and
 * aggregates the results. Output is captured per file and only printed in full
 * when that file fails, which keeps a passing run to one line per file.
 *
 * Tests run in separate processes with their own temp folders and random local
 * ports, so several can run at once. The pool uses up to 4 workers by default
 * (capped by the CPU count); set FFM_TEST_WORKERS to override it. Larger test
 * files start first so the slow browser checks do not start at the end.
 *
 * Every file is capped at 180s. A file that legitimately needs longer declares
 * its own cap near the top (`// test-timeout: 240000`, in milliseconds) rather
 * than raising the cap for every other test.
 *
 * Run: npm test   (or: node tools/run-tests.mjs)
 */
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { availableParallelism, cpus } from 'node:os';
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

const DEFAULT_TIMEOUT_MS = 180000;

/** The cap this file declares in its header, or the default. */
function timeoutFor(name) {
  const head = readFileSync(join(TOOLS, name), 'utf8').slice(0, 2048);
  const match = head.match(/^\/\/\s*test-timeout:\s*(\d+)/m);
  return match ? Number(match[1]) : DEFAULT_TIMEOUT_MS;
}

/** Requested worker count, or up to 4 workers (capped by available CPUs). */
function resolveWorkers() {
  const cpuCount = availableParallelism ? availableParallelism() : cpus().length;
  const requested = Number(process.env.FFM_TEST_WORKERS);
  const chosen = Number.isInteger(requested) && requested > 0
    ? requested
    : Math.max(1, Math.min(4, cpuCount || 1));
  return Math.max(1, Math.min(chosen, files.length));
}

// Start larger files first so slow browser tests overlap with the small ones.
const queue = files
  .map((name) => ({ name, size: statSync(join(TOOLS, name)).size }))
  .sort((a, b) => b.size - a.size || a.name.localeCompare(b.name))
  .map((entry) => entry.name);

const workerCount = resolveWorkers();
const failures = [];
let checks = 0;
const suiteStarted = Date.now();

function runTest(name) {
  return new Promise((resolve) => {
    const started = Date.now();
    const timeout = timeoutFor(name);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const child = spawn(process.execPath, [join(TOOLS, name)], {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const finish = (status, signal, error = null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (timedOut) {
        // Release pipes a killed test may have left open in a child process.
        child.stdout.destroy();
        child.stderr.destroy();
      }
      resolve({
        name,
        status,
        signal,
        error,
        timedOut,
        timeout,
        ms: Date.now() - started,
        output: `${stdout}${stderr}`
      });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
      // If the process already exited, its pipes may still be held open.
      if (child.exitCode !== null || child.signalCode !== null) {
        finish(child.exitCode, child.signalCode);
      }
    }, timeout);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (err) => finish(null, null, err));
    child.on('exit', (status, signal) => {
      if (timedOut) finish(status, signal);
    });
    child.on('close', (status, signal) => finish(status, signal));
  });
}

function report(result) {
  const passed = (result.output.match(/^PASS /gm) || []).length;
  const failed = (result.output.match(/^FAIL /gm) || []).length;
  checks += passed;
  if (result.status === 0) {
    console.log(`PASS  ${result.name}  (${passed} checks, ${result.ms} ms)`);
    return;
  }
  const reason = result.timedOut
    ? `timed out after ${result.timeout / 1000}s`
    : result.error
      ? result.error.message
      : `exit ${result.status === null ? 'signal ' + result.signal : result.status}`;
  console.log(`FAIL  ${result.name}  (${passed} passed, ${failed} failed, ${result.ms} ms) — ${reason}`);
  const output = result.output.trim();
  if (output) {
    console.log(
      output
        .split('\n')
        .map((line) => `      ${line}`)
        .join('\n')
    );
  }
  failures.push(result.name);
}

let next = 0;
async function worker() {
  while (next < queue.length) {
    const name = queue[next++];
    report(await runTest(name));
  }
}

await Promise.all(Array.from({ length: workerCount }, worker));

const elapsedMs = Date.now() - suiteStarted;
console.log('');
if (failures.length === 0) {
  console.log(`${files.length} test files passed, ${checks} checks total.`);
} else {
  failures.sort();
  console.log(`${files.length - failures.length}/${files.length} test files passed, ${checks} checks total.`);
  console.log(`Failed: ${failures.join(', ')}`);
  process.exitCode = 1;
}
console.log(`Suite time: ${(elapsedMs / 1000).toFixed(1)}s (${workerCount} workers).`);
