import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataSrc = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found in source`);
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
    extractFunction(dataSrc, 'getDefaultScheduleForRow'),
    dataSrc.slice(constStart, constEnd),
    'return { MODEL_PHASE_PREP_TASKS, MODEL_PHASE_BUILD_STATIONS, modelPhaseSliceWindow, modelPhaseWindowSlice, buildModelPhaseTaskPlan, getDefaultScheduleForRow, addDaysIso };'
  ].join('\n')
)();

const { buildModelPhaseTaskPlan, getDefaultScheduleForRow } = api;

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

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

const project = { id: 'PRJ-XTEST', model: 'XTEST', phase: 'EVT' };
const items = [
  makeItem('ME11', 'RHS', '2026-12-24'),
  makeItem('ME11', 'LHS', '2026-12-24'),
  makeItem('ME13', 'RHS', '2027-01-25'),
  makeItem('ME13', 'LHS', '2027-01-25')
];
const custom = [{ id: 'c1', title: 'Extra parallel check', startIso: '2026-11-20', endIso: '2026-12-01' }];
const plan = buildModelPhaseTaskPlan(project, items, custom);
const labels = plan.map((r) => r.label);

check('row order follows the requested main-task list', () => {
  assert.deepEqual(labels.slice(0, 8), [
    'Release Build matrix',
    'Release production requirement and build schedule',
    'Release DFM/DWG/BOM',
    'Sample Request sheet',
    'Materials order and delivery for each parts',
    'Equipment preparation and line setup plan',
    'BBR',
    'BRR'
  ]);
  assert.equal(labels[8], '1st Build');
  assert.deepEqual(labels.slice(9, 17), api.MODEL_PHASE_BUILD_STATIONS);
  assert.equal(labels[17], '2nd Build');
  assert.deepEqual(labels.slice(18, 26), api.MODEL_PHASE_BUILD_STATIONS);
  assert.deepEqual(labels.slice(26, 29), ['OK2S', 'Shipment ETD → FATP MIH', 'PBR']);
  assert.equal(labels[29], 'Extra parallel check');
  assert.equal(plan.length, 30);
});

check('configs split across the two builds with chips on the parents', () => {
  const first = plan.find((r) => r.label === '1st Build');
  const second = plan.find((r) => r.label === '2nd Build');
  assert.deepEqual(first.configChips, ['ME11']);
  assert.deepEqual(second.configChips, ['ME13']);
});

check('milestones order BBR before BRR before the first MBO', () => {
  const bbr = plan.find((r) => r.label === 'BBR');
  const brr = plan.find((r) => r.label === 'BRR');
  const first = plan.find((r) => r.label === '1st Build');
  assert.ok(bbr.milestoneIso < brr.milestoneIso, `${bbr.milestoneIso} !< ${brr.milestoneIso}`);
  assert.ok(brr.milestoneIso < first.startIso, `${brr.milestoneIso} !< ${first.startIso}`);
  assert.equal(bbr.kind, 'milestone');
  assert.equal(brr.kind, 'milestone');
});

check('each build carries the eight station children, OQC on its gate window', () => {
  const stations1 = plan.filter((r) => r.kind === 'station' && r.buildNo === 1);
  assert.equal(stations1.length, 8);
  const oqc = stations1[6];
  assert.equal(oqc.label, 'OQC');
  assert.equal(oqc.gateId, 'oqc');
  const firstItems = items.filter((i) => i.label === 'ME11');
  const aggStart = firstItems.map((i) => i.schedule.oqcStart).sort()[0];
  const aggEnd = firstItems.map((i) => i.schedule.oqcEnd).sort().slice(-1)[0];
  assert.equal(oqc.startIso, aggStart);
  assert.equal(oqc.endIso, aggEnd);
  const rotor = stations1[0];
  assert.equal(rotor.startIso, firstItems.map((i) => i.schedule.mainStart).sort()[0]);
});

check('OK2S sits after the last OQC end and before the last ETD', () => {
  const ok2s = plan.find((r) => r.label === 'OK2S');
  const lastOqcEnd = items.map((i) => i.schedule.oqcEnd).sort().slice(-1)[0];
  const lastEtd = items.map((i) => i.schedule.etd).sort().slice(-1)[0];
  assert.ok(ok2s.milestoneIso > lastOqcEnd, `${ok2s.milestoneIso} !> ${lastOqcEnd}`);
  assert.ok(ok2s.milestoneIso < lastEtd, `${ok2s.milestoneIso} !< ${lastEtd}`);
  assert.equal(ok2s.gateId, 'ship');
});

check('custom parallel task is appended with its own dates', () => {
  const row = plan[plan.length - 1];
  assert.equal(row.kind, 'custom');
  assert.equal(row.customId, 'c1');
  assert.equal(row.startIso, '2026-11-20');
  assert.equal(row.endIso, '2026-12-01');
});

check('a subtask lands after its parent\'s last child at depth+1', () => {
  const sub = [{ id: 's1', title: 'Station checklist', startIso: '2026-12-10', endIso: '2026-12-12', parentId: 'PRJ-XTEST-build-1' }];
  const p = buildModelPhaseTaskPlan(project, items, sub);
  const row = p.find((r) => r.customId === 's1');
  assert.ok(row, 'subtask row missing');
  assert.equal(row.depth, 1);
  assert.equal(row.parentId, 'PRJ-XTEST-build-1');
  const stations = p.filter((r) => r.kind === 'station' && r.buildNo === 1);
  assert.equal(p.indexOf(row), p.indexOf(stations[stations.length - 1]) + 1);
});

check('afterId inserts a custom row between two standard rows', () => {
  const mid = [{ id: 'm1', title: 'Between BBR and BRR', startIso: '2026-11-01', endIso: '2026-11-03', afterId: 'PRJ-XTEST-bbr' }];
  const p = buildModelPhaseTaskPlan(project, items, mid);
  const labels2 = p.map((r) => r.label);
  const bbrIdx = labels2.indexOf('BBR');
  assert.equal(labels2[bbrIdx + 1], 'Between BBR and BRR');
  assert.equal(labels2[bbrIdx + 2], 'BRR');
});

check('changing a custom row\'s afterId moves it', () => {
  const base = { id: 'mv', title: 'Movable', startIso: '2026-11-01', endIso: '2026-11-02' };
  const p1 = buildModelPhaseTaskPlan(project, items, [{ ...base, afterId: 'PRJ-XTEST-bbr' }]);
  const p2 = buildModelPhaseTaskPlan(project, items, [{ ...base, afterId: 'PRJ-XTEST-pbr' }]);
  const i1 = p1.findIndex((r) => r.customId === 'mv');
  const i2 = p2.findIndex((r) => r.customId === 'mv');
  assert.ok(i1 !== -1 && i2 !== -1, 'movable row missing');
  assert.ok(i2 > i1, 'row did not move later');
  assert.equal(p2[i2 + 1]?.label, undefined, 'row after PBR should be last');
});

check('a subtask still lands after the last station when a custom row interleaves the stations', () => {
  const customs = [
    { id: 'x1', title: 'Interleaved row', startIso: '2026-12-05', endIso: '2026-12-06', afterId: 'PRJ-XTEST_b1_station_0' },
    { id: 's2', title: 'Build checklist', startIso: '2026-12-10', endIso: '2026-12-12', parentId: 'PRJ-XTEST-build-1' }
  ];
  const p = buildModelPhaseTaskPlan(project, items, customs);
  const stations = p.filter((r) => r.kind === 'station' && r.buildNo === 1);
  const lastStationIdx = p.indexOf(stations[stations.length - 1]);
  const subIdx = p.findIndex((r) => r.customId === 's2');
  assert.ok(subIdx !== -1, 'subtask row missing');
  assert.equal(subIdx, lastStationIdx + 1, 'subtask must follow the Data summary station');
  const interIdx = p.findIndex((r) => r.customId === 'x1');
  assert.ok(interIdx > p.indexOf(stations[0]) && interIdx < lastStationIdx, 'custom row should sit between stations');
});

check('a single-config model shows only the 1st build', () => {
  const single = buildModelPhaseTaskPlan(project, [makeItem('ME11', 'RHS', '2026-12-24')], []);
  const labels1 = single.map((r) => r.label);
  assert.ok(labels1.includes('1st Build'));
  assert.ok(!labels1.includes('2nd Build'));
  assert.equal(single.filter((r) => r.kind === 'station').length, 8);
});

console.log(`\ntest-model-phase-task-plan: ${passed} checks passed`);
