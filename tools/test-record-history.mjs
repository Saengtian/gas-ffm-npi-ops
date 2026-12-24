/**
 * Server-side checks for record change history: the old copy kept for each
 * changed or deleted record, chunking, limits, list and load, and the save
 * ordering (history before the state commit; a failed history write refuses
 * the save).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('Code.js', 'utf8');

const api = new Function(src + '\nreturn {' +
  'CONFIG, RECORD_HISTORY_SLICES, RECORD_HISTORY_HEADERS, PERSISTED_SLICES,' +
  'STATE_STORE_HEADERS, GATE_LEDGER_LABELS,' +
  'recordHistoryEntries_, recordHistoryRows_, recordHistoryLabel_,' +
  'recordHistoryChangedFields_, pruneRecordHistory_, appendRecordHistory_,' +
  'appendSignOffLedger_,' +
  'listRecordHistory, loadRecordHistoryEntry, clearRecordHistory, previousSlice_, safeSheetRow_,' +
  'errorMessage_, parseChunkGroup_, duplicateCpkRecordIds_, archiveStateRevision_' +
  '};')();

let failures = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    failures += 1;
  }
}

// --- Fake sheet --------------------------------------------------------------

class FakeSheet {
  constructor(name) {
    this.name = name;
    this.rows = [];
    this.frozenRows = 0;
    this.deleteCalls = [];
    this.clearCalls = [];
    this.maxRows = Infinity;
    this.insertRowsCalls = [];
  }
  getLastRow() { return this.rows.length; }
  getMaxRows() { return this.maxRows; }
  insertRowsAfter(afterPosition, howMany) {
    this.insertRowsCalls.push({ after: afterPosition, count: howMany });
    this.maxRows = Math.max(this.maxRows, afterPosition + howMany);
  }
  getLastColumn() { return this.rows.reduce((max, row) => Math.max(max, row.length), 0); }
  getRange(row, col, numRows = 1, numCols = 1) {
    const sheet = this;
    const chain = {
      getValues() {
        const out = [];
        for (let r = 0; r < numRows; r++) {
          const source = sheet.rows[row - 1 + r] || [];
          const line = [];
          for (let c = 0; c < numCols; c++) {
            const value = source[col - 1 + c];
            line.push(value === undefined || value === null ? '' : value);
          }
          out.push(line);
        }
        return out;
      },
      setValues(values) {
        if (row + numRows - 1 > sheet.maxRows || col + numCols - 1 > 26) {
          throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
        }
        values.forEach((line, r) => {
          const index = row - 1 + r;
          if (!sheet.rows[index]) sheet.rows[index] = [];
          line.forEach((value, c) => { sheet.rows[index][col - 1 + c] = value; });
        });
        return chain;
      },
      setValue(value) {
        chain.setValues([[value]]);
        return chain;
      },
      clearContent() {
        sheet.clearCalls.push({ row, col, numRows, numCols });
        for (let r = 0; r < numRows; r++) {
          const target = sheet.rows[row - 1 + r];
          if (!target) continue;
          for (let c = 0; c < numCols; c++) {
            if (col - 1 + c < target.length) target[col - 1 + c] = '';
          }
        }
        // Like Google Sheets, cleared trailing rows no longer count as content.
        const blank = (line) =>
          !line || line.every((value) => value === '' || value === undefined || value === null);
        while (sheet.rows.length > 1 && blank(sheet.rows[sheet.rows.length - 1])) sheet.rows.pop();
        return chain;
      },
      setFontWeight() { return chain; },
      setBackground() { return chain; },
      setFontColor() { return chain; }
    };
    return chain;
  }
  setFrozenRows(count) { this.frozenRows = count; }
  deleteRows(start, count) {
    this.deleteCalls.push({ start, count });
    this.rows.splice(start - 1, count);
  }
  deleteRow(start) {
    this.deleteCalls.push({ start, count: 1 });
    this.rows.splice(start - 1, 1);
  }
}

function fakeSpreadsheetWith(sheet, owner = 'boss@minebea.co.th') {
  const sheets = { [sheet.name]: sheet };
  return {
    getOwner() { return owner ? { getEmail: () => owner } : null; },
    getSheetByName(name) { return sheets[name] || null; },
    insertSheet(name) {
      const created = new FakeSheet(name);
      sheets[name] = created;
      return created;
    }
  };
}

function meta(revision) {
  return { revision, savedAt: `2026-12-23T0${revision}:00:00.000Z`, savedBy: 'boss@minebea.co.th' };
}

// --- Diff and labels ---------------------------------------------------------

test('an unchanged record writes no history, even when key order differs', () => {
  const previous = {
    projects: [{ id: 'P1', model: 'X4151', phase: 'EVT', detail: { b: 2, a: 1 } }]
  };
  const next = {
    projects: [{ phase: 'EVT', model: 'X4151', id: 'P1', detail: { a: 1, b: 2 } }]
  };
  const entries = api.recordHistoryEntries_(previous, next, meta(5));
  assert.equal(entries.length, 0);
});

test('a changed record keeps the old copy with action updated and changed fields', () => {
  const previous = {
    projects: [{ id: 'P1', model: 'X4151', phase: 'EVT', name: 'Alpha', note: 'old' }]
  };
  const next = {
    projects: [{ id: 'P1', model: 'X4151', phase: 'EVT', name: 'Beta', note: 'old' }]
  };
  const entries = api.recordHistoryEntries_(previous, next, meta(7));
  assert.equal(entries.length, 1);
  const entry = entries[0];
  assert.equal(entry.historyId, 'RH-7-projects-P1');
  assert.equal(entry.slice, 'projects');
  assert.equal(entry.recordId, 'P1');
  assert.equal(entry.label, 'X4151 · EVT');
  assert.equal(entry.action, 'updated');
  assert.equal(entry.changedFields, 'name');
  assert.equal(entry.revision, 7);
  assert.equal(entry.savedBy, 'boss@minebea.co.th');
  assert.equal(JSON.parse(entry.payloadJson).name, 'Alpha');
});

test('a deleted record keeps the old copy with action deleted', () => {
  const previous = {
    masterSpecs: [{ id: 'SPEC-1', name: 'Length', model: 'X4151', lsl: 1 }],
    costProjects: [{ id: 'CI-1', title: 'Scrap' }]
  };
  const next = {
    masterSpecs: [],
    costProjects: [{ id: 'CI-1', title: 'Scrap' }]
  };
  const entries = api.recordHistoryEntries_(previous, next, meta(8));
  assert.equal(entries.length, 1);
  assert.equal(entries[0].slice, 'masterSpecs');
  assert.equal(entries[0].action, 'deleted');
  assert.equal(entries[0].changedFields, '');
  assert.equal(JSON.parse(entries[0].payloadJson).name, 'Length');
});

test('a removed slice keeps old copies of all its records', () => {
  const previous = { tasks: [{ id: 'T1', title: 'Build' }, { id: 'T2', title: 'Ship' }] };
  const entries = api.recordHistoryEntries_(previous, {}, meta(9));
  assert.equal(entries.length, 2);
  assert.deepEqual(entries.map((entry) => entry.recordId), ['T1', 'T2']);
  assert.ok(entries.every((entry) => entry.action === 'deleted'));
});

test('a new record writes no history', () => {
  const previous = { products: [] };
  const next = { products: [{ id: 'PR-1', model: 'X4151' }] };
  assert.equal(api.recordHistoryEntries_(previous, next, meta(4)).length, 0);
});

test('a bulk edit saves one old copy for every changed record', () => {
  const previous = {
    productionRecords: [
      { id: 'PRD-1', model: 'X4151', station: 'OQC', inputQty: 10 },
      { id: 'PRD-2', model: 'X4151', station: 'OQC', inputQty: 20 },
      { id: 'PRD-3', model: 'X4151', station: 'OQC', inputQty: 30 }
    ]
  };
  const next = {
    productionRecords: [
      { id: 'PRD-1', model: 'X4151', station: 'OQC', inputQty: 11 },
      { id: 'PRD-2', model: 'X4151', station: 'OQC', inputQty: 20 },
      { id: 'PRD-3', model: 'X4151', station: 'OQC', inputQty: 31 },
      { id: 'PRD-4', model: 'X4151', station: 'OQC', inputQty: 40 }
    ]
  };
  const entries = api.recordHistoryEntries_(previous, next, meta(10));
  assert.equal(entries.length, 2);
  assert.deepEqual(entries.map((entry) => entry.recordId), ['PRD-1', 'PRD-3']);
  assert.equal(entries[0].changedFields, 'inputQty');
  assert.equal(JSON.parse(entries[0].payloadJson).inputQty, 10);
});

// Older Cpk uploads reused one id across dates, so several saved copies can
// share an id. The history diff must keep those copies apart.
const sharedCpk = (date, uploadBatchId, overrides) =>
  Object.assign(
    {
      id: 'CPK-RAW-X4151-RHS-ME11-TIR',
      model: 'X4151',
      phase: 'EVT',
      config: 'ME11',
      side: 'RHS',
      specId: 'SPEC-TIR',
      date: date,
      uploadBatchId: uploadBatchId,
      mean: 0.005,
      stdDev: 0.001,
      sampleSize: 32,
      sourceFile: 'a.xlsx'
    },
    overrides
  );

test('Cpk readings that share an id write no history when the save leaves them unchanged', () => {
  const entries = api.recordHistoryEntries_(
    {
      projects: [{ id: 'P1', model: 'X4151', phase: 'EVT', name: 'Alpha' }],
      cpkRecords: [sharedCpk('2026-11-13', 'BATCH-1'), sharedCpk('2026-12-01', 'BATCH-2', { mean: 0.006 })]
    },
    {
      projects: [{ id: 'P1', model: 'X4151', phase: 'EVT', name: 'Beta' }],
      cpkRecords: [sharedCpk('2026-11-13', 'BATCH-1'), sharedCpk('2026-12-01', 'BATCH-2', { mean: 0.006 })]
    },
    meta(21)
  );
  assert.deepEqual(entries.map((entry) => entry.slice), ['projects']);
});

test('an edit to one Cpk reading that shares an id keeps only that old copy', () => {
  const entries = api.recordHistoryEntries_(
    {
      cpkRecords: [sharedCpk('2026-11-13', 'BATCH-1'), sharedCpk('2026-12-01', 'BATCH-2', { mean: 0.006 })]
    },
    {
      cpkRecords: [sharedCpk('2026-11-13', 'BATCH-1'), sharedCpk('2026-12-01', 'BATCH-2', { mean: 0.007 })]
    },
    meta(22)
  );
  assert.equal(entries.length, 1);
  assert.equal(entries[0].slice, 'cpkRecords');
  assert.equal(entries[0].action, 'updated');
  assert.equal(entries[0].changedFields, 'mean');
  const oldCopy = JSON.parse(entries[0].payloadJson);
  assert.equal(oldCopy.date, '2026-12-01');
  assert.equal(oldCopy.uploadBatchId, 'BATCH-2');
  assert.equal(oldCopy.mean, 0.006);
});

test('renaming a shared-id Cpk copy with the same values writes no history', () => {
  const entries = api.recordHistoryEntries_(
    { cpkRecords: [sharedCpk('2026-11-13', 'BATCH-1'), sharedCpk('2026-12-01', 'BATCH-2', { mean: 0.006 })] },
    {
      cpkRecords: [
        sharedCpk('2026-11-13', 'BATCH-1'),
        sharedCpk('2026-12-01', 'BATCH-2', { id: 'CPK-RAW-X4151-RHS-ME11-TIR-2026-12-01', mean: 0.006 })
      ]
    },
    meta(23)
  );
  assert.deepEqual(entries, [], 'a pure id rename is not a reading edit');
});

test('a renamed Cpk copy that also changes keeps its old copy under the new id', () => {
  const entries = api.recordHistoryEntries_(
    { cpkRecords: [sharedCpk('2026-11-13', 'BATCH-1'), sharedCpk('2026-12-01', 'BATCH-2', { mean: 0.006 })] },
    {
      cpkRecords: [
        sharedCpk('2026-11-13', 'BATCH-1'),
        sharedCpk('2026-12-01', 'BATCH-2', { id: 'CPK-RAW-X4151-RHS-ME11-TIR-2026-12-01', mean: 0.007 })
      ]
    },
    meta(24)
  );
  assert.equal(entries.length, 1);
  assert.equal(entries[0].slice, 'cpkRecords');
  assert.equal(entries[0].recordId, 'CPK-RAW-X4151-RHS-ME11-TIR-2026-12-01');
  assert.equal(entries[0].historyId, 'RH-24-cpkRecords-CPK-RAW-X4151-RHS-ME11-TIR-2026-12-01');
  assert.equal(entries[0].action, 'updated');
  assert.equal(entries[0].changedFields, 'mean');
  const oldCopy = JSON.parse(entries[0].payloadJson);
  assert.equal(oldCopy.id, 'CPK-RAW-X4151-RHS-ME11-TIR');
  assert.equal(oldCopy.uploadBatchId, 'BATCH-2');
  assert.equal(oldCopy.mean, 0.006);
});

test('deleting one Cpk reading that shares an id keeps the deleted copy', () => {
  const entries = api.recordHistoryEntries_(
    { cpkRecords: [sharedCpk('2026-11-13', 'BATCH-1'), sharedCpk('2026-12-01', 'BATCH-2')] },
    { cpkRecords: [sharedCpk('2026-11-13', 'BATCH-1')] },
    meta(23)
  );
  assert.equal(entries.length, 1);
  assert.equal(entries[0].action, 'deleted');
  assert.equal(entries[0].changedFields, '');
  const oldCopy = JSON.parse(entries[0].payloadJson);
  assert.equal(oldCopy.date, '2026-12-01');
  assert.equal(oldCopy.uploadBatchId, 'BATCH-2');
});

test('only the record types in the history list get copies', () => {
  const previous = {
    gateRecords: { P1: { prep: 'Approved' } },
    settings: { theme: 'light' },
    teamMembers: [{ id: 'TM-1', name: 'Boss' }],
    holidays: [{ date: '2026-01-01' }],
    customerFeedback: [{ id: 'CF-1', model: 'X4151', issueItem: 'Noise' }]
  };
  const next = {
    gateRecords: { P1: { prep: 'Rejected' } },
    settings: { theme: 'dark' },
    teamMembers: [{ id: 'TM-1', name: 'Boss 2' }],
    holidays: [],
    customerFeedback: [{ id: 'CF-1', model: 'X4151', issueItem: 'Noise 2' }]
  };
  const entries = api.recordHistoryEntries_(previous, next, meta(11));
  assert.equal(entries.length, 1);
  assert.equal(entries[0].slice, 'customerFeedback');
  assert.equal(entries[0].label, 'X4151 · Noise');
});

test('labels use readable fields and fall back to the record id', () => {
  assert.equal(api.recordHistoryLabel_('masterProcesses', { id: 'MP-1', name: 'Final OQC' }), 'Final OQC');
  assert.equal(api.recordHistoryLabel_('masterSpecs', { id: 'SPEC-2', name: 'Thickness' }), 'Thickness');
  assert.equal(api.recordHistoryLabel_('productionRecords', { id: 'PRD-9', model: 'X4152', config: 'ME11', side: 'RHS' }), 'X4152 · ME11 RHS');
  assert.equal(api.recordHistoryLabel_('internalFaca', { id: 'IF-3', facaId: 'FACA-1', model: 'X4152', failure: 'Crack' }), 'FACA-1 · X4152 · Crack');
  assert.equal(api.recordHistoryLabel_('tasks', { id: 'TSK-4' }), 'TSK-4');
  assert.equal(api.recordHistoryLabel_('products', { id: 'P-1', model: 'X4026' }), 'X4026');
});

// --- Chunking ----------------------------------------------------------------

test('rows split a large old record into chunks that reassemble exactly', () => {
  const originalChunk = api.CONFIG.CHUNK_SIZE;
  api.CONFIG.CHUNK_SIZE = 40;
  try {
    const record = { id: 'SPEC-9', name: 'Long spec', note: 'x'.repeat(130) };
    const entries = api.recordHistoryEntries_({ masterSpecs: [record] }, { masterSpecs: [] }, meta(12));
    const rows = api.recordHistoryRows_(entries);
    assert.ok(rows.length > 1, 'the record spans more than one row');
    assert.equal(rows.length, Math.ceil(JSON.stringify(record).length / 40));
    rows.forEach((row, index) => {
      assert.equal(row[9], index, 'chunk index');
      assert.equal(row[10], rows.length, 'chunk count');
      assert.equal(row.length, api.RECORD_HISTORY_HEADERS.length);
    });
    const json = rows.map((row) => row[11]).join('');
    assert.deepEqual(JSON.parse(json), record);
  } finally {
    api.CONFIG.CHUNK_SIZE = originalChunk;
  }
});

// --- Append, list, load, prune ----------------------------------------------

const sheet = new FakeSheet(api.CONFIG.RECORD_HISTORY_SHEET);
const ss = fakeSpreadsheetWith(sheet);
globalThis.SpreadsheetApp = { openById: () => ss };
let activeEmail = 'boss@minebea.co.th';
let lockFree = true;
let lockReleases = 0;
globalThis.Session = { getActiveUser: () => ({ getEmail: () => activeEmail }) };
globalThis.LockService = {
  getScriptLock: () => ({
    tryLock: () => lockFree,
    releaseLock: () => { lockReleases += 1; }
  })
};

function appendChanges(previous, next, revision) {
  const entries = api.recordHistoryEntries_(previous, next, meta(revision));
  api.appendRecordHistory_(ss, entries);
  return entries;
}

test('append writes the header once and list returns newest first', () => {
  appendChanges(
    { masterSpecs: [{ id: 'SPEC-1', name: 'Length', model: 'X4151' }] },
    { masterSpecs: [{ id: 'SPEC-1', name: 'Length v2', model: 'X4151' }] },
    1
  );
  appendChanges(
    { customerFeedback: [{ id: 'CF-1', model: 'X4151', issueItem: 'Noise' }] },
    { customerFeedback: [] },
    2
  );
  appendChanges(
    { masterSpecs: [{ id: 'SPEC-1', name: 'Length v2', model: 'X4151' }] },
    { masterSpecs: [{ id: 'SPEC-1', name: 'Length v3', model: 'X4151' }] },
    3
  );
  const header = sheet.rows[0];
  assert.deepEqual(header, api.RECORD_HISTORY_HEADERS);
  assert.equal(sheet.frozenRows, 1);

  const all = api.listRecordHistory({});
  assert.equal(all.ok, true);
  assert.equal(all.isOwner, true);
  assert.equal(all.keepPerRecord, 10);
  assert.equal(all.maxEntries, 5000);
  assert.deepEqual(all.stats, { entries: 3, rows: 3 });
  assert.deepEqual(all.entries.map((entry) => entry.revision), [3, 2, 1]);
  assert.equal(all.entries[1].action, 'deleted');
  assert.deepEqual(all.entries[2].changedFields, ['name']);

  const specs = api.listRecordHistory({ slice: 'masterSpecs' });
  assert.deepEqual(specs.entries.map((entry) => entry.revision), [3, 1]);

  const one = api.listRecordHistory({ slice: 'masterSpecs', recordId: 'SPEC-1' });
  assert.equal(one.entries.length, 2);
  assert.equal(one.entries[0].historyId, 'RH-3-masterSpecs-SPEC-1');

  const limited = api.listRecordHistory({ limit: 2 });
  assert.equal(limited.entries.length, 2);
});

test('load reassembles the old record and reports a missing entry', () => {
  const loaded = api.loadRecordHistoryEntry('RH-1-masterSpecs-SPEC-1');
  assert.equal(loaded.ok, true);
  assert.equal(loaded.entry.slice, 'masterSpecs');
  assert.equal(loaded.entry.label, 'Length');
  assert.equal(loaded.record.name, 'Length');
  assert.equal(loaded.record.model, 'X4151');

  const missing = api.loadRecordHistoryEntry('RH-99-masterSpecs-SPEC-1');
  assert.equal(missing.ok, false);
  assert.match(missing.error, /no longer available/i);
});

test('old history entries for a renamed Cpk copy list and load under its current id', () => {
  const oldId = 'CPK-RAW-X4151-RHS-ME11-TIR';
  const renamedId = `${oldId}-2026-12-01`;
  const historySheet = new FakeSheet(api.CONFIG.RECORD_HISTORY_SHEET);
  const stateSheet = new FakeSheet(api.CONFIG.STATE_SHEET);
  const oldA = sharedCpk('2026-11-13', 'BATCH-1');
  const oldB = sharedCpk('2026-12-01', 'BATCH-2', { mean: 0.006 });
  const legacyEntry = (historyId, revision, record, action) => ({
    historyId,
    revision,
    slice: 'cpkRecords',
    recordId: oldId,
    label: `X4151 · ${record.date}`,
    action,
    changedFields: '',
    savedAt: `2026-12-23T0${revision}:00:00.000Z`,
    savedBy: 'boss@minebea.co.th',
    payloadJson: JSON.stringify(record)
  });
  historySheet.rows = [
    api.RECORD_HISTORY_HEADERS.slice(),
    ...api.recordHistoryRows_([
      legacyEntry(`RH-4-cpkRecords-${oldId}`, 4, oldA, 'updated'),
      legacyEntry(`RH-5-cpkRecords-${oldId}`, 5, oldB, 'deleted')
    ])
  ];
  stateSheet.rows = [
    ['SliceKey', 'ChunkIndex', 'ChunkCount', 'UpdatedAt', 'PayloadChunk'],
    ['cpkRecords', 0, 1, '', JSON.stringify([
      sharedCpk('2026-11-13', 'BATCH-1'),
      sharedCpk('2026-12-01', 'BATCH-2', { id: renamedId, mean: 0.007 })
    ])]
  ];
  const combinedSs = {
    getOwner: () => ({ getEmail: () => 'boss@minebea.co.th' }),
    getSheetByName: (name) => {
      if (name === api.CONFIG.RECORD_HISTORY_SHEET) return historySheet;
      if (name === api.CONFIG.STATE_SHEET) return stateSheet;
      return null;
    },
    insertSheet: () => { throw new Error('no sheet should be inserted'); }
  };
  globalThis.SpreadsheetApp = { openById: () => combinedSs };
  try {
    const renamed = api.listRecordHistory({ slice: 'cpkRecords', recordId: renamedId });
    assert.equal(renamed.ok, true);
    assert.equal(renamed.entries.length, 1, 'only the renamed copy entries appear under its History button');
    assert.equal(renamed.entries[0].historyId, `RH-5-cpkRecords-${oldId}`);
    assert.equal(renamed.entries[0].recordId, renamedId, 'the old shared id is reported as the renamed id');

    const original = api.listRecordHistory({ slice: 'cpkRecords', recordId: oldId });
    assert.equal(original.entries.length, 1, 'the reading that kept the shared id keeps its own entries');
    assert.equal(original.entries[0].historyId, `RH-4-cpkRecords-${oldId}`);
    assert.equal(original.entries[0].recordId, oldId);

    const all = api.listRecordHistory({ slice: 'cpkRecords' });
    assert.deepEqual(
      all.entries.map((entry) => [entry.historyId, entry.recordId]),
      [
        [`RH-5-cpkRecords-${oldId}`, renamedId],
        [`RH-4-cpkRecords-${oldId}`, oldId]
      ]
    );

    const loadedRenamed = api.loadRecordHistoryEntry(`RH-5-cpkRecords-${oldId}`);
    assert.equal(loadedRenamed.ok, true);
    assert.equal(loadedRenamed.entry.recordId, renamedId);
    assert.equal(loadedRenamed.record.id, renamedId, 'the old copy uses the reading current id');
    assert.equal(loadedRenamed.record.date, '2026-12-01');
    assert.equal(loadedRenamed.record.mean, 0.006);

    const loadedOriginal = api.loadRecordHistoryEntry(`RH-4-cpkRecords-${oldId}`);
    assert.equal(loadedOriginal.ok, true);
    assert.equal(loadedOriginal.entry.recordId, oldId);
    assert.equal(loadedOriginal.record.date, '2026-11-13');
  } finally {
    globalThis.SpreadsheetApp = { openById: () => ss };
  }
});

test('state history grows the sheet when the next archive block needs more rows', () => {
  const historySheet = new FakeSheet(api.CONFIG.STATE_HISTORY_SHEET);
  historySheet.maxRows = 3;
  historySheet.rows = [
    ['SliceKey', 'Revision', 'ChunkIndex', 'ChunkCount', 'SavedAt', 'PayloadChunk', 'SavedBy'],
    ['tasks', 1, 0, 1, '2026-12-23T01:00:00.000Z', '{}', 'boss@minebea.co.th'],
    ['tasks', 2, 0, 1, '2026-12-23T02:00:00.000Z', '{}', 'boss@minebea.co.th']
  ];
  const historySs = fakeSpreadsheetWith(historySheet);
  api.archiveStateRevision_(historySs, 3, [
    ['tasks', 0, 1, '2026-12-23T03:00:00.000Z', '{"tasks":[]}'],
    ['projects', 0, 1, '2026-12-23T03:00:00.000Z', '{"projects":[]}']
  ]);
  assert.deepEqual(historySheet.insertRowsCalls, [{ after: 3, count: 2 }]);
  assert.equal(historySheet.maxRows, 5);
  assert.equal(historySheet.rows.length, 5);
  assert.equal(historySheet.rows[3][1], 3);
  assert.equal(historySheet.rows[4][0], 'projects');
});

test('sign-off ledger grows the sheet when the next append needs more rows', () => {
  const ledgerSheet = new FakeSheet(api.CONFIG.SIGN_OFF_SHEET);
  ledgerSheet.maxRows = 3;
  ledgerSheet.rows = [
    ['Gate', 'Program', 'Line', 'Approver', 'Role', 'Decision', 'Remark', 'Email'],
    ['G1', 'P1', 'L1', 'a@x.com', 'Engineer', 'approved', '', 'a@x.com'],
    ['G2', 'P1', 'L1', 'b@x.com', 'Engineer', 'approved', '', 'b@x.com']
  ];
  const ledgerSs = fakeSpreadsheetWith(ledgerSheet);
  api.appendSignOffLedger_(ledgerSs, [['G3', 'P1', 'L1', 'c@x.com', 'Engineer', 'approved', '', 'c@x.com']]);
  assert.deepEqual(ledgerSheet.insertRowsCalls, [{ after: 3, count: 1 }]);
  assert.equal(ledgerSheet.maxRows, 4);
  assert.equal(ledgerSheet.rows.length, 4);
  assert.equal(ledgerSheet.rows[3][0], 'G3');
});

test('record history grows the sheet when the next append needs more rows', () => {
  const recordSheet = new FakeSheet(api.CONFIG.RECORD_HISTORY_SHEET);
  recordSheet.maxRows = 2;
  recordSheet.rows = [
    api.RECORD_HISTORY_HEADERS.slice(),
    ['RH-OLD-masterSpecs-OLD']
  ];
  const recordSs = fakeSpreadsheetWith(recordSheet);
  const entries = api.recordHistoryEntries_(
    { masterSpecs: [{ id: 'SPEC-NEW', name: 'Length' }] },
    { masterSpecs: [] },
    meta(7)
  );
  api.appendRecordHistory_(recordSs, entries);
  assert.deepEqual(recordSheet.insertRowsCalls, [{ after: 2, count: 1 }]);
  assert.equal(recordSheet.maxRows, 3);
  assert.equal(recordSheet.rows.length, 3);
  assert.equal(recordSheet.rows[2][0], 'RH-7-masterSpecs-SPEC-NEW');
});

test('load refuses a copy whose chunks are incomplete', () => {
  const originalChunk = api.CONFIG.CHUNK_SIZE;
  api.CONFIG.CHUNK_SIZE = 25;
  const brokenSheet = new FakeSheet(api.CONFIG.RECORD_HISTORY_SHEET);
  const brokenSs = fakeSpreadsheetWith(brokenSheet);
  const entries = api.recordHistoryEntries_(
    { masterSpecs: [{ id: 'SPEC-BROKEN', name: 'Length', note: 'z'.repeat(80) }] },
    { masterSpecs: [] },
    meta(6)
  );
  api.appendRecordHistory_(brokenSs, entries);
  const historyId = 'RH-6-masterSpecs-SPEC-BROKEN';
  const chunkRows = brokenSheet.rows.filter((row) => row[0] === historyId);
  assert.ok(chunkRows.length > 1, 'the copy spans several chunks');
  const rowIndex = brokenSheet.rows.findIndex((row) => row[0] === historyId);
  brokenSheet.rows.splice(rowIndex + 1, 1);
  globalThis.SpreadsheetApp = { openById: () => brokenSs };
  try {
    const broken = api.loadRecordHistoryEntry(historyId);
    assert.equal(broken.ok, false);
    assert.match(broken.error, /incompletely/i);
  } finally {
    api.CONFIG.CHUNK_SIZE = originalChunk;
    globalThis.SpreadsheetApp = { openById: () => ss };
  }
});

test('a retried save cannot collide with an existing history id', () => {
  const retrySheet = new FakeSheet(api.CONFIG.RECORD_HISTORY_SHEET);
  const retrySs = fakeSpreadsheetWith(retrySheet);
  const previous = { masterSpecs: [{ id: 'SPEC-R', name: 'Old length', model: 'X4151' }] };
  const next = { masterSpecs: [{ id: 'SPEC-R', name: 'New length', model: 'X4151' }] };
  const entries = api.recordHistoryEntries_(previous, next, meta(5));
  api.appendRecordHistory_(retrySs, entries);
  api.appendRecordHistory_(retrySs, entries);
  const ids = retrySheet.rows.slice(1).map((row) => row[0]);
  assert.deepEqual(ids, ['RH-5-masterSpecs-SPEC-R', 'RH-5-masterSpecs-SPEC-R-2']);
  globalThis.SpreadsheetApp = { openById: () => retrySs };
  try {
    const first = api.loadRecordHistoryEntry('RH-5-masterSpecs-SPEC-R');
    const second = api.loadRecordHistoryEntry('RH-5-masterSpecs-SPEC-R-2');
    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    assert.equal(first.record.name, 'Old length');
    assert.equal(second.record.name, 'Old length');
    assert.equal(api.listRecordHistory({ slice: 'masterSpecs', recordId: 'SPEC-R' }).entries.length, 2);
  } finally {
    globalThis.SpreadsheetApp = { openById: () => ss };
  }
});

test('a label that looks like a formula is stored with a leading apostrophe and read back clean', () => {
  const entries = api.recordHistoryEntries_(
    { costProjects: [{ id: 'CI-9', title: '=SUM(A1:A2)' }] },
    { costProjects: [] },
    meta(4)
  );
  api.appendRecordHistory_(ss, entries);
  const row = sheet.rows.find((line) => line[0] === 'RH-4-costProjects-CI-9');
  assert.ok(row[4].startsWith("'="), 'sheet cell is not evaluated as a formula');
  const listed = api.listRecordHistory({ slice: 'costProjects', recordId: 'CI-9' });
  assert.equal(listed.entries[0].label, '=SUM(A1:A2)');
  const loaded = api.loadRecordHistoryEntry('RH-4-costProjects-CI-9');
  assert.equal(loaded.entry.label, '=SUM(A1:A2)');
});

test('prune drops old copies per record and respects the total limit', () => {
  const pruneSheet = new FakeSheet(api.CONFIG.RECORD_HISTORY_SHEET);
  const pruneSs = fakeSpreadsheetWith(pruneSheet);
  for (let revision = 1; revision <= 12; revision++) {
    const entries = api.recordHistoryEntries_(
      { products: [{ id: 'PROD-1', model: 'X4151', note: `v${revision}` }] },
      { products: [{ id: 'PROD-1', model: 'X4151', note: `v${revision + 1}` }] },
      meta(revision)
    );
    api.appendRecordHistory_(pruneSs, entries);
  }
  let ids = pruneSheet.rows.slice(1).map((row) => row[0]);
  assert.equal(ids.length, 10, 'ten copies kept for one record');
  assert.deepEqual(ids, [
    'RH-3-products-PROD-1', 'RH-4-products-PROD-1', 'RH-5-products-PROD-1',
    'RH-6-products-PROD-1', 'RH-7-products-PROD-1', 'RH-8-products-PROD-1',
    'RH-9-products-PROD-1', 'RH-10-products-PROD-1', 'RH-11-products-PROD-1',
    'RH-12-products-PROD-1'
  ]);

  for (let revision = 13; revision <= 15; revision++) {
    const entries = api.recordHistoryEntries_(
      { products: [{ id: `PROD-${revision}`, model: 'X4151' }] },
      { products: [] },
      meta(revision)
    );
    api.appendRecordHistory_(pruneSs, entries);
  }
  api.pruneRecordHistory_(pruneSheet, 10, 3);
  ids = pruneSheet.rows.slice(1).map((row) => row[0]);
  assert.deepEqual(ids, [
    'RH-13-products-PROD-13',
    'RH-14-products-PROD-14',
    'RH-15-products-PROD-15'
  ], 'the oldest copies above the total limit are dropped');
});

test('prune deletes every chunk row of a dropped copy', () => {
  const originalChunk = api.CONFIG.CHUNK_SIZE;
  api.CONFIG.CHUNK_SIZE = 30;
  try {
    const pruneSheet = new FakeSheet(api.CONFIG.RECORD_HISTORY_SHEET);
    const pruneSs = fakeSpreadsheetWith(pruneSheet);
    for (let revision = 1; revision <= 3; revision++) {
      const entries = api.recordHistoryEntries_(
        { masterSpecs: [{ id: 'SPEC-BIG', name: `Rev ${revision}`, note: 'y'.repeat(90) }] },
        { masterSpecs: [] },
        meta(revision)
      );
      api.appendRecordHistory_(pruneSs, entries);
    }
    const rowCountBefore = pruneSheet.rows.length - 1;
    assert.ok(rowCountBefore > 3, 'three copies span several chunk rows');
    api.pruneRecordHistory_(pruneSheet, 2, 100);
    const remainingIds = pruneSheet.rows.slice(1).map((row) => row[0]);
    assert.ok(!remainingIds.includes('RH-1-masterSpecs-SPEC-BIG'), 'the dropped copy has no chunk rows left');
    assert.ok(remainingIds.includes('RH-2-masterSpecs-SPEC-BIG'));
    assert.ok(remainingIds.includes('RH-3-masterSpecs-SPEC-BIG'));
    globalThis.SpreadsheetApp = { openById: () => pruneSs };
    try {
      const loaded = api.loadRecordHistoryEntry('RH-3-masterSpecs-SPEC-BIG');
      assert.equal(loaded.ok, true);
      assert.equal(loaded.record.note.length, 90);
    } finally {
      globalThis.SpreadsheetApp = { openById: () => ss };
    }
  } finally {
    api.CONFIG.CHUNK_SIZE = originalChunk;
  }
});

test('only the owner can clear the change history and clearing keeps the header', () => {
  const clearSheet = new FakeSheet(api.CONFIG.RECORD_HISTORY_SHEET);
  const clearSs = fakeSpreadsheetWith(clearSheet, 'boss@minebea.co.th');
  api.appendRecordHistory_(clearSs, api.recordHistoryEntries_(
    { masterSpecs: [{ id: 'SPEC-C1', name: 'Length', model: 'X4151' }], products: [{ id: 'PROD-C1', model: 'X4152' }] },
    { masterSpecs: [], products: [{ id: 'PROD-C1', model: 'X4152' }] },
    meta(20)
  ));
  api.appendRecordHistory_(clearSs, api.recordHistoryEntries_(
    { masterSpecs: [{ id: 'SPEC-C2', name: 'Width' }, { id: 'SPEC-C3', name: 'Height' }] },
    { masterSpecs: [] },
    meta(21)
  ));
  globalThis.SpreadsheetApp = { openById: () => clearSs };
  const previousEmail = activeEmail;
  try {
    const before = api.listRecordHistory({});
    assert.equal(before.isOwner, true);
    assert.deepEqual(before.stats, { entries: 3, rows: 3 });

    activeEmail = 'eng@minebea.co.th';
    assert.equal(api.listRecordHistory({}).isOwner, false, 'a non-owner sees no clear control');
    const refused = api.clearRecordHistory();
    assert.equal(refused.ok, false);
    assert.match(refused.error, /Only the spreadsheet owner/);
    assert.equal(clearSheet.rows.length - 1, 3, 'a non-owner cannot delete rows');

    activeEmail = previousEmail;
    lockFree = false;
    const busy = api.clearRecordHistory();
    assert.equal(busy.ok, false);
    assert.match(busy.error, /retry/i);
    assert.equal(clearSheet.rows.length - 1, 3, 'a busy lock leaves the rows intact');

    lockFree = true;
    const releasesBefore = lockReleases;
    const cleared = api.clearRecordHistory();
    assert.equal(cleared.ok, true);
    assert.equal(cleared.removedEntries, 3);
    assert.deepEqual(cleared.stats, { entries: 0, rows: 0 });
    assert.ok(lockReleases > releasesBefore, 'the script lock is released');
    assert.equal(
      clearSheet.deleteCalls.length,
      0,
      'clear must not try to delete all non-frozen rows'
    );
    assert.deepEqual(
      clearSheet.clearCalls,
      [{ row: 2, col: 1, numRows: 3, numCols: api.RECORD_HISTORY_HEADERS.length }],
      'the data rows are cleared in place across the full history width'
    );
    assert.equal(clearSheet.frozenRows, 1, 'the header row stays frozen');
    assert.deepEqual(clearSheet.rows, [api.RECORD_HISTORY_HEADERS], 'the header row stays');

    const after = api.listRecordHistory({});
    assert.equal(after.ok, true);
    assert.deepEqual(after.stats, { entries: 0, rows: 0 });
    assert.equal(after.entries.length, 0);

    const again = api.clearRecordHistory();
    assert.equal(again.ok, true, 'clearing an empty tab succeeds');
    assert.equal(again.removedEntries, 0);
    assert.deepEqual(again.stats, { entries: 0, rows: 0 });
  } finally {
    activeEmail = previousEmail;
    lockFree = true;
    globalThis.SpreadsheetApp = { openById: () => ss };
  }
});

// --- saveWorkspaceState ordering and failure --------------------------------

const saveStart = src.indexOf('function saveWorkspaceState(');
const saveEndMatch = /\r?\n}\r?\n/.exec(src.slice(saveStart));
const saveSource = src.slice(saveStart, saveStart + saveEndMatch.index + saveEndMatch[0].length) + '\nreturn saveWorkspaceState;';

function runSave(options = {}) {
  const events = [];
  const stateRows = [
    ['SliceKey', 'ChunkIndex', 'ChunkCount', 'UpdatedAt', 'PayloadChunk'],
    ['__META__', 0, 1, '2026-12-22T00:00:00.000Z', JSON.stringify({
      revision: 4, lastSavedAt: '2026-12-22T00:00:00.000Z', lastSavedBy: 'boss@minebea.co.th',
      slices: ['masterSpecs', 'products']
    })],
    ['masterSpecs', 0, 1, '2026-12-22T00:00:00.000Z', JSON.stringify([
      { id: 'SPEC-1', name: 'Old length', model: 'X4151' }
    ])],
    ['products', 0, 1, '2026-12-22T00:00:00.000Z', JSON.stringify([
      { id: 'PROD-1', model: 'X4151', familyGroup: 'MB14"' }
    ])]
  ];
  let stateWrites = 0;
  let stateClears = 0;
  const stateSheet = {
    getLastRow: () => stateRows.length,
    getDataRange: () => ({ getValues: () => stateRows.map((row) => row.slice()) }),
    clearContents: () => { stateClears += 1; events.push({ kind: 'state-clear' }); },
    getRange: (row, column, numRows, numCols) => {
      const chain = {
        setValues: (values) => {
          if (row === 1 && numCols === api.STATE_STORE_HEADERS.length) {
            stateWrites += 1;
            events.push({ kind: 'state-write', rows: values.length });
          }
          return chain;
        },
        setFontWeight: () => chain,
        setBackground: () => chain,
        setFontColor: () => chain
      };
      return chain;
    },
    setFrozenRows: () => {}
  };
  const auditRows = [];
  const auditSheet = { appendRow: (row) => { auditRows.push(row); events.push({ kind: 'audit' }); } };
  const ss = {
    getSheetByName: (name) => (name === api.CONFIG.STATE_SHEET ? stateSheet : null),
    insertSheet: () => ({})
  };
  const previousSlice_ = api.previousSlice_;
  const recordHistoryEntries_ = api.recordHistoryEntries_;
  const payload = Object.assign(
    {
      masterSpecs: [{ id: 'SPEC-1', name: 'New length', model: 'X4151' }],
      products: [{ id: 'PROD-1', model: 'X4151', familyGroup: 'MB14"' }]
    },
    options.extra || {}
  );

  const inner = new Function(
    'payloadJson', 'summary', 'expectedRevision', 'refreshMirrors', 'saveAttemptId',
    'getActiveUserEmail_', 'requireSaveActorEmail_', 'stripLegacyIdentitySettings_',
    'LockService', 'ensureAllTabs_', 'getSpreadsheet_', 'getOrCreateSheet_',
    'getExecutorEmail_', 'previousSlice_', 'authorizeWorkspaceSave_',
    'isSpreadsheetOwner_', 'spreadsheetOwnerEmail_', 'foreignSignOffEdits_',
    'signOffLedgerRows', 'ledgerRowCount_', 'readLedgerExpectation_',
    'appendSignOffLedgerOnce_', 'archiveStateRevision_',
    'recordHistoryEntries_', 'appendRecordHistory_',
    'markSignOffAttemptCommitted_', 'syncMirrorSheets_', 'markMirrorsRefreshed_',
    'safeSheetRow_', 'markLedgerExpectation_', 'errorMessage_', 'newSaveAttemptId_',
    'CONFIG', 'PERSISTED_SLICES', 'STATE_STORE_HEADERS', 'GATE_LEDGER_LABELS',
    'RECORD_HISTORY_SLICES', 'duplicateCpkRecordIds_',
    saveSource
  )(
    payload,
    'test save',
    4,
    true,
    'attempt-1',
    () => 'boss@minebea.co.th',
    (email) => String(email || '').trim(),
    (settings) => settings,
    { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    () => {},
    () => ss,
    (spreadsheet, name) => {
      if (name === api.CONFIG.STATE_SHEET) return stateSheet;
      if (name === api.CONFIG.AUDIT_SHEET) return auditSheet;
      return { getLastRow: () => 0 };
    },
    () => '',
    previousSlice_,
    () => ({ ok: true, isOwner: false, actorName: 'Boss', actorRole: 'Engineering Manager' }),
    () => false,
    () => '',
    () => [],
    () => [],
    () => 0,
    () => 0,
    () => 0,
    () => { events.push({ kind: 'state-archive' }); },
    recordHistoryEntries_,
    (spreadsheet, entries) => {
      events.push({ kind: 'record-history', entries });
      if (options.historyThrows) throw new Error('history tab locked');
      return entries.length;
    },
    () => {},
    () => {},
    () => {},
    api.safeSheetRow_,
    () => {},
    api.errorMessage_,
    () => 'attempt-1',
    api.CONFIG,
    api.PERSISTED_SLICES,
    api.STATE_STORE_HEADERS,
    api.GATE_LEDGER_LABELS,
    api.RECORD_HISTORY_SLICES,
    api.duplicateCpkRecordIds_
  );

  let result = null;
  let error = null;
  try {
    result = inner(JSON.stringify(payload), 'test save', 4, true, 'attempt-1');
  } catch (err) {
    error = err;
  }
  return { result, error, events, stateWrites, stateClears, auditRows };
}

test('save writes the old copy before the state commit', () => {
  const run = runSave();
  assert.equal(run.result.ok, true);
  const historyIndex = run.events.findIndex((event) => event.kind === 'record-history');
  const stateWriteIndex = run.events.findIndex((event) => event.kind === 'state-write');
  assert.ok(historyIndex >= 0, 'record history was written');
  assert.ok(stateWriteIndex > historyIndex, 'history comes before the state write');
  const history = run.events[historyIndex].entries;
  assert.equal(history.length, 1, 'only the changed master spec is kept');
  assert.equal(history[0].recordId, 'SPEC-1');
  assert.equal(history[0].action, 'updated');
  assert.equal(JSON.parse(history[0].payloadJson).name, 'Old length');
  assert.equal(history[0].revision, 5);
});

test('a failed history write refuses the save and leaves the state untouched', () => {
  const run = runSave({ historyThrows: true });
  assert.ok(run.error, 'save throws');
  assert.match(run.error.message, /Save refused: record history could not be written/);
  assert.match(run.error.message, /history tab locked/);
  assert.match(run.error.message, /No workspace change was saved/);
  assert.equal(run.stateWrites, 0, 'the state was not written');
  assert.equal(run.stateClears, 0, 'the state sheet was not cleared');
  assert.equal(run.auditRows.length, 0, 'no audit row was appended');
  assert.ok(run.events.some((event) => event.kind === 'record-history'), 'the history write was attempted');
  assert.ok(!run.events.some((event) => event.kind === 'state-archive'), 'no whole-state archive after the refusal');
});

test('duplicate Cpk record ids are reported once each', () => {
  const duplicates = api.duplicateCpkRecordIds_({
    cpkRecords: [
      { id: 'CPK-1' },
      { id: 'CPK-2' },
      { id: 'CPK-1' },
      { id: ' CPK-1 ' },
      { id: '' },
      null,
      { id: 'CPK-3' }
    ]
  });
  assert.deepEqual(duplicates, ['CPK-1']);
  assert.deepEqual(api.duplicateCpkRecordIds_({ projects: [] }), []);
  assert.deepEqual(api.duplicateCpkRecordIds_(null), []);
});

test('a save with duplicate Cpk record ids is refused before anything is written', () => {
  const run = runSave({
    extra: {
      cpkRecords: [
        { id: 'CPK-1', model: 'X4151', date: '2026-11-13' },
        { id: 'CPK-1', model: 'X4151', date: '2026-12-01' }
      ]
    }
  });
  assert.ok(run.error, 'save throws');
  assert.match(run.error.message, /Save refused: Cpk readings must have unique IDs/);
  assert.match(run.error.message, /CPK-1/);
  assert.match(run.error.message, /No workspace change was saved/);
  assert.equal(run.stateWrites, 0, 'the state was not written');
  assert.equal(run.stateClears, 0, 'the state sheet was not cleared');
  assert.equal(run.auditRows.length, 0, 'no audit row was appended');
  assert.ok(!run.events.some((event) => event.kind === 'record-history'), 'no history write was attempted');
  assert.ok(!run.events.some((event) => event.kind === 'state-archive'), 'no state archive was written');
});

test('a save with unique Cpk record ids still passes the check', () => {
  const run = runSave({
    extra: {
      cpkRecords: [
        { id: 'CPK-1', model: 'X4151', date: '2026-11-13' },
        { id: 'CPK-2', model: 'X4151', date: '2026-12-01' }
      ]
    }
  });
  assert.equal(run.error, null);
  assert.equal(run.result.ok, true);
});

if (failures > 0) {
  console.error(`${failures} record history check(s) failed.`);
  process.exit(1);
}
console.log('PASS record history server');
