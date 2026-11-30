/**
 * The deployed app must never block the user with a save-conflict dialog.
 * A stale save is retried once with the same payload and no revision guard,
 * so the edits in the browser are the ones that reach the Sheet.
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

test('a stale save retries the same payload once without a revision guard', () => {
  assert.match(app, /const CONFLICT_RETRY_LIMIT\s*=\s*1\b/);
  assert.match(app, /outcome\.conflict/);
  const retry = app.match(/pushToGoogleSheet\([\s\S]{0,700}force: true[\s\S]{0,250}\)/);
  assert.ok(retry, 'pushToGoogleSheet does not issue a forced retry');
  assert.match(retry[0], /payload: payloadObject/);
  assert.match(retry[0], /retryCount: retryCount \+ 1/);
  assert.match(app, /force \? undefined : expectedRevision/);
});

test('a persistent conflict after the retry is reported as a failed save', () => {
  const start = app.indexOf('const pushToGoogleSheet');
  const push = app.slice(start, app.indexOf('pushRef.current', start));
  const errorBranch = push.match(/if \(outcome\.conflict\) \{[\s\S]{0,500}status: 'error'[\s\S]{0,300}\}/);
  assert.ok(errorBranch, 'exhausted conflict is not reported as an error');
  assert.match(errorBranch[0], /showToast\(msg, 'error'\)/);
  assert.match(errorBranch[0], /return;/);
  assert.ok(
    push.indexOf('if (outcome.conflict) {') < push.indexOf("status: 'synced'"),
    'success path can still run after a persistent conflict'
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

test('documentation no longer tells users to choose a version', () => {
  assert.equal(guide.includes('Choose which version to keep'), false);
  assert.equal(guide.includes('another user saved Rev #'), false);
});

test('generated clients contain no conflict dialog copy', () => {
  for (const [name, source] of [['Bundle.html', bundle], ['LocalPreview.html', preview]]) {
    for (const copy of ['Save conflict', 'Use their version', 'Their save · Rev #']) {
      assert.equal(source.includes(copy), false, `${copy} still in ${name}`);
    }
  }
});

test('generated clients report a persistent conflict as a failed save', () => {
  const copy = 'Save refused: the Sheet changed again during this save';
  assert.ok(bundle.includes(copy), 'Bundle.html is missing the persistent-conflict error');
  assert.ok(preview.includes(copy), 'LocalPreview.html is missing the persistent-conflict error');
});
