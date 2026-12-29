import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataSrc = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');
const viewsSrc = readFileSync(ROOT + '/Part3_ViewsA.html', 'utf8').replace(/\r\n/g, '\n');
const viewsBSrc = readFileSync(ROOT + '/Part4_ViewsB.html', 'utf8').replace(/\r\n/g, '\n');
const appSrc = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');

/** Slice one top-level `function NAME(...) { ... }` out of a source part. */
function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found in source`);
  const end = src.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return src.slice(start, end + 2);
}

const api = new Function(
  [
    extractFunction(dataSrc, 'parseIsoDate'),
    extractFunction(dataSrc, 'addDaysIso'),
    extractFunction(dataSrc, 'diffDaysIso'),
    extractFunction(dataSrc, 'isoDateParts'),
    extractFunction(dataSrc, 'holidayTypeMap'),
    extractFunction(dataSrc, 'walkBackWorkingDays'),
    extractFunction(dataSrc, 'getDefaultScheduleForRow'),
    extractFunction(dataSrc, 'withDerivedBbr'),
    extractFunction(dataSrc, 'realignScheduleToStandard'),
    'return { addDaysIso, diffDaysIso, getDefaultScheduleForRow, withDerivedBbr, realignScheduleToStandard };'
  ].join('\n')
)();

const { diffDaysIso, getDefaultScheduleForRow, withDerivedBbr, realignScheduleToStandard } = api;

const project = { mihDate: '2027-01-12' };
const row = { fatpMih: '2027-01-12' };
const schedule = getDefaultScheduleForRow(project, row);

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${label}`);
}

check('the default schedule carries a bbr date', () => {
  assert.match(schedule.bbr || '', /^\d{4}-\d{2}-\d{2}$/);
});

check('BRR sits one week before MBO', () => {
  assert.equal(diffDaysIso(schedule.brrEnd, schedule.mboStart), 7);
});

check('BBR sits one week before BRR', () => {
  assert.equal(diffDaysIso(schedule.bbr, schedule.brrEnd), 7);
});

check('Preparation is the 60-day task ending at BBR', () => {
  assert.equal(diffDaysIso(schedule.prepStart, schedule.bbr) + 1, 60);
});

check('a legacy override without bbr gains it one week before its brrEnd', () => {
  const legacy = { prepStart: '2026-11-01', brrEnd: '2026-12-20', mboStart: '2026-12-27' };
  const derived = withDerivedBbr(legacy);
  assert.equal(derived.bbr, '2026-12-13');
  assert.equal(derived.brrEnd, '2026-12-20');
});

check('an explicit bbr is never overwritten', () => {
  const own = { bbr: '2026-12-01', brrEnd: '2026-12-20' };
  assert.equal(withDerivedBbr(own).bbr, '2026-12-01');
});

check('the prep stage bar is the Preparation task ending at BBR', () => {
  assert.match(dataSrc, /id: 'prep',\s*\n\s*label: 'Preparation',/);
  assert.match(dataSrc, /startKey: 'prepStart',\s*\n\s*endKey: 'bbr',/);
});

check('bbr is in the timeline fields', () => {
  assert.match(dataSrc, /const SCHEDULE_TIMELINE_FIELDS = \[\s*\n\s*'prepStart',\s*\n\s*'bbr',/);
});

check('the BBR gate falls due on the BBR milestone', () => {
  assert.match(dataSrc, /bbr: 'bbr',/);
});

check('the timeline draws BBR and BRR milestone markers opening their gates', () => {
  assert.match(dataSrc, /gateId: 'bbr',/);
  assert.match(dataSrc, /gateId: 'brr',/);
  assert.match(viewsSrc, /onOpenGate\(project\.id, taskRow\.gateId, driverLineKey\)/);
});

check('the schedule editor offers a BBR date', () => {
  assert.match(viewsBSrc, /\{ gateId: 'bbr', fields: \[\{ key: 'bbr', label: 'BBR' \}\] \}/);
  assert.match(viewsBSrc, /aria-label=\{field\.label\}/);
  assert.match(viewsBSrc, /withDerivedBbr\(\{ \.\.\.target\.schedule \}\)/);
});

check('realigning a legacy override restores the standard spacing', () => {
  const legacy = {
    prepStart: '2026-12-14', brrEnd: '2026-12-19', mboStart: '2026-12-20',
    mboEnd: '2026-12-26', mainStart: '2026-12-27', mainEnd: '2027-01-05',
    oqcStart: '2027-01-06', oqcEnd: '2027-01-07',
    dataStart: '2027-01-08', dataEnd: '2027-01-08',
    etd: '2026-12-24', mih: '2026-12-28', pbr: '2027-01-01'
  };
  const standard = realignScheduleToStandard(withDerivedBbr(legacy));
  assert.equal(standard.brrEnd, '2026-12-13');
  assert.equal(standard.bbr, '2026-12-06');
  assert.equal(standard.prepStart, '2026-10-08');
  assert.equal(standard.pbr, '2027-01-15');
  assert.equal(diffDaysIso(standard.prepStart, standard.bbr) + 1, 60);
  assert.equal(diffDaysIso(standard.bbr, standard.brrEnd), 7);
  assert.equal(diffDaysIso(standard.brrEnd, standard.mboStart), 7);
  assert.equal(diffDaysIso(standard.dataEnd, standard.pbr), 7);
  // Anchors and untouched stages stay exactly as saved.
  assert.equal(standard.mboStart, '2026-12-20');
  assert.equal(standard.etd, '2026-12-24');
  assert.equal(standard.mih, '2026-12-28');
  assert.equal(standard.mainStart, '2026-12-27');
});

check('an already-standard schedule realigns to itself', () => {
  const standard = realignScheduleToStandard(schedule);
  ['prepStart', 'bbr', 'brrEnd', 'pbr'].forEach((field) => {
    assert.equal(standard[field], schedule[field]);
  });
});

check('without an MBO start, BRR keeps its date and BBR derives from it', () => {
  const noMbo = realignScheduleToStandard({ brrEnd: '2026-12-20', etd: '2026-12-24', pbr: '2026-12-31' });
  assert.equal(noMbo.brrEnd, '2026-12-20');
  assert.equal(noMbo.bbr, '2026-12-13');
  assert.equal(noMbo.pbr, '2026-12-31', 'PBR stays when no Data summary date exists');
  assert.equal(realignScheduleToStandard(null), null);
});

check('the timeline offers a one-click realign of saved schedules', () => {
  assert.match(viewsSrc, /tr\('timeline\.realign'\)/);
  assert.match(viewsSrc, /onRealignSchedules/);
  assert.match(appSrc, /onRealignSchedules=\{handleRealignSchedules\}/);
  assert.match(appSrc, /const handleRealignSchedules = \(\) =>/);
});

console.log(`\n${passed} checks passed.`);
