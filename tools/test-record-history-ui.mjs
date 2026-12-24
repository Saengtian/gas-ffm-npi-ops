/**
 * Checks the client-side restore helper and that the history controls are
 * wired for every covered record type.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const part1 = readFileSync('Part1_Data.html', 'utf8');
const part2 = readFileSync('Part2_App.html', 'utf8');
const part3 = readFileSync('Part3_ViewsA.html', 'utf8');
const part4 = readFileSync('Part4_ViewsB.html', 'utf8');
const part5 = readFileSync('Part5_Modules.html', 'utf8');
const code = readFileSync('Code.js', 'utf8');

let failures = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    failures += 1;
  }
}

const helperStart = part1.indexOf('const RECORD_HISTORY_TYPES =');
const helperEnd = part1.indexOf('function triggerCsvDownload(');
assert.ok(helperStart >= 0 && helperEnd > helperStart, 'restore helper found in Part1_Data.html');
const ui = new Function(
  `${part1.slice(helperStart, helperEnd)}\nreturn { RECORD_HISTORY_TYPES, mergeRestoredRecord, findRestoredRecord, recordHistoryCompareFields, recordHistoryValueText };`
)();

const serverSlices = new Function(
  `${code.slice(code.indexOf('const RECORD_HISTORY_SLICES ='), code.indexOf('const RECORD_HISTORY_HEADERS ='))}
  return RECORD_HISTORY_SLICES;`
)();

const langStart = part1.indexOf('const LANGUAGE_MESSAGES = {');
const langEnd = part1.indexOf('\n};', langStart);
const table = new Function(`return ${part1.slice(langStart + 'const LANGUAGE_MESSAGES = '.length, langEnd + 2)}`)();

check('client and server cover the same record types in the same order', () => {
  assert.deepEqual(ui.RECORD_HISTORY_TYPES, serverSlices);
  assert.equal(serverSlices.length, 10);
});

check('every covered record type has a label in all three languages', () => {
  for (const slice of serverSlices) {
    const key = `history.slice.${slice}`;
    for (const lang of ['en', 'th', 'ja']) {
      assert.ok(table[lang][key], `${lang} is missing ${key}`);
    }
  }
});

check('restoring an old copy replaces the record in place', () => {
  const payload = {
    masterSpecs: [
      { id: 'SPEC-1', name: 'Length', usl: 12 },
      { id: 'SPEC-2', name: 'Width', usl: 8 }
    ],
    products: [{ id: 'PROD-1', model: 'X4151' }]
  };
  const oldCopy = { id: 'SPEC-1', name: 'Length', usl: 11 };
  const next = ui.mergeRestoredRecord(payload, 'masterSpecs', oldCopy);
  assert.ok(next, 'a valid copy returns a payload');
  assert.equal(next.masterSpecs.length, 2, 'no duplicate record is added');
  assert.equal(next.masterSpecs[0].usl, 11, 'the old values are back');
  assert.equal(next.masterSpecs[1].name, 'Width', 'other records are unchanged');
  assert.deepEqual(next.products, payload.products, 'other record types are unchanged');
  assert.equal(payload.masterSpecs[0].usl, 12, 'the input payload is not mutated');
});

check('restoring a deleted record adds it back', () => {
  const payload = { customerFeedback: [{ id: 'CF-1', issueItem: 'Noise' }] };
  const oldCopy = { id: 'CF-2', issueItem: 'No spin', model: 'X4151' };
  const next = ui.mergeRestoredRecord(payload, 'customerFeedback', oldCopy);
  assert.equal(next.customerFeedback.length, 2);
  assert.deepEqual(next.customerFeedback[1], oldCopy);
  assert.equal(next.customerFeedback[0].id, 'CF-1');
});

check('restoring into an empty or missing slice adds the record', () => {
  const next = ui.mergeRestoredRecord({}, 'tasks', { id: 'TSK-7', title: 'Build' });
  assert.deepEqual(next.tasks, [{ id: 'TSK-7', title: 'Build' }]);
});

check('restoring an old Cpk copy with a reused id targets its own reading', () => {
  const payload = {
    cpkRecords: [
      { id: 'CPK-LEGACY', model: 'X4151', phase: 'EVT', side: 'RHS', config: 'ME11', specId: 'SPEC-1', date: '2026-11-13', mean: 0.005 },
      { id: 'CPK-LEGACY-2026-12-01', model: 'X4151', phase: 'EVT', side: 'RHS', config: 'ME11', specId: 'SPEC-1', date: '2026-12-01', mean: 0.007 }
    ]
  };
  const oldCopy = { id: 'CPK-LEGACY', model: 'X4151', phase: 'EVT', side: 'RHS', config: 'ME11', specId: 'SPEC-1', date: '2026-12-01', mean: 0.006 };
  const next = ui.mergeRestoredRecord(payload, 'cpkRecords', oldCopy);
  assert.ok(next, 'the old copy is accepted');
  assert.equal(next.cpkRecords.length, 2, 'no second reading is added');
  assert.equal(next.cpkRecords[0].mean, 0.005, 'the other reading keeps its values');
  assert.equal(next.cpkRecords[1].id, 'CPK-LEGACY-2026-12-01', 'the current id stays');
  assert.equal(next.cpkRecords[1].mean, 0.006, 'the old value returns to its own reading');
});

check('restoring a deleted Cpk reading whose old id is reused gets a new id', () => {
  const payload = {
    cpkRecords: [
      { id: 'CPK-LEGACY', model: 'X4151', phase: 'EVT', side: 'RHS', config: 'ME11', specId: 'SPEC-1', date: '2026-11-13', mean: 0.005 }
    ]
  };
  const oldCopy = { id: 'CPK-LEGACY', model: 'X4151', phase: 'EVT', side: 'RHS', config: 'ME11', specId: 'SPEC-1', date: '2026-12-01', mean: 0.006 };
  const next = ui.mergeRestoredRecord(payload, 'cpkRecords', oldCopy);
  assert.equal(next.cpkRecords.length, 2);
  assert.equal(next.cpkRecords[0].mean, 0.005, 'the existing reading is not replaced');
  assert.equal(next.cpkRecords[1].id, 'CPK-LEGACY-2', 'the added reading gets a free id');
  assert.equal(new Set(next.cpkRecords.map((r) => r.id)).size, 2);
});

check('current record lookup finds a record by trimmed id and returns null when deleted', () => {
  const payload = { masterSpecs: [{ id: 'SPEC-1', name: 'Length' }], gateRecords: { P1: {} } };
  assert.equal(ui.findRestoredRecord(payload, 'masterSpecs', ' SPEC-1 '), payload.masterSpecs[0]);
  assert.equal(ui.findRestoredRecord(payload, 'masterSpecs', 'SPEC-9'), null);
  assert.equal(ui.findRestoredRecord(payload, 'gateRecords', 'P1'), null, 'unsupported types are not searched');
  assert.equal(ui.findRestoredRecord(null, 'masterSpecs', 'SPEC-1'), null);
});

check('an old Cpk copy compares with the renamed reading that has the same reading cell', () => {
  const oldId = 'CPK-LEGACY';
  const renamedId = 'CPK-LEGACY-2026-12-01';
  const oldA = { id: oldId, model: 'X4151', phase: 'EVT', side: 'RHS', config: 'ME11', specId: 'SPEC-1', date: '2026-11-13', mean: 0.005 };
  const currentA = { ...oldA };
  const oldB = { id: oldId, model: 'X4151', phase: 'EVT', side: 'RHS', config: 'ME11', specId: 'SPEC-1', date: '2026-12-01', mean: 0.006 };
  const currentB = { ...oldB, id: renamedId, mean: 0.007 };
  const payload = { cpkRecords: [currentA, currentB] };
  assert.equal(
    ui.findRestoredRecord(payload, 'cpkRecords', oldId, oldB),
    currentB,
    'the old copy with the shared id compares with the renamed reading, not the first reading'
  );
  assert.equal(ui.findRestoredRecord(payload, 'cpkRecords', renamedId, oldB), currentB);
  assert.equal(
    ui.findRestoredRecord(payload, 'cpkRecords', oldId, { ...oldB, date: '2026-10-01' }),
    null,
    'a deleted reading with a reused old id is missing now, not another reading'
  );
});

check('comparison lists changed fields with current and old values', () => {
  const current = { id: 'SPEC-1', name: 'Length v2', usl: 12, note: { a: 1 }, extra: '' };
  const old = { id: 'SPEC-1', name: 'Length', usl: 10.5, note: { a: 2 }, removed: true };
  const rows = ui.recordHistoryCompareFields(current, old);
  assert.deepEqual(rows.map((row) => row.field), ['extra', 'name', 'note', 'removed', 'usl']);
  const byField = Object.fromEntries(rows.map((row) => [row.field, row]));
  assert.equal(byField.name.current, 'Length v2');
  assert.equal(byField.name.old, 'Length');
  assert.equal(byField.usl.current, '12');
  assert.equal(byField.usl.old, '10.5');
  assert.equal(byField.note.current, '{"a":1}');
  assert.equal(byField.note.old, '{"a":2}');
  assert.equal(byField.removed.current, '\u2014');
  assert.equal(byField.removed.old, 'true');
  assert.equal(byField.extra.current, '\u2014');
  assert.equal(byField.extra.old, '\u2014');
  assert.deepEqual(ui.recordHistoryCompareFields({ id: '1', a: 1 }, { id: '1', a: 1 }), [], 'same record shows no changed fields');
  assert.deepEqual(
    ui.recordHistoryCompareFields({ id: '1', detail: { a: 1, b: { c: 2, d: 3 } } }, { id: '1', detail: { b: { d: 3, c: 2 }, a: 1 } }),
    [],
    'nested key order alone is not a change'
  );
  assert.equal(
    ui.recordHistoryCompareFields({ id: '1', list: [1, 2] }, { id: '1', list: [2, 1] }).length,
    1,
    'array order still counts as a change'
  );
  assert.deepEqual(
    ui.recordHistoryCompareFields(null, { id: 'CF-1', issueItem: 'Noise' }).map((row) => row.field),
    ['id', 'issueItem'],
    'a deleted record lists every old field'
  );
  const many = {};
  for (let i = 0; i < 50; i++) many[`k${i}`] = i;
  assert.equal(ui.recordHistoryCompareFields({}, many).length, 40, 'long records are capped');
});

check('new history text exists in all three languages', () => {
  const keys = [
    'history.notCovered', 'history.storage', 'history.compareTitle', 'history.compareField',
    'history.compareCurrent', 'history.compareOld', 'history.compareMissing', 'history.compareSame',
    'history.clear', 'history.clearConfirm', 'history.clearYes', 'history.clearing',
    'history.cleared', 'history.clearFailed'
  ];
  for (const key of keys) {
    for (const lang of ['en', 'th', 'ja']) {
      assert.ok(table[lang][key], `${lang} is missing ${key}`);
    }
  }
});

check('a bad copy or an unsupported record type is refused', () => {
  assert.equal(ui.mergeRestoredRecord({}, 'gateRecords', { id: 'P1' }), null, 'sign-off data is not restorable');
  assert.equal(ui.mergeRestoredRecord({}, 'settings', { theme: 'dark' }), null, 'settings are not restorable');
  assert.equal(ui.mergeRestoredRecord({}, 'teamMembers', { id: 'TM-1' }), null, 'roster is not restorable');
  assert.equal(ui.mergeRestoredRecord({}, 'products', null), null);
  assert.equal(ui.mergeRestoredRecord({}, 'products', []), null);
  assert.equal(ui.mergeRestoredRecord({}, 'products', { model: 'X4151' }), null, 'a record without an id is refused');
  assert.equal(ui.mergeRestoredRecord({}, 'products', { id: '   ', model: 'X4151' }), null);
});

check('every covered record type has a row History action wired from the app', () => {
  for (const slice of serverSlices) {
    assert.ok(
      part2.includes(`openRecordHistory('${slice}'`),
      `no row History action opens ${slice} history`
    );
  }
});

check('the app opens, lists, loads and restores history through the server', () => {
  assert.match(part2, /\.listRecordHistory\(filter\)/);
  assert.match(part2, /\.loadRecordHistoryEntry\(historyId\)/);
  assert.match(part2, /mergeRestoredRecord\(buildWorkspacePayload\(\), meta\.slice, panel\.record\)/);
  assert.match(part2, /pushToGoogleSheet\(/);
  assert.match(part2, /<RecordHistoryPanel/);
  assert.match(part2, /onOpenRecordHistory=\{\(\) => openRecordHistory\(\)\}/);
});

check('row History buttons are present in the record lists and dialogs', () => {
  assert.ok((part5.match(/<RecordHistoryButton/g) || []).length >= 5, 'cost, feedback, internal FACA, products (table and cards)');
  assert.ok((part3.match(/<RecordHistoryButton/g) || []).length >= 3, 'production records, master specs, programs');
  assert.ok((part4.match(/<RecordHistoryButton/g) || []).length >= 1, 'master processes');
  assert.match(part4, /function CpkReadingModal\([^\n]*onHistory/);
  assert.match(part4, /function TaskDetailDrawer\([^\n]*onHistory/);
});

check('the panel compares old and current fields and offers owner-only clear', () => {
  assert.match(part5, /recordHistoryCompareFields\(currentRecord, record\)/);
  assert.match(part5, /data-history-compare/);
  assert.match(part5, /history\.compareMissing/);
  assert.match(part5, /history\.notCovered/);
  assert.match(part5, /history\.clearConfirm/);
  assert.match(part5, /isOwner && stats && stats\.entries > 0/);
  assert.match(part2, /findRestoredRecord\(buildWorkspacePayload\(\), recordHistory\.selectedMeta\.slice, recordHistory\.selectedMeta\.recordId, recordHistory\.record\)/);
  assert.match(part2, /\.clearRecordHistory\(\)/);
  assert.match(part2, /isOwner: res\?\.isOwner === true/);
  const clearStart = code.indexOf('function clearRecordHistory()');
  const clearEnd = code.indexOf('\n}\n', clearStart);
  const clear = code.slice(clearStart, clearEnd);
  assert.ok(clearStart > 0, 'clearRecordHistory is on the server');
  assert.match(clear, /isSpreadsheetOwner_\(ss, getActiveUserEmail_\(\)\)/);
  assert.match(clear, /LockService\.getScriptLock\(\)/);
  assert.match(clear, /sheet\.getRange\(2, 1, count, RECORD_HISTORY_HEADERS\.length\)\.clearContent\(\)/);
  assert.doesNotMatch(clear, /deleteRows|deleteRow\(/, 'clear must not delete all non-frozen rows');
});

check('the server protects the record history tab and writes it before the state', () => {
  assert.match(code, /RECORD_HISTORY_SHEET: '_FFM_RECORD_HISTORY'/);
  assert.match(code, /protectManagedTab_\(ss, CONFIG\.RECORD_HISTORY_SHEET/);
  const saveStart = code.indexOf('function saveWorkspaceState(');
  const saveEnd = code.indexOf('\n}\n', saveStart);
  const save = code.slice(saveStart, saveEnd);
  const historyCall = save.indexOf('appendRecordHistory_(ss, recordEntries)');
  const archiveCall = save.indexOf('archiveStateRevision_(ss, prevRevision, previousRows)');
  const stateWrite = save.indexOf('writeStateRows(rows)');
  assert.ok(historyCall > 0 && archiveCall > 0 && stateWrite > 0, 'history, archive and state write are in saveWorkspaceState');
  assert.ok(historyCall < archiveCall && archiveCall < stateWrite, 'history is written before the whole-state archive and the state commit');
});

if (failures > 0) {
  console.error(`${failures} change history UI check(s) failed.`);
  process.exit(1);
}
console.log('PASS record history UI');
