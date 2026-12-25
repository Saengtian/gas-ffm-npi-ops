/**
 * Concurrent-edit guard: saveWorkspaceState refuses a stale revision, names
 * the newer save, and writes nothing to the state store.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('Code.js', 'utf8');

const startMarker = 'function saveWorkspaceState(';
const startIdx = src.indexOf(startMarker);
assert.ok(startIdx >= 0, 'saveWorkspaceState exists');

const endMatch = /\r?\n}\r?\n/.exec(src.slice(startIdx));
assert.ok(endMatch, 'saveWorkspaceState has a closing brace');
const saveSource = src.slice(startIdx, startIdx + endMatch.index + endMatch[0].length);

const META = {
  revision: 5,
  lastSavedAt: '2026-12-01T00:00:00.000Z',
  lastSavedBy: 'other@minebea.co.th'
};

const rows = [
  ['SliceKey', 'ChunkIndex', 'ChunkCount', 'UpdatedAt', 'PayloadChunk'],
  ['__META__', 0, 1, '2026-12-01T00:00:00.000Z', JSON.stringify(META)]
];
let writes = 0;
let locksReleased = 0;
const stateSheet = {
  getLastRow: () => rows.length,
  getDataRange: () => ({ getValues: () => rows.map((row) => row.slice()) }),
  clearContents: () => {
    writes += 1;
  },
  appendRow: () => {
    writes += 1;
  },
  getRange: () => {
    const cell = {
      setValues: () => {
        writes += 1;
        return cell;
      },
      setValue: () => {
        writes += 1;
        return cell;
      },
      clearContent: () => {
        writes += 1;
        return cell;
      }
    };
    return cell;
  }
};

const CONFIG = { STATE_SHEET: '_FFM_STATE_STORE', LOCK_TIMEOUT_MS: 15000 };
const saveWorkspaceState = new Function(
  'payloadJson', 'summary', 'expectedRevision', 'refreshMirrors', 'saveAttemptId',
  'getActiveUserEmail_', 'requireSaveActorEmail_', 'duplicateCpkRecordIds_',
  'LockService', 'ensureAllTabs_', 'getSpreadsheet_', 'getOrCreateSheet_',
  'getExecutorEmail_', 'previousSlice_', 'CONFIG',
  `${saveSource}\nreturn saveWorkspaceState;`
)(
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  () => 'me@minebea.co.th',
  (email) => String(email || '').trim(),
  () => [],
  {
    getScriptLock: () => ({
      tryLock: () => true,
      releaseLock: () => {
        locksReleased += 1;
      }
    })
  },
  () => {},
  () => ({ getSheetByName: () => stateSheet }),
  () => stateSheet,
  () => '',
  () => null,
  CONFIG
);

const result = saveWorkspaceState(JSON.stringify({ tasks: [] }), 'conflicting save', 4, false, 'SA-1');

assert.deepEqual(result, {
  ok: false,
  conflict: true,
  revision: 5,
  lastSavedBy: 'other@minebea.co.th',
  lastSavedAt: '2026-12-01T00:00:00.000Z'
});
assert.equal(writes, 0, 'a stale save must not write to the state store');
assert.equal(locksReleased, 1, 'the script lock must be released after a conflict');

console.log('PASS save conflict refuses a stale revision and names the newer save');
