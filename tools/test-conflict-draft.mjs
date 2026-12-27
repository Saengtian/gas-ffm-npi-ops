/**
 * A refused save keeps one small draft of the unsaved edits in this browser.
 * The draft comes back on screen after a reload, and its old base revision
 * stays in place, so the next save is refused again instead of overwriting
 * the newer Sheet copy. A successful save or an explicit reload clears it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('Part2_App.html', 'utf8');

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

const keyStart = src.indexOf("const UNSAVED_EDIT_DRAFT_KEY = 'ffm-unsaved-edit-draft';");
assert.ok(keyStart >= 0, 'UNSAVED_EDIT_DRAFT_KEY exists');
const blockEnd = src.indexOf('function ScopeFilterSelect(');
assert.ok(blockEnd > keyStart, 'draft helpers end before ScopeFilterSelect');
const helpers = new Function(
  'localStorage',
  `${src.slice(keyStart, blockEnd)}
return { UNSAVED_EDIT_DRAFT_KEY, storeUnsavedEditDraft, readUnsavedEditDraft, clearUnsavedEditDraft };`
);

function memoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key)
  };
}

test('one draft key is used for the browser copy', () => {
  assert.equal((src.match(/ffm-unsaved-edit-draft/g) || []).length, 1);
});

test('a refused save stores edits and the next read returns them', () => {
  const storage = memoryStorage();
  const api = helpers(storage);
  const payloadJson = JSON.stringify({ tasks: [{ id: 'T1', title: 'kept edit' }] });
  assert.equal(api.storeUnsavedEditDraft(payloadJson, 4), true);
  assert.equal(storage.map.size, 1, 'only one localStorage entry is written');
  const draft = api.readUnsavedEditDraft();
  assert.ok(draft.savedAt && !Number.isNaN(Date.parse(draft.savedAt)), 'the draft stores the time it was kept');
  assert.equal(draft.baseRevision, 4);
  assert.deepEqual(draft.payload, { tasks: [{ id: 'T1', title: 'kept edit' }] });
  api.clearUnsavedEditDraft();
  assert.equal(api.readUnsavedEditDraft(), null);
  assert.equal(storage.map.size, 0);
});

test('a corrupt or blocked storage never breaks the save path', () => {
  const storage = memoryStorage();
  const api = helpers(storage);
  assert.equal(api.readUnsavedEditDraft(), null, 'no draft is null');
  storage.setItem('ffm-unsaved-edit-draft', '{not json');
  assert.equal(api.readUnsavedEditDraft(), null);
  storage.setItem('ffm-unsaved-edit-draft', JSON.stringify({ payload: [] }));
  assert.equal(api.readUnsavedEditDraft(), null, 'an array payload is ignored');
  storage.setItem('ffm-unsaved-edit-draft', JSON.stringify({ payload: 'text' }));
  assert.equal(api.readUnsavedEditDraft(), null, 'a string payload is ignored');
  assert.equal(api.storeUnsavedEditDraft('{bad json', 1), false, 'bad payload JSON is refused');
  const blocked = {
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('quota'); },
    removeItem: () => { throw new Error('blocked'); }
  };
  const blockedApi = helpers(blocked);
  assert.equal(blockedApi.storeUnsavedEditDraft('{}', 1), false);
  assert.equal(blockedApi.readUnsavedEditDraft(), null);
  blockedApi.clearUnsavedEditDraft();
  const missingApi = helpers(undefined);
  assert.equal(missingApi.storeUnsavedEditDraft('{}', 1), false);
  assert.equal(missingApi.readUnsavedEditDraft(), null);
  missingApi.clearUnsavedEditDraft();
});

test('the conflict branch stores the draft and says so in the message', () => {
  const start = src.indexOf('const pushToGoogleSheet');
  const push = src.slice(start, src.indexOf('pushRef.current', start));
  const branch = push.match(/if \(outcome\.conflict\) \{[\s\S]{0,1400}?return;\s*\}/);
  assert.ok(branch, 'conflict branch is missing');
  assert.match(branch[0], /storeUnsavedEditDraft\(payloadJson, expectedRevision\)/);
  assert.match(branch[0], /A copy of your unsaved edits is kept in this browser\./);
  assert.ok(
    branch[0].indexOf('storeUnsavedEditDraft(') < branch[0].lastIndexOf('showToast('),
    'the draft is stored before the error toast shows'
  );
});

test('a successful save clears the draft', () => {
  const start = src.indexOf('const pushToGoogleSheet');
  const push = src.slice(start, src.indexOf('pushRef.current', start));
  const success = push.slice(
    push.indexOf('revisionRef.current = outcome.revision;'),
    push.indexOf('.withFailureHandler')
  );
  assert.match(success, /clearUnsavedEditDraft\(\);/);
  assert.ok(
    success.indexOf('clearUnsavedEditDraft();') < success.indexOf("status: 'synced'"),
    'the draft is cleared only on the success path'
  );
  assert.match(success, /setRestoredDraft\(null\);/, 'the restored-draft banner hides after a save');
});

test('a reload restores the draft with its old base revision', () => {
  const start = src.indexOf('const loadFromGoogleSheet');
  const load = src.slice(start, src.indexOf('Load workspace from Google Sheets on initial mount', start));
  const readAt = load.indexOf('showNotice ? null : readUnsavedEditDraft()');
  const hydrateAt = load.indexOf('hydrateFromPayload(prepareCpkPayload(conflictDraft.payload))');
  const guardAt = load.indexOf('revisionRef.current = conflictDraft.baseRevision;');
  assert.ok(readAt > -1, 'initial load reads the draft');
  assert.ok(hydrateAt > readAt, 'the draft payload returns to the screen');
  assert.ok(guardAt > hydrateAt, 'the old base revision stays in place');
  assert.ok(
    load.indexOf('if (showNotice) clearUnsavedEditDraft();') > -1,
    'an explicit reload drops the draft'
  );
  assert.match(load, /backfillNotes\.length > 0 && !conflictDraft/, 'no backfill save runs over the newer copy');
  assert.match(load, /setRestoredDraft\([\s\S]{0,160}new Date\(conflictDraft\.savedAt\)\.toLocaleString\(\)/, 'the banner state follows the restored draft');
});

test('a restored draft shows a banner with its time and a discard button', () => {
  assert.match(src, /const \[restoredDraft, setRestoredDraft\] = useState\(null\);/);
  const bannerStart = src.indexOf('{restoredDraft && (');
  assert.ok(bannerStart > -1, 'the restored-draft banner is rendered');
  const banner = src.slice(bannerStart, src.indexOf('Main Scroll Surface', bannerStart));
  assert.ok(bannerStart > src.indexOf('</header>', src.indexOf('Top Action Bar')), 'the banner sits below the header');
  assert.match(banner, /role="status"/, 'the banner is announced as a status');
  assert.match(banner, /t\('shell\.draftRestored', \{ time: restoredDraft \}\)/, 'the banner shows the draft time');
  assert.match(banner, /onClick=\{\(\) => loadFromGoogleSheet\(true\)\}/, 'discard reloads the latest data');
  assert.match(banner, /t\('shell\.draftDiscard'\)/, 'the discard button is labelled');
});
