import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataSrc = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');
const appSrc = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');
const viewsSrc = readFileSync(ROOT + '/Part3_ViewsA.html', 'utf8').replace(/\r\n/g, '\n');
const modalSrc = readFileSync(ROOT + '/Part4_ViewsB.html', 'utf8').replace(/\r\n/g, '\n');

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found in source`);
  const end = src.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return src.slice(start, end + 2);
}

const api = new Function(
  [
    extractFunction(dataSrc, 'ganttMilestoneDateField'),
    extractFunction(dataSrc, 'ganttScheduleWithDateOverride'),
    extractFunction(dataSrc, 'ganttIndividualScheduleSave'),
    'return { ganttMilestoneDateField, ganttScheduleWithDateOverride, ganttIndividualScheduleSave };'
  ].join('\n')
)();

const FIELDS = [
  'prepStart', 'bbr', 'brrEnd', 'mboStart', 'mboEnd', 'mainStart',
  'mainEnd', 'oqcStart', 'oqcEnd', 'etd', 'mih', 'pbr'
];
const base = {
  prepStart: '2026-11-01',
  bbr: '2026-12-15',
  brrEnd: '2026-12-22',
  mboStart: '2026-12-29',
  mboEnd: '2026-12-30',
  mainStart: '2026-12-31',
  mainEnd: '2027-01-05',
  oqcStart: '2027-01-06',
  oqcEnd: '2027-01-07',
  etd: '2027-01-10',
  mih: '2027-01-15',
  pbr: '2027-01-17'
};

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

function assertOnlyFieldChanged(before, after, changedKey, expectedValue) {
  FIELDS.forEach((key) => {
    if (key === changedKey) {
      assert.equal(after[key], expectedValue, `${key} must carry the edited date`);
    } else {
      assert.equal(after[key], before[key], `${key} must stay unchanged`);
    }
  });
}

check('each milestone maps to its own schedule field', () => {
  assert.deepEqual(api.ganttMilestoneDateField('BBR'), { key: 'bbr', label: 'BBR' });
  assert.deepEqual(api.ganttMilestoneDateField('BRR'), { key: 'brrEnd', label: 'BRR End' });
  assert.deepEqual(api.ganttMilestoneDateField('OK2S'), { key: 'ok2sEnd', label: 'OK2S End' });
  assert.deepEqual(api.ganttMilestoneDateField('PBR'), { key: 'pbr', label: 'PBR Target' });
  assert.equal(api.ganttMilestoneDateField('OTHER'), null);
});

check('saving one milestone date changes only that field', () => {
  [
    ['BBR', 'bbr', '2026-12-18'],
    ['BRR', 'brrEnd', '2026-12-24'],
    ['OK2S', 'ok2sEnd', '2027-01-08'],
    ['PBR', 'pbr', '2027-01-19']
  ].forEach(([kind, key, edited]) => {
    const target = { kind: 'milestone', milestoneKind: kind, schedule: base };
    const form = { ...base, [key]: edited };
    const saved = api.ganttIndividualScheduleSave(target, base, form);
    assert.ok(saved, `${kind} save returned no schedule`);
    assertOnlyFieldChanged(base, saved, key, edited);
  });
  assert.equal(base.bbr, '2026-12-15', 'the current schedule input must not change');
});

check('saving one shipment date keeps every line\'s other dates', () => {
  const target = { kind: 'shipment', schedule: base };
  const firstLine = { ...base };
  const secondLine = {
    ...base,
    prepStart: '2026-10-25',
    bbr: '2026-12-08',
    brrEnd: '2026-12-15',
    mboStart: '2026-12-22',
    mih: '2027-01-20',
    pbr: '2027-01-22'
  };
  const etdForm = { ...base, etd: '2027-01-12' };
  const savedFirst = api.ganttIndividualScheduleSave(target, firstLine, etdForm);
  assertOnlyFieldChanged(firstLine, savedFirst, 'etd', '2027-01-12');
  const savedSecond = api.ganttIndividualScheduleSave(target, secondLine, etdForm);
  assertOnlyFieldChanged(secondLine, savedSecond, 'etd', '2027-01-12');

  const mihForm = { ...base, mih: '2027-01-18' };
  const savedMih = api.ganttIndividualScheduleSave(target, secondLine, mihForm);
  assertOnlyFieldChanged(secondLine, savedMih, 'mih', '2027-01-18');
});

check('an unchanged shipment form saves nothing', () => {
  const target = { kind: 'shipment', schedule: base };
  assert.equal(api.ganttIndividualScheduleSave(target, base, { ...base }), null);
});

check('an unchanged milestone form saves nothing', () => {
  const target = { kind: 'milestone', milestoneKind: 'BBR', schedule: base };
  assert.equal(api.ganttIndividualScheduleSave(target, base, { ...base }), null);
});

check('shipment date overrides show in ETD and MIH only', () => {
  const row = { kind: 'shipment', dateOverridden: true };
  const shown = api.ganttScheduleWithDateOverride(row, base, '2027-01-12', '2027-01-18');
  assert.equal(shown.etd, '2027-01-12');
  assert.equal(shown.mih, '2027-01-18');
  FIELDS.filter((key) => key !== 'etd' && key !== 'mih').forEach((key) => {
    assert.equal(shown[key], base[key], `${key} must stay unchanged`);
  });
});

check('the modal and save path use the individual field helpers', () => {
  const modalStart = modalSrc.indexOf('function EditScheduleModal(');
  const modal = modalSrc.slice(modalStart, modalSrc.indexOf('function ApproverSignOffModal(', modalStart));
  assert.ok(modal.includes('ganttMilestoneDateField(target.milestoneKind)'), 'modal must map milestone with the helper');
  assert.ok(modal.includes('id="gantt-task-etd"'), 'shipment ETD input missing');
  assert.ok(modal.includes('id="gantt-task-mih"'), 'shipment MIH input missing');
  const saveStart = appSrc.indexOf('const handleSaveTask = (target, scheduleForm, metaPatch, options = {}) =>');
  const saveEnd = appSrc.indexOf('// Task modal opener', saveStart);
  const save = appSrc.slice(saveStart, saveEnd === -1 ? saveStart + 9000 : saveEnd);
  assert.ok(save.includes('ganttIndividualScheduleSave('), 'save path must use the individual schedule helper');
  assert.ok(save.includes('handleDragReschedule(projectId, moves)'), 'individual saves must use the batch schedule saver');
  const openStart = viewsSrc.indexOf('const openTaskModal = (projectArg, taskRow) =>');
  const open = viewsSrc.slice(openStart, openStart + 3400);
  assert.ok(open.includes('taskRow.kind === \'shipment\''), 'shipment modal must show its date override');
  const clickStart = viewsSrc.indexOf('const handleBarClick = () =>');
  const click = viewsSrc.slice(clickStart, clickStart + 800);
  assert.ok(click.includes("taskRow.kind === 'shipment'"), 'shipment bar click must open the task modal');
});

check('a build summary save keeps its build name in modal, CSV and screen reader labels', () => {
  const labelStart = viewsSrc.indexOf('const taskRowLabel = (r) =>');
  const labelBlock = viewsSrc.slice(labelStart, labelStart + 180);
  assert.ok(labelStart !== -1, 'taskRowLabel not found');
  assert.ok(!labelBlock.includes('configChips'), 'summary labels must not use config chips');
  assert.ok(labelBlock.includes('r.label'), 'labels must use the row label');
  const openStart = viewsSrc.indexOf('const openTaskModal = (projectArg, taskRow) =>');
  const open = viewsSrc.slice(openStart, openStart + 3400);
  assert.ok(open.includes('label: taskRowLabel(taskRow)'), 'summary modal must use the shared task label');
});

check('OK2S edits are compared as a real schedule change', () => {
  const match = dataSrc.match(/const SCHEDULE_TIMELINE_FIELDS = \[([\s\S]*?)\];/);
  assert.ok(match, 'SCHEDULE_TIMELINE_FIELDS not found');
  assert.ok(match[1].includes("'ok2sEnd'"), 'ok2sEnd must be compared so OK2S saves are kept');
});

console.log(`\ntest-gantt-individual-save: ${passed} checks passed`);
