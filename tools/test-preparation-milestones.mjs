import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataSrc = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');
const viewsSrc = readFileSync(ROOT + '/Part3_ViewsA.html', 'utf8').replace(/\r\n/g, '\n');
const viewsBSrc = readFileSync(ROOT + '/Part4_ViewsB.html', 'utf8').replace(/\r\n/g, '\n');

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
    extractFunction(dataSrc, 'getDefaultScheduleForRow'),
    extractFunction(dataSrc, 'withDerivedBbr'),
    'return { addDaysIso, diffDaysIso, getDefaultScheduleForRow, withDerivedBbr };'
  ].join('\n')
)();

const { diffDaysIso, getDefaultScheduleForRow, withDerivedBbr } = api;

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

check('Preparation is the 45-day task ending at BBR', () => {
  assert.equal(diffDaysIso(schedule.prepStart, schedule.bbr), 45);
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

check('bbr is one of the twelve timeline fields', () => {
  assert.match(dataSrc, /const SCHEDULE_TIMELINE_FIELDS = \[\s*\n\s*'prepStart',\s*\n\s*'bbr',/);
});

check('the BBR gate falls due on the BBR milestone', () => {
  assert.match(dataSrc, /bbr: 'bbr',/);
});

check('the timeline draws BBR and BRR milestone markers opening their gates', () => {
  assert.match(viewsSrc, /onOpenGate\(project\.id, 'bbr', row\.primaryLineKey\)/);
  assert.match(viewsSrc, /onOpenGate\(project\.id, 'brr', row\.primaryLineKey\)/);
});

check('the schedule editor offers a BBR date', () => {
  assert.match(viewsBSrc, /aria-label="BBR"/);
  assert.match(viewsBSrc, /withDerivedBbr\(\{ \.\.\.target\.schedule \}\)/);
});

console.log(`\n${passed} checks passed.`);
