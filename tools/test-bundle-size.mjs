/**
 * Fails when Bundle.html is too large or has grown too much relative to the
 * committed version.
 *
 * Bundle.html is a single-file bundle shipped to Apps Script, so unbounded
 * growth directly hurts load time and the 10 MiB asset limit. This test
 * guards against both an absolute ceiling and a sudden jump between commits.
 *
 * Run: node tools/test-bundle-size.mjs   (also part of `npm test`)
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUNDLE = join(ROOT, 'Bundle.html');

// Absolute ceiling (~1.9 MiB): below the 10 MiB Apps Script file limit with room
// for features. To stay under it, the animated logo lives in its own served
// file (Logo.html, inlined by Index.html) and the embedded 3D viewer is
// minified at build time. If the bundle reaches this ceiling again, move the
// 3D viewer to its own served HTML file then.
const MAX_BYTES = 2_000_000;

// Relative growth ceiling versus the committed Bundle.html: 5%.
const MAX_GROWTH = 0.05;

const currentSize = statSync(BUNDLE).size;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

test('Bundle.html stays under the absolute size ceiling', () => {
  assert.ok(
    currentSize <= MAX_BYTES,
    `Bundle.html is ${currentSize} bytes, exceeding the ${MAX_BYTES}-byte ceiling`
  );
});

test('Bundle.html does not grow more than 5% versus the previous commit', () => {
  let previousSize = null;
  try {
    const previous = execFileSync('git', ['show', 'HEAD:Bundle.html'], {
      cwd: ROOT,
      encoding: 'buffer',
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore']
    });
    previousSize = previous.length;
  } catch {
    // No committed version to compare against (e.g. shallow clone); skip.
    console.log('SKIP growth check: no committed Bundle.html to compare');
    return;
  }
  if (previousSize === 0) return;
  const growth = (currentSize - previousSize) / previousSize;
  assert.ok(
    growth <= MAX_GROWTH,
    `Bundle.html grew ${(growth * 100).toFixed(1)}% (${previousSize} -> ${currentSize} bytes), exceeding ${(MAX_GROWTH * 100).toFixed(0)}%`
  );
});

