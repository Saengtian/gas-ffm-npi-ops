import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('Code.js', 'utf8');

// --- Extract saveWorkspaceState from Code.js ---
const startMarker = 'function saveWorkspaceState(';
const startIdx = src.indexOf(startMarker);
assert.ok(startIdx >= 0, 'saveWorkspaceState exists');

const endMatch = /\r?\n}\r?\n/.exec(src.slice(startIdx));
assert.ok(endMatch, 'saveWorkspaceState has a closing brace');
const saveSource = src.slice(startIdx, startIdx + endMatch.index + endMatch[0].length);

// The function body to pass to new Function, with a trailing return so the
// outer new Function evaluates to the inner saveWorkspaceState function.
const sourceBody = saveSource + '\nreturn saveWorkspaceState;';

// Free identifiers referenced by saveWorkspaceState. They must be supplied as
// parameters when the source is evaluated with new Function.
const fnParams = [
  'payloadJson', 'summary', 'expectedRevision', 'refreshMirrors', 'saveAttemptId',
  'getActiveUserEmail_', 'requireSaveActorEmail_', 'stripLegacyIdentitySettings_',
  'LockService', 'ensureAllTabs_', 'getSpreadsheet_', 'getOrCreateSheet_',
  'getExecutorEmail_', 'previousSlice_', 'authorizeWorkspaceSave_',
  'isSpreadsheetOwner_', 'spreadsheetOwnerEmail_', 'foreignSignOffEdits_',
  'signOffLedgerRows', 'ledgerRowCount_', 'readLedgerExpectation_',
  'appendSignOffLedgerOnce_', 'archiveStateRevision_',
  'recordHistoryEntries_', 'appendRecordHistory_',
  'markSignOffAttemptCommitted_',
  'syncMirrorSheets_', 'markMirrorsRefreshed_', 'safeSheetRow_',
  'markLedgerExpectation_', 'errorMessage_', 'newSaveAttemptId_',
  'CONFIG', 'PERSISTED_SLICES', 'STATE_STORE_HEADERS', 'GATE_LEDGER_LABELS',
  'RECORD_HISTORY_SLICES', 'duplicateCpkRecordIds_'
];

// --- Stub configuration and constants ---------------------------------------
const CONFIG = {
  SPREADSHEET_ID: '1EEna6prUDWOnF0CbAGNRZG7vdfItY_fyl4b5mt6_jso',
  STATE_SHEET: '_FFM_STATE_STORE',
  STATE_HISTORY_SHEET: '_FFM_STATE_HISTORY',
  AUDIT_SHEET: 'AuditLog',
  SIGN_OFF_SHEET: 'SignOffLog',
  CHUNK_SIZE: 40000,
  LOCK_TIMEOUT_MS: 15000,
  SAVE_ATTEMPT_ID_MAX_LENGTH: 80,
  MIRROR_REVISION_PROP: 'FFM_MIRROR_REVISION',
  MIRROR_REFRESHED_PROP: 'FFM_MIRROR_REFRESHED_AT',
  SIGN_OFF_LEDGER_COUNT_PROP: 'FFM_SIGN_OFF_LEDGER_ROWS'
};

const PERSISTED_SLICES = [
  'projects', 'tasks', 'gateRecords', 'productionRecords',
  'masterSpecs', 'cpkRecords', 'costProjects', 'customerFeedback',
  'scheduleOverrides', 'teamMembers', 'products', 'settings'
];

const RECORD_HISTORY_SLICES = [
  'projects', 'tasks', 'products', 'masterProcesses', 'masterSpecs',
  'productionRecords', 'cpkRecords', 'costProjects', 'customerFeedback', 'internalFaca'
];

const STATE_STORE_HEADERS = ['SliceKey', 'ChunkIndex', 'ChunkCount', 'UpdatedAt', 'PayloadChunk'];

const GATE_LEDGER_LABELS = {
  prep: 'G1 Preparing', bbr: 'G2 BBR', brr: 'G3 BRR',
  mbo: 'G4 MBO & OK2B', main: 'G5 Main Build', oqc: 'G6 Final Insp.',
  ship: 'G7 Shipment', mih: 'G8 FATP MIH', pbr: 'G9 PBR'
};

// --- Module-level stubs ------------------------------------------------------
function errorMessage_(err) {
  if (err && err.message) return String(err.message);
  return String(err || 'unknown error');
}

function safeSheetText_(value) {
  if (typeof value !== 'string') return value;
  return /^[=+\-@\t\r]/.test(value.trim()) ? "'" + value : value;
}
function safeSheetRow_(row) {
  return row.map(function(cell) { return safeSheetText_(cell); });
}

function previousSlice_(rows, key) { return null; }
function ledgerRowCount_(ss) { return 0; }
function readLedgerExpectation_() { return 0; }
function appendSignOffLedgerOnce_(ss, rows) { return 0; }
function archiveStateRevision_(ss, revision, rows) {}
function recordHistoryEntries_() { return []; }
function duplicateCpkRecordIds_() { return []; }
function appendRecordHistory_() { return 0; }
function markSignOffAttemptCommitted_(ss, attemptId, committedAt) {}
function signOffLedgerRows() { return []; }
function newSaveAttemptId_() { return 'SA-test'; }

// --- Fake state sheet --------------------------------------------------------
function fakeStateSheet() {
  const calls = [];
  let lastRow = 1; // header only; store starts empty
  let writes = 0;
  const sheet = {
    getSheetByName: function() { return undefined; },
    getLastRow: function() { return lastRow; },
    getDataRange: function() {
      return { getValues: function() { return []; } };
    },
    clearContents: function() { calls.push({ kind: 'clear' }); },
    getRange: function(row, column, numRows, numCols) {
      const chain = {
        setValues: function(values) {
          writes += 1;
          calls.push({ kind: 'setValues', row: row, column: column, numRows: numRows, numCols: numCols, values: values });
          return chain;
        },
        setValue: function(value) {
          calls.push({ kind: 'setValue', row: row, column: column, value: value });
          return chain;
        },
        setFontWeight: function() { return chain; },
        setBackground: function() { return chain; },
        setFontColor: function() { return chain; }
      };
      return chain;
    },
    setFrozenRows: function() {}
  };
  return { sheet: sheet, calls: calls, get writes() { return writes; }, setLastRow: function(v) { lastRow = v; } };
}

function fakeAuditSheet(throws) {
  const calls = [];
  const sheet = {
    appendRow: function(values) {
      calls.push(values);
      if (throws) throw new Error('audit append failed');
      return sheet;
    }
  };
  return { sheet: sheet, calls: calls };
}

// --- LockService stub --------------------------------------------------------
const LockService = {
  getScriptLock: function() {
    return {
      tryLock: function() { return true; },
      releaseLock: function() {}
    };
  }
};

// --- save() helper -----------------------------------------------------------
function save(options) {
  options = options || {};

  const stateSheet = fakeStateSheet();
  const auditSheet = fakeAuditSheet(options.auditThrows);
  const mirrorCalls = [];
  let mirrorStamps = 0;
  let ledgerExpectationCalls = 0;

  const ss = {
    getSheetByName: function(name) {
      if (name === CONFIG.STATE_SHEET) return stateSheet.sheet;
      if (name === CONFIG.AUDIT_SHEET) return auditSheet.sheet;
      return undefined;
    },
    getOrCreateSheet: function() {}
  };

  function getSpreadsheet_() { return ss; }
  function getOrCreateSheet_(ss2, name) {
    if (name === CONFIG.STATE_SHEET) return stateSheet.sheet;
    if (name === CONFIG.AUDIT_SHEET) return auditSheet.sheet;
    if (name === CONFIG.SIGN_OFF_SHEET) {
      return { getSheetByName: function() {}, getLastRow: function() { return 0; } };
    }
    return { getSheetByName: function() {}, getLastRow: function() { return 0; } };
  }

  // stateWrites is tracked via stateSheet.writes (incremented inside getRange().setValues)
  let syncMirrorThrows = !!options.mirrorThrows;
  function syncMirrorSheets_(ss2, payload) {
    mirrorCalls.push({ kind: 'sync', ss: ss2, payload: payload });
    if (syncMirrorThrows) throw new Error('mirror refresh failed');
  }
  function markMirrorsRefreshed_(revision, refreshedAt) {
    mirrorStamps += 1;
    mirrorCalls.push({ kind: 'mark', revision: revision, refreshedAt: refreshedAt });
  }

  const payload = {
    projects: [],
    tasks: [],
    gateRecords: {},
    products: [],
    teamMembers: [],
    settings: {}
  };

  const getActiveUserEmail_ = function() { return 'boss@minebea.co.th'; };
  const requireSaveActorEmail_ = function(email) { return String(email || '').trim(); };
  const stripLegacyIdentitySettings_ = function(settings) {
    if (!settings || typeof settings !== 'object') return settings;
    const copy = {};
    Object.keys(settings).forEach(function(key) {
      if (key !== 'identityMode' && key !== 'ownerMemberId') copy[key] = settings[key];
    });
    return copy;
  };
  const ensureAllTabs_ = function() {};
  const getExecutorEmail_ = function() { return ''; };
  const authorizeWorkspaceSave_ = function() {
    return { ok: true, isOwner: false, actorName: 'Boss', actorRole: 'Engineering Manager' };
  };
  const isSpreadsheetOwner_ = function() { return false; };
  const spreadsheetOwnerEmail_ = function() { return ''; };
  const foreignSignOffEdits_ = function() { return []; };
  const markLedgerExpectation_ = function(count) { ledgerExpectationCalls += 1; };

  // Evaluate the extracted source. The outer new Function returns the inner
  // saveWorkspaceState function; invoking it with the positional args runs it.
  const innerSaveWorkspaceState = new Function(
    ...fnParams,
    sourceBody
  )(
    payload,
    'test save',
    undefined,
    true,
    undefined,
    getActiveUserEmail_,
    requireSaveActorEmail_,
    stripLegacyIdentitySettings_,
    LockService,
    ensureAllTabs_,
    getSpreadsheet_,
    getOrCreateSheet_,
    getExecutorEmail_,
    previousSlice_,
    authorizeWorkspaceSave_,
    isSpreadsheetOwner_,
    spreadsheetOwnerEmail_,
    foreignSignOffEdits_,
    signOffLedgerRows,
    ledgerRowCount_,
    readLedgerExpectation_,
    appendSignOffLedgerOnce_,
    archiveStateRevision_,
    recordHistoryEntries_,
    appendRecordHistory_,
    markSignOffAttemptCommitted_,
    syncMirrorSheets_,
    markMirrorsRefreshed_,
    safeSheetRow_,
    markLedgerExpectation_,
    errorMessage_,
    newSaveAttemptId_,
    CONFIG,
    PERSISTED_SLICES,
    STATE_STORE_HEADERS,
    GATE_LEDGER_LABELS,
    RECORD_HISTORY_SLICES,
    duplicateCpkRecordIds_
  );

  // The inner saveWorkspaceState has its own 5-parameter signature. Invoke it.
  const result = innerSaveWorkspaceState(
    payload,
    'test save',
    undefined,
    options.refreshMirrors !== false,
    undefined
  );

  return {
    result: result,
    stateWrites: stateSheet.writes,
    auditRows: auditSheet.calls.length,
    mirrorStamps: mirrorStamps,
    mirrorSyncs: mirrorCalls.filter(function(call) { return call.kind === 'sync'; }).length,
    ledgerExpectationCalls: ledgerExpectationCalls
  };
}

// --- Cases -------------------------------------------------------------------
// Mirror throws after the store commits.
const mirrorFailure = save({ mirrorThrows: true });
assert.equal(mirrorFailure.result.ok, true, 'mirror failure: save still ok');
assert.equal(mirrorFailure.stateWrites, 1, 'mirror failure: the state write still happened exactly once');
assert.equal(mirrorFailure.auditRows, 1, 'mirror failure: the AuditLog row is still appended');
assert.equal(mirrorFailure.mirrorStamps, 0, 'mirror failure: freshness is not stamped for a failed rebuild');
assert.equal(mirrorFailure.ledgerExpectationCalls, 1, 'mirror failure: the count update still runs after the commit');
assert.deepEqual(mirrorFailure.result.warnings, [], 'mirror failure: no warnings');

// Autosave does not rebuild mirror tabs.
const autosave = save({ refreshMirrors: false });
assert.equal(autosave.result.ok, true, 'autosave: save still ok');
assert.equal(autosave.stateWrites, 1, 'autosave: the state write still happened');
assert.equal(autosave.mirrorSyncs, 0, 'autosave: mirror tabs are not rebuilt');
assert.equal(autosave.mirrorStamps, 0, 'autosave: mirror freshness is not stamped');
assert.deepEqual(autosave.result.warnings, [], 'autosave: no warnings');

// Audit append throws after the store commits.
const auditFailure = save({ auditThrows: true });
assert.equal(auditFailure.result.ok, true, 'audit failure: save still ok');
assert.equal(auditFailure.stateWrites, 1, 'audit failure: the state write still happened exactly once');
assert.equal(auditFailure.ledgerExpectationCalls, 1, 'audit failure: the count update still runs after a failed audit append');
assert.equal(auditFailure.result.warnings.length, 1, 'audit failure: exactly one warning');
assert.match(auditFailure.result.warnings[0], /workspace change was saved/i, 'audit failure: warning mentions save');
assert.match(auditFailure.result.warnings[0], /AuditLog/i, 'audit failure: warning mentions AuditLog');

console.log('PASS mirror refresh resilience');