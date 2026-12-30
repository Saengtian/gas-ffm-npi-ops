import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataSrc = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');
const part2Src = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');
const part3Src = readFileSync(ROOT + '/Part3_ViewsA.html', 'utf8').replace(/\r\n/g, '\n');
const codeSrc = readFileSync(ROOT + '/Code.js', 'utf8').replace(/\r\n/g, '\n');
const part5Src = readFileSync(ROOT + '/Part5_Modules.html', 'utf8').replace(/\r\n/g, '\n');

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found in source`);
  const end = src.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return src.slice(start, end + 2);
}

// New helpers may not exist yet (red phase): stub them so value checks fail
// with a readable message instead of an extraction abort.
function extractOptional(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start === -1) return `function ${name}() { throw new Error('${name} not implemented yet'); }`;
  const end = src.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return src.slice(start, end + 2);
}

const constStart = dataSrc.indexOf('const MODEL_PHASE_PREP_TASKS');
assert.ok(constStart !== -1, 'MODEL_PHASE_PREP_TASKS not found in source');
const constEnd = dataSrc.indexOf('// INITIAL NPI PROJECTS', constStart);
assert.ok(constEnd !== -1, 'task-plan block end not found');

const api = new Function(
  [
    "function todayIso() { return '2026-12-12'; }",
    extractFunction(dataSrc, 'parseIsoDate'),
    extractFunction(dataSrc, 'addDaysIso'),
    extractFunction(dataSrc, 'diffDaysIso'),
    extractFunction(dataSrc, 'isoDateParts'),
    extractFunction(dataSrc, 'firstIsoDateIn'),
    extractOptional(dataSrc, 'holidayTypeMap'),
    extractOptional(dataSrc, 'isWorkingDayIso'),
    extractOptional(dataSrc, 'walkBackWorkingDays'),
    extractOptional(dataSrc, 'normalizeHolidays'),
    extractFunction(dataSrc, 'getDefaultScheduleForRow'),
    extractOptional(dataSrc, 'lineProcessSegments'),
    extractOptional(dataSrc, 'taskDependencyLinks'),
    dataSrc.slice(constStart, constEnd),
    'return { holidayTypeMap, isWorkingDayIso, walkBackWorkingDays, normalizeHolidays, getDefaultScheduleForRow, lineProcessSegments, taskDependencyLinks, buildModelPhaseTaskPlan, addDaysIso };'
  ].join('\n')
)();

const {
  isWorkingDayIso, walkBackWorkingDays, normalizeHolidays,
  getDefaultScheduleForRow, lineProcessSegments, taskDependencyLinks,
  buildModelPhaseTaskPlan, addDaysIso
} = api;

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

const HOL_MON = [{ id: 'h1', date: '2026-12-21', name: 'Company day', type: 'holiday' }];
const WORK_SAT = [{ id: 'h2', date: '2026-12-19', name: 'Saturday shift', type: 'working' }];

check('working-day rule: weekends off by default, calendar entries override both ways', () => {
  assert.equal(isWorkingDayIso('2026-12-19', []), false, 'Saturday off by default');
  assert.equal(isWorkingDayIso('2026-12-20', []), false, 'Sunday off by default');
  assert.equal(isWorkingDayIso('2026-12-21', []), true, 'Monday on by default');
  assert.equal(isWorkingDayIso('2026-12-21', HOL_MON), false, 'marked Monday is off');
  assert.equal(isWorkingDayIso('2026-12-19', WORK_SAT), true, 'marked Saturday is on');
});

check('walkBackWorkingDays steps over non-working days only', () => {
  assert.equal(walkBackWorkingDays('2026-12-23', 0, []), '2026-12-23');
  assert.equal(walkBackWorkingDays('2026-12-23', 1, []), '2026-12-22');
  assert.equal(walkBackWorkingDays('2026-12-23', 3, []), '2026-12-18', 'skips Sat/Sun');
  assert.equal(walkBackWorkingDays('2026-12-23', 2, HOL_MON), '2026-12-18', 'skips the holiday Monday too');
  assert.equal(walkBackWorkingDays('2026-12-23', 3, WORK_SAT), '2026-12-19', 'counts the marked Saturday');
});

check('normalizeHolidays keeps valid unique entries and fills ids', () => {
  const cleaned = normalizeHolidays([
    { date: '2026-12-21', name: 'Company day', type: 'holiday' },
    { date: '2026-12-21', name: 'Duplicate', type: 'working' },
    { date: 'not-a-date', name: 'Broken', type: 'holiday' },
    { date: '2026-12-25', name: 'Bogus type', type: 'bogus' },
    { id: 'keep-me', date: '2026-12-31', name: 'Year end', type: 'holiday' }
  ]);
  assert.equal(cleaned.length, 2);
  assert.equal(cleaned[0].type, 'holiday', 'first entry for a date wins');
  assert.ok(cleaned[0].id, 'missing id is filled');
  assert.equal(cleaned[1].id, 'keep-me', 'existing id is kept');
  assert.deepEqual(normalizeHolidays(undefined), []);
});

check('default schedule respaces the process chain back from ETD in working days', () => {
  // fatpMih 2026-12-27 -> etd 2026-12-23 (Wed). Working days before ETD:
  // 22, 21, 18, 17, 16, 15, 14 (19/20 are the weekend).
  const s = getDefaultScheduleForRow({ mihDate: '2026-12-27' }, {});
  assert.equal(s.etd, '2026-12-23');
  assert.equal(s.mih, '2026-12-27');
  assert.equal(s.ok2sStart, '2026-12-22');
  assert.equal(s.ok2sEnd, '2026-12-22');
  assert.equal(s.dataStart, '2026-12-21');
  assert.equal(s.dataEnd, '2026-12-21');
  assert.equal(s.facaStart, '2026-12-18');
  assert.equal(s.facaEnd, '2026-12-18');
  assert.equal(s.oqcStart, '2026-12-16');
  assert.equal(s.oqcEnd, '2026-12-17');
  assert.equal(s.mainStart, '2026-12-15');
  assert.equal(s.mainEnd, '2026-12-15');
  assert.equal(s.ok2bStart, '2026-12-14');
  assert.equal(s.ok2bEnd, '2026-12-14');
  assert.equal(s.mboStart, '2026-12-11');
  assert.equal(s.mboEnd, '2026-12-11');
  // Milestones keep their calendar offsets from the chain head.
  assert.equal(s.brrEnd, '2026-12-04');
  assert.equal(s.bbr, '2026-11-27');
  assert.equal(s.prepStart, '2026-09-29');
  assert.equal(s.pbr, '2026-12-28');
});

check('a holiday inside the chain stretches every earlier process', () => {
  const s = getDefaultScheduleForRow({ mihDate: '2026-12-27' }, {}, HOL_MON);
  assert.equal(s.ok2sStart, '2026-12-22');
  assert.equal(s.ok2sEnd, '2026-12-22');
  assert.equal(s.dataStart, '2026-12-18');
  assert.equal(s.dataEnd, '2026-12-18');
  assert.equal(s.facaStart, '2026-12-17');
  assert.equal(s.facaEnd, '2026-12-17');
  assert.equal(s.oqcStart, '2026-12-15');
  assert.equal(s.oqcEnd, '2026-12-16');
  assert.equal(s.mainStart, '2026-12-14');
  assert.equal(s.ok2bStart, '2026-12-11');
  assert.equal(s.mboStart, '2026-12-10');
});

check('a marked-working Saturday pulls the chain later', () => {
  const s = getDefaultScheduleForRow({ mihDate: '2026-12-27' }, {}, WORK_SAT);
  assert.equal(s.ok2sStart, '2026-12-22');
  assert.equal(s.dataStart, '2026-12-21');
  assert.equal(s.facaStart, '2026-12-19');
  assert.equal(s.oqcStart, '2026-12-17');
  assert.equal(s.oqcEnd, '2026-12-18');
  assert.equal(s.mainStart, '2026-12-16');
  assert.equal(s.ok2bStart, '2026-12-15');
  assert.equal(s.mboStart, '2026-12-14');
});

check('segments read in process order from the new schedule fields', () => {
  const s = getDefaultScheduleForRow({ mihDate: '2026-12-27' }, {});
  const segs = lineProcessSegments(s);
  assert.deepEqual(segs.map((x) => x.key), ['mbo', 'ok2b', 'main', 'oqc', 'faca', 'data', 'ok2s']);
  assert.deepEqual(segs[0], { key: 'mbo', startIso: '2026-12-11', endIso: '2026-12-11' });
  assert.deepEqual(segs[1], { key: 'ok2b', startIso: '2026-12-14', endIso: '2026-12-14' });
  assert.deepEqual(segs[3], { key: 'oqc', startIso: '2026-12-16', endIso: '2026-12-17' });
  assert.deepEqual(segs[4], { key: 'faca', startIso: '2026-12-18', endIso: '2026-12-18' });
  assert.deepEqual(segs[6], { key: 'ok2s', startIso: '2026-12-22', endIso: '2026-12-22' });
});

check('segments fall back sensibly for a saved override without the new fields', () => {
  const legacy = {
    mboStart: '2026-12-07', mboEnd: '2026-12-09',
    mainStart: '2026-12-10', mainEnd: '2026-12-15',
    oqcStart: '2026-12-16', oqcEnd: '2026-12-17',
    etd: '2026-12-23'
  };
  const segs = lineProcessSegments(legacy);
  const byKey = Object.fromEntries(segs.map((x) => [x.key, x]));
  assert.deepEqual(byKey.ok2b, { key: 'ok2b', startIso: '2026-12-10', endIso: '2026-12-10' }, 'OK2B carved from the main start');
  assert.equal(byKey.main.startIso, '2026-12-11', 'main gives up its first day');
  assert.deepEqual(byKey.faca, { key: 'faca', startIso: '2026-12-17', endIso: '2026-12-17' }, 'FACA falls on the OQC finish');
  assert.deepEqual(byKey.data, { key: 'data', startIso: '2026-12-18', endIso: '2026-12-18' });
  assert.deepEqual(byKey.ok2s, { key: 'ok2s', startIso: '2026-12-22', endIso: '2026-12-22' });
  segs.forEach((x) => assert.ok(x.startIso <= x.endIso, `${x.key} start<=end`));
});

check('segments never crash on an empty schedule', () => {
  assert.deepEqual(lineProcessSegments({}), []);
  assert.deepEqual(lineProcessSegments(null), []);
});

function makeItem(config, side, mih) {
  return {
    type: 'build',
    label: config,
    sideBadge: side,
    primaryLineKey: `${config}-${side}`,
    rowKeys: [`${config}-${side}`],
    schedule: getDefaultScheduleForRow({ mihDate: mih }, {}),
    hasHold: false
  };
}

const project = { id: 'PRJ-XTEST', model: 'XTEST', phase: 'EVT' };
const items = [
  makeItem('ME11', 'RHS', '2026-12-27'),
  makeItem('ME11', 'LHS', '2026-12-27'),
  makeItem('ME13', 'RHS', '2027-01-25'),
  makeItem('ME13', 'LHS', '2027-01-25')
];
const plan = buildModelPhaseTaskPlan(project, items, []);

check('config x side row spans MBO start to FACA finish in one row with no child rows', () => {
  const line = plan.find((r) => r.kind === 'line' && r.buildNo === 1 && r.label === 'ME11-RHS');
  assert.ok(line, 'line row missing');
  assert.equal(line.startIso, '2026-12-11');
  assert.equal(line.endIso, '2026-12-18');
  assert.equal(plan.filter((r) => r.kind === 'task' && r.parentId === line.id).length, 0);
  const data = plan.find((r) => r.id === 'PRJ-XTEST_b1_data');
  const ok2s = plan.find((r) => r.id === 'PRJ-XTEST_b1_ok2s');
  assert.equal(data.startIso, '2026-12-21');
  assert.equal(data.depth, 1);
  assert.equal(ok2s.endIso, '2026-12-22');
  assert.equal(ok2s.depth, 1);
});

check('OK2S is one one-day task row per build before shipment, not a milestone', () => {
  const ok2sMilestones = plan.filter((r) => r.kind === 'milestone' && r.label === 'OK2S');
  assert.equal(ok2sMilestones.length, 0);
  const ok2sSteps = plan.filter((r) => r.kind === 'task' && r.stepKey === 'ok2s');
  assert.equal(ok2sSteps.length, 2);
  const first = ok2sSteps.find((r) => r.buildNo === 1);
  assert.equal(first.depth, 1);
  assert.equal(first.startIso, '2026-12-22');
  assert.equal(first.endIso, '2026-12-22');
});

check('dependency links follow the fixed finish-to-start chain', () => {
  const links = taskDependencyLinks(plan);
  const has = (from, to) => links.some((l) => l.fromId === from && l.toId === to);
  assert.ok(has('PRJ-XTEST-bbr', 'PRJ-XTEST-brr'), 'BBR -> BRR');
  assert.ok(has('PRJ-XTEST-brr', 'PRJ-XTEST-build-1'), 'BRR -> 1st Build and Shipment');
  assert.ok(has('PRJ-XTEST_b1_ME11_RHS', 'PRJ-XTEST_b1_data'), 'MBO-FACA row -> build Data summary');
  assert.ok(has('PRJ-XTEST_b1_ME11_LHS', 'PRJ-XTEST_b1_data'), 'MBO-FACA row -> build Data summary');
  assert.ok(has('PRJ-XTEST_b1_data', 'PRJ-XTEST_b1_ok2s'), 'Data summary -> OK2S');
  assert.ok(has('PRJ-XTEST_b1_ok2s', 'PRJ-XTEST_b1_shipment'), 'OK2S -> Shipment');
  assert.ok(has('PRJ-XTEST_b2_ok2s', 'PRJ-XTEST_b2_shipment'), 'OK2S -> Shipment');
  assert.ok(!has('PRJ-XTEST_b1_ME11_RHS', 'PRJ-XTEST_b1_shipment'), 'workstream must not skip the step rows');
  assert.ok(has('PRJ-XTEST_b2_shipment', 'PRJ-XTEST-pbr'), 'last Shipment -> PBR');
  assert.ok(!has('PRJ-XTEST_b1_shipment', 'PRJ-XTEST-build-2'), 'no invented build-to-build link');
  const prepTasks = plan.filter((r) => r.kind === 'task' && String(r.id).startsWith('PRJ-XTEST-prep-'));
  assert.equal(prepTasks.length, 2, 'expected two preparation task rows');
  assert.ok(has(prepTasks[0].id, prepTasks[1].id), 'Material order -> Equipment preparation');
  assert.ok(has(prepTasks[prepTasks.length - 1].id, 'PRJ-XTEST-bbr'), 'last preparation task -> BBR');
});

check('holidays persist to a mirror sheet and through the app slice', () => {
  assert.ok(codeSrc.includes("'Holidays'"), 'Code.js never creates the Holidays tab');
  assert.ok(codeSrc.includes("writeTable('Holidays'"), 'Code.js never writes the Holidays tab');
  assert.ok(part2Src.includes('handleSaveHolidays'), 'App has no holidays saver');
  assert.ok(part2Src.includes('data.holidays'), 'App never hydrates holidays');
});

check('the Gantt renders workstream bars, step bars, dependency arrows and calendar shading', () => {
  assert.ok(!part3Src.includes('data-segment'), 'line bars still render inline segments');
  assert.ok(part3Src.includes("row.kind === 'line' ||\n                  row.kind === 'summary' ||"), 'workstream bar is not draggable');
  assert.ok(!part3Src.includes("taskRow.kind === 'phase' || taskRow.kind === 'line'"), 'workstream row still hides its bar');
  assert.ok(part3Src.includes('gantt-dep-links'), 'Gantt has no dependency-link overlay');
  assert.ok(part3Src.includes('isWorkingDayIso'), 'Gantt shading ignores the master calendar');
});

check('no master calendar editor, day-cell setup modal and Add Project entry exist', () => {
  assert.ok(!part5Src.includes('MasterCalendarSection'), 'Master Calendar editor still in Program Setup');
  assert.ok(part3Src.includes('function BuildTimelineGanttView({'), 'Gantt view missing');
  assert.ok(part3Src.includes('openDayModal'), 'day cells do not open the day setup modal');
  assert.ok(part3Src.includes("tr('day.tasksOnDate')"), 'day modal has no task list');
  assert.ok(part3Src.includes('saveDaySetup'), 'day modal cannot save a holiday/working day');
  assert.ok(part2Src.includes('onSaveHolidays={handleSaveHolidays}'), 'App does not thread the holidays saver into the Gantt');
  assert.ok(part3Src.includes('onAddProject'), 'no Add Project entry in the views');
  assert.ok(part2Src.includes('newProjectModalOpen'), 'App never opens the Add Project modal');
});

check('no calendar editor strings remain in any locale', () => {
  for (const key of ['cal.title', 'cal.hint', 'cal.date', 'cal.name', 'cal.type', 'cal.holiday', 'cal.working', 'cal.add', 'cal.delete', 'cal.empty']) {
    const count = dataSrc.split(`'${key}':`).length - 1;
    assert.equal(count, 0, `${key} found ${count} times, expected 0`);
  }
});

check('Days header shows weekday letters for working days only', () => {
  assert.ok(part3Src.includes("const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']"), 'no Sunday-indexed weekday letters');
  assert.ok(part3Src.includes('WEEKDAY_LETTERS[d.weekday]'), 'day cell does not render the weekday letter');
  assert.ok(part3Src.includes('if (!isWorkingDayIso(iso, holidayMap)) continue;'), 'calendar ticks do not skip non-working days');
  assert.ok(!part3Src.includes("type === 'holiday' ? 'h'"), 'a holiday marker came back although holidays have no column');
  assert.ok(!part3Src.includes("? 'w' : ''"), 'a working marker came back although every column is a working day');
  assert.ok(part3Src.includes('[timelineBounds, holidayMap]'), 'ticks do not recompute when holidays change');
  assert.ok(part3Src.includes('holidayName'), 'no holiday-name tooltip lookup');
  assert.ok(part3Src.includes('title={'), 'day cell has no tooltip');
});

check('Gantt board is a bounded pane so the header row freezes', () => {
  assert.ok(part3Src.includes('overflow-auto max-h-[70vh]'), 'board does not scroll vertically in a bounded pane');
  assert.ok(part3Src.includes('sticky top-0 z-30'), 'header row stacking not raised');
  assert.ok(!part3Src.includes('bg-white/80'), 'header row background is translucent');
});

console.log(`\ntest-gantt-working-days: ${passed} checks passed`);
