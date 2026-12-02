/**
 * Fails if the retired Apps Script deployment ID reappears anywhere in the
 * repository outside the one place it is allowed to live (docs/deployment.md,
 * where it is recorded for history).
 *
 * The 2026-11-30 repoint replaced that deployment with the live one and the
 * old web app has since been deleted; any reappearance in source, plans, or
 * tooling would silently point the app at a dead URL again.
 *
 * Run: node tools/test-no-retired-deployment-id.mjs   (also part of `npm test`)
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RETIRED_ID = 'AKfycbyIK-nbEIlPPn1y58w2pJR3IvLIzcRfsbBH863mDNNjXE9DP_ThWnlrEHXXZXmSx28myQ';

// The only file that is allowed to mention the retired ID.
const ALLOWED = new Set(['docs/deployment.md']);

// This test file itself carries the retired ID as a search needle.
const SELF = relative(ROOT, fileURLToPath(import.meta.url)).replace(/\\/g, '/');

const SKIP_DIRS = new Set(['node_modules', '.git']);

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (SKIP_DIRS.has(name)) continue;
      out.push(...walk(full));
    } else if (st.isFile()) {
      out.push(full);
    }
  }
  return out;
}

const needle = Buffer.from(RETIRED_ID, 'utf8');
const offenders = [];
for (const full of walk(ROOT)) {
  const rel = relative(ROOT, full).replace(/\\/g, '/');
  if (ALLOWED.has(rel)) continue;
  if (rel === SELF) continue;
  let buf;
  try {
    buf = readFileSync(full);
  } catch {
    continue;
  }
  if (buf.includes(needle)) offenders.push(rel);
}

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

test('retired deployment ID appears only in docs/deployment.md', () => {
  assert.deepEqual(
    offenders,
    [],
    `retired deployment ID found in: ${offenders.join(', ')}`
  );
});

if (process.exitCode) process.exit(process.exitCode);