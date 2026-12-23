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
  `${part1.slice(helperStart, helperEnd)}\nreturn { RECORD_HISTORY_TYPES, mergeRestoredRecord };`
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
