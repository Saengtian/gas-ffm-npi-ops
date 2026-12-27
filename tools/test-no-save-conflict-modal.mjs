/**
 * The deployed app must never block the user with a save-conflict dialog.
 * When another user saved first, the client refuses the stale save, shows a
 * clear error message and stops. It never retries with the old payload.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => readFileSync(join(ROOT, name), 'utf8');
const app = read('Part2_App.html');
const modules = read('Part5_Modules.html');
const guide = read('USER_GUIDE.md');
const bundle = read('Bundle.html');
const preview = read('LocalPreview.html');

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

test('conflict UI and state are removed from the client source', () => {
  for (const symbol of [
    'SyncConflictModal',
    'openSyncConflict',
    'updateSyncConflict',
    'syncConflictRef',
    'setSyncConflict',
    'handleConflictKeepLocal',
    'handleConflictUseRemote'
  ]) {
    assert.equal(app.includes(symbol), false, `${symbol} still in Part2_App.html`);
  }
  assert.equal(modules.includes('function SyncConflictModal('), false, 'modal component still in Part5_Modules.html');
});

test('a stale save is not retried with a forced payload', () => {
  assert.equal(app.includes('CONFLICT_RETRY_LIMIT'), false, 'forced retry limit is still in Part2_App.html');
  const start = app.indexOf('const pushToGoogleSheet');
  const push = app.slice(start, app.indexOf('pushRef.current', start));
  assert.equal(push.includes('force: true'), false, 'push still forces a retry');
  assert.equal(push.includes('retryCount'), false, 'push still counts retries');
  assert.equal(app.includes('force ? undefined : expectedRevision'), false, 'fight guard still skips the revision');
  assert.match(push, /expectedRevisionOption !== undefined \? expectedRevisionOption : revisionRef\.current/);
  assert.match(
    push,
    /\.saveWorkspaceState\(payloadJson, summaryText, expectedRevision, refreshMirrors, attemptId\)/,
    'every save must send the expected revision'
  );
});

test('resolveSaveResult passes on who saved and when for the message', () => {
  const start = app.indexOf('function resolveSaveResult');
  const body = app.slice(start, app.indexOf('\n}', start) + 2);
  assert.match(body, /lastSavedBy/);
  assert.match(body, /lastSavedAt/);
});

test('a conflict is reported as a clear error and the save stops', () => {
  const start = app.indexOf('const pushToGoogleSheet');
  const push = app.slice(start, app.indexOf('pushRef.current', start));
  const conflictBranch = push.match(/if \(outcome\.conflict\) \{[\s\S]{0,1400}?return;\s*\}/);
  assert.ok(conflictBranch, 'conflict branch is missing');
  assert.match(conflictBranch[0], /Not saved: another user saved to the Sheet first/);
  assert.match(conflictBranch[0], /outcome\.revision/);
  assert.match(conflictBranch[0], /showToast\(msg, 'error'\)/);
  assert.match(conflictBranch[0], /status: 'error'/);
  assert.match(conflictBranch[0], /return;/);
  assert.ok(
    push.indexOf('if (outcome.conflict) {') < push.indexOf("status: 'synced'"),
    'success path can still run after a conflict'
  );
});

test('autosave and restore no longer wait on conflict state', () => {
  assert.equal(app.includes('Resolve the save conflict first'), false);
  assert.equal(app.includes('While a save conflict is unresolved'), false);
});

test('state-history diff helper is kept', () => {
  assert.match(read('Part1_Data.html'), /function diffWorkspacePayloads\(/);
  assert.match(modules, /diffWorkspacePayloads\(local, data\)/);
});

test('documentation describes a refused save, not a silent overwrite', () => {
  assert.equal(guide.includes('Choose which version to keep'), false);
  assert.equal(guide.includes('another user saved Rev #'), false);
  assert.equal(guide.includes('ทับอีกฉบับโดยอัตโนมัติ'), false, 'Thai guide still says the save overwrites');
  assert.ok(guide.includes('ไม่บันทึกทับ'), 'Thai guide does not say the save is refused');
  for (const name of ['README.md', 'PRODUCT.md', 'docs/SOP.md']) {
    const text = read(name).toLowerCase();
    for (const phrase of ['last write wins', 'last-write-wins', 'retried once', 'retries once', 'silently retry']) {
      assert.equal(text.includes(phrase), false, `${name} still says "${phrase}"`);
    }
  }
});

test('generated clients contain no conflict dialog copy', () => {
  for (const [name, source] of [['Bundle.html', bundle], ['LocalPreview.html', preview]]) {
    for (const copy of ['Save conflict', 'Use their version', 'Their save · Rev #']) {
      assert.equal(source.includes(copy), false, `${copy} still in ${name}`);
    }
    assert.equal(
      source.includes('Save refused: the Sheet changed again during this save'),
      false,
      `old forced-retry message still in ${name}`
    );
  }
});

test('generated clients show the clear conflict message', () => {
  const copy = 'Not saved: another user saved to the Sheet first';
  assert.ok(bundle.includes(copy), 'Bundle.html is missing the conflict error');
  assert.ok(preview.includes(copy), 'LocalPreview.html is missing the conflict error');
});
