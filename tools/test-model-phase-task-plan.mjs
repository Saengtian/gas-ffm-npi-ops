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
    extractFunction(dataSrc, 'isoDateParts'),
    extractFunction(dataSrc, 'holidayTypeMap'),
    extractFunction(dataSrc, 'walkBackWorkingDays'),
    extractFunction(dataSrc, 'lineProcessSegments'),
    extractFunction(dataSrc, 'getDefaultScheduleForRow'),
    dataSrc.slice(constStart, constEnd),
    'return { MODEL_PHASE_PREP_TASKS, modelPhaseWindowSlice, modelPhaseSequentialSlices, buildModelPhaseTaskPlan, getDefaultScheduleForRow, addDaysIso };'
  ].join('\n')
)();

const { buildModelPhaseTaskPlan, getDefaultScheduleForRow, addDaysIso } = api;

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
  const steps = ['MBO/OK2B', 'Main Build', '200% Build', 'OQC', 'Data', 'OK2S'];
  assert.deepEqual(labels, [
    'Preparation',
    'Release Build matrix',
    'Release production requirement and build schedule',
    'Release DFM/DWG/BOM',
    'Sample Request sheet',
    'Materials order and delivery for each parts',
    'Equipment preparation and line setup plan',
    'BBR',
    'BRR',
    '1st Build and Shipment',
    'ME11-RHS', ...steps,
    'ME11-LHS', ...steps,
    'OK2S',
    'Shipment ETD - MIH',
    '2nd Build and Shipment',
    'ME13-RHS', ...steps,
    'ME13-LHS', ...steps,
    'OK2S',
    'Shipment ETD - MIH',
    'PBR',
    'Extra parallel check'
  ]);
  assert.equal(plan.length, 45);
});

check('preparation tasks tile the window without overlapping', () => {
  const prep = plan.filter((r) => r.kind === 'task' && String(r.id).startsWith('PRJ-XTEST-prep-'));
  assert.equal(prep.length, 6);
  const bbrIso = plan.find((r) => r.label === 'BBR').milestoneIso;
  assert.equal(prep[prep.length - 1].endIso, bbrIso, 'last prep task ends at BBR');
  for (let i = 1; i < prep.length; i += 1) {
    assert.equal(
      addDaysIso(prep[i - 1].endIso, 1),
      prep[i].startIso,
      `${prep[i].label} must start the day after ${prep[i - 1].label}`
    );
  }
  prep.forEach((r) => assert.ok(r.startIso <= r.endIso, `${r.label} inverted`));
});

check('BBR and BRR are children of the Preparation row', () => {
  const parent = plan.find((r) => r.kind === 'phase');
  assert.equal(parent.label, 'Preparation');
  assert.equal(parent.depth, 0);
  assert.equal(parent.gateId, undefined, 'Preparation header must not link to the Preparation gate');
  assert.equal(parent.subtaskStage, undefined, 'Preparation header must not link to subtasks');
  assert.equal(plan.indexOf(parent), 0);
  plan
    .filter((r) => r.kind === 'task' && String(r.id).startsWith('PRJ-XTEST-prep-'))
    .forEach((row) => {
      assert.equal(row.gateId, undefined, `${row.label} must not link to the Preparation gate`);
      assert.equal(row.subtaskStage, undefined, `${row.label} must not link to subtasks`);
    });
  const bbr = plan.find((r) => r.label === 'BBR');
  const brr = plan.find((r) => r.label === 'BRR');
  assert.equal(bbr.depth, 1);
  assert.equal(brr.depth, 1);
  assert.ok(parent.endIso >= brr.milestoneIso, 'phase spans through BRR');
});

check('a one-day preparation window still yields six ordered slices', () => {
  const slices = api.modelPhaseSequentialSlices(
    [
      { startPct: 0, endPct: 20 },
      { startPct: 10, endPct: 40 },
      { startPct: 20, endPct: 60 }
    ],
    '2026-11-01',
    '2026-11-01'
  );
  assert.equal(slices.length, 3);
  slices.forEach((s) => assert.equal(s.startIso, '2026-11-01'));
});

check('configs split across the two builds with chips on the parents', () => {
  const first = plan.find((r) => r.label === '1st Build and Shipment');
  const second = plan.find((r) => r.label === '2nd Build and Shipment');
  assert.deepEqual(first.configChips, ['ME11']);
  assert.deepEqual(second.configChips, ['ME13']);
});

check('milestones order BBR before BRR before the first MBO', () => {
  const bbr = plan.find((r) => r.label === 'BBR');
  const brr = plan.find((r) => r.label === 'BRR');
  const first = plan.find((r) => r.label === '1st Build and Shipment');
  assert.ok(bbr.milestoneIso < brr.milestoneIso, `${bbr.milestoneIso} !< ${brr.milestoneIso}`);
  assert.ok(brr.milestoneIso < first.startIso, `${brr.milestoneIso} !< ${first.startIso}`);
  assert.equal(bbr.kind, 'milestone');
  assert.equal(brr.kind, 'milestone');
});

check('each build carries one workstream line row per line with all flow task rows', () => {
  const lines1 = plan.filter((r) => r.kind === 'line' && r.buildNo === 1);
  assert.equal(lines1.length, 2);
  assert.deepEqual(lines1.map((r) => r.label), ['ME11-RHS', 'ME11-LHS']);
  lines1.forEach((row) => {
    const item = items.find((i) => i.primaryLineKey === row.label);
    assert.equal(row.startIso, item.schedule.mboStart, `${row.label} start`);
    assert.equal(row.endIso, item.schedule.oqcEnd, `${row.label} workstream ends at OQC`);
    assert.equal(row.gateId, 'main');
    assert.deepEqual(row.rowKeys, item.rowKeys);
    const steps = plan.filter((r) => r.kind === 'task' && r.parentId === row.id);
    assert.equal(steps.length, 6);
    assert.deepEqual(steps.map((r) => r.label), ['MBO/OK2B', 'Main Build', '200% Build', 'OQC', 'Data', 'OK2S']);
    assert.equal(steps[0].startIso, item.schedule.mboStart);
    assert.equal(steps[steps.length - 1].endIso, item.schedule.ok2sEnd);
    assert.deepEqual(steps.map((step) => step.gateId), ['mbo', 'main', 'main', 'oqc', 'oqc', 'ship']);
    steps.forEach((step) => {
      assert.equal(step.depth, 2);
    });
  });
  const lines2 = plan.filter((r) => r.kind === 'line' && r.buildNo === 2);
  assert.deepEqual(lines2.map((r) => r.label), ['ME13-RHS', 'ME13-LHS']);
});

check('lines read side-major: RHS lines first, config order within each side', () => {
  const fourConfig = [
    makeItem('ME11', 'RHS', '2026-12-24'),
    makeItem('ME11', 'LHS', '2026-12-24'),
    makeItem('ME12', 'RHS', '2026-12-24'),
    makeItem('ME12', 'LHS', '2026-12-24'),
    makeItem('ME13', 'RHS', '2027-01-25'),
    makeItem('ME13', 'LHS', '2027-01-25'),
    makeItem('ME14', 'RHS', '2027-01-25'),
    makeItem('ME14', 'LHS', '2027-01-25')
  ];
  const p = buildModelPhaseTaskPlan(project, fourConfig, []);
  assert.deepEqual(
    p.filter((r) => r.kind === 'line' && r.buildNo === 1).map((r) => r.label),
    ['ME11-RHS', 'ME12-RHS', 'ME11-LHS', 'ME12-LHS']
  );
  assert.deepEqual(
    p.filter((r) => r.kind === 'line' && r.buildNo === 2).map((r) => r.label),
    ['ME13-RHS', 'ME14-RHS', 'ME13-LHS', 'ME14-LHS']
  );
  const first = p.find((r) => r.label === '1st Build and Shipment');
  assert.deepEqual(first.configChips, ['ME11', 'ME12']);
});

check('each build has its own OK2S at its last OK2S-review finish', () => {
  const ok2sRows = plan.filter((r) => r.kind === 'milestone' && r.label === 'OK2S');
  assert.equal(ok2sRows.length, 2);
  const first = ok2sRows.find((r) => r.buildNo === 1);
  assert.equal(first.kind, 'milestone');
  assert.equal(first.gateId, 'ship');
  assert.deepEqual(first.configChips, ['ME11']);
  const build1Items = items.filter((i) => i.label === 'ME11');
  const maxOk2sEnd = build1Items.map((i) => i.schedule.ok2sEnd).sort().pop();
  const maxEtd = build1Items.map((i) => i.schedule.etd).sort().pop();
  assert.equal(first.milestoneIso, maxOk2sEnd);
  assert.ok(first.milestoneIso < maxEtd, `${first.milestoneIso} !< ${maxEtd}`);
});

check('each build has its own ETD - MIH shipment window', () => {
  const shipments = plan.filter((r) => r.kind === 'shipment');
  assert.equal(shipments.length, 2);
  const first = shipments.find((r) => r.buildNo === 1);
  assert.equal(first.label, 'Shipment ETD - MIH');
  assert.equal(first.gateId, 'ship');
  assert.deepEqual(first.configChips, ['ME11']);
  const build1Items = items.filter((i) => i.label === 'ME11');
  assert.equal(first.startIso, build1Items.map((i) => i.schedule.etd).sort()[0]);
  assert.equal(first.endIso, build1Items.map((i) => i.schedule.mih).sort().pop());
  const second = shipments.find((r) => r.buildNo === 2);
  assert.deepEqual(second.configChips, ['ME13']);
});

check('custom parallel task is appended with its own dates', () => {
  const row = plan[plan.length - 1];
  assert.equal(row.kind, 'custom');
  assert.equal(row.customId, 'c1');
  assert.equal(row.startIso, '2026-11-20');
  assert.equal(row.endIso, '2026-12-01');
});

check('a subtask lands after its parent\'s last child at depth+1', () => {
  const sub = [{ id: 's1', title: 'Build checklist', startIso: '2026-12-10', endIso: '2026-12-12', parentId: 'PRJ-XTEST-build-1' }];
  const p = buildModelPhaseTaskPlan(project, items, sub);
  const row = p.find((r) => r.customId === 's1');
  assert.ok(row, 'subtask row missing');
  assert.equal(row.depth, 1);
  assert.equal(row.parentId, 'PRJ-XTEST-build-1');
  const shipmentIdx = p.findIndex((r) => r.kind === 'shipment' && r.buildNo === 1);
  assert.equal(p.indexOf(row), shipmentIdx + 1);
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

check('a subtask still lands after the build\'s last child when a custom row interleaves the lines', () => {
  const customs = [
    { id: 'x1', title: 'Interleaved row', startIso: '2026-12-05', endIso: '2026-12-06', afterId: 'PRJ-XTEST_b1_ME11_RHS' },
    { id: 's2', title: 'Build checklist', startIso: '2026-12-10', endIso: '2026-12-12', parentId: 'PRJ-XTEST-build-1' }
  ];
  const p = buildModelPhaseTaskPlan(project, items, customs);
  const lines = p.filter((r) => r.kind === 'line' && r.buildNo === 1);
  const shipmentIdx = p.findIndex((r) => r.kind === 'shipment' && r.buildNo === 1);
  const subIdx = p.findIndex((r) => r.customId === 's2');
  assert.ok(subIdx !== -1, 'subtask row missing');
  assert.equal(subIdx, shipmentIdx + 1, 'subtask must follow the build\'s shipment row');
  const interIdx = p.findIndex((r) => r.customId === 'x1');
  assert.ok(interIdx > p.indexOf(lines[0]) && interIdx < p.indexOf(lines[lines.length - 1]), 'custom row should sit between the line rows');
});

check('a single-config model shows only the 1st build with its lines', () => {
  const single = buildModelPhaseTaskPlan(
    project,
    [makeItem('ME11', 'RHS', '2026-12-24'), makeItem('ME11', 'LHS', '2026-12-24')],
    []
  );
  const labels1 = single.map((r) => r.label);
  assert.ok(labels1.includes('1st Build and Shipment'));
  assert.ok(!labels1.includes('2nd Build and Shipment'));
  assert.deepEqual(
    single.filter((r) => r.kind === 'line').map((r) => r.label),
    ['ME11-RHS', 'ME11-LHS']
  );
  assert.equal(single.filter((r) => r.kind === 'milestone' && r.label === 'OK2S').length, 1);
  assert.equal(single.filter((r) => r.kind === 'shipment').length, 1);
});

check('a custom milestone row renders as a milestone with one date', () => {
  const p = buildModelPhaseTaskPlan(project, items, [
    { id: 'm1', title: 'Customer sign-off', startIso: '2026-12-18', endIso: '2026-12-18', kind: 'milestone' }
  ]);
  const row = p.find((r) => r.customId === 'm1');
  assert.ok(row, 'custom milestone row missing');
  assert.equal(row.kind, 'custom');
  assert.equal(row.customMilestone, true);
  assert.equal(row.milestoneIso, '2026-12-18');
  assert.equal(row.startIso, '2026-12-18');
  assert.equal(row.endIso, '2026-12-18');
  assert.equal(row.label, 'Customer sign-off');
});

console.log(`\ntest-model-phase-task-plan: ${passed} checks passed`);
