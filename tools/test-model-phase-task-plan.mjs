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
    'return { MODEL_PHASE_PREP_TASKS, modelPhasePrepSlices, buildModelPhaseTaskPlan, getDefaultScheduleForRow, addDaysIso, diffDaysIso };'
  ].join('\n')
)();

const { buildModelPhaseTaskPlan, getDefaultScheduleForRow, addDaysIso, diffDaysIso } = api;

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
  assert.deepEqual(labels, [
    'Preparation',
    'Material order and delivery',
    'Equipment preparation',
    'BBR',
    'BRR',
    '1st Build and Shipment',
    'ME11-RHS',
    'ME11-LHS',
    'Data summary', 'OK2S',
    'Shipment ETD to FATP MIH',
    '2nd Build and Shipment',
    'ME13-RHS',
    'ME13-LHS',
    'Data summary', 'OK2S',
    'Shipment ETD to FATP MIH',
    'PBR',
    'Extra parallel check'
  ]);
  assert.equal(plan.length, 19);
});

check('preparation tasks tile the window without overlapping', () => {
  const prep = plan.filter((r) => r.kind === 'task' && String(r.id).startsWith('PRJ-XTEST-prep-'));
  assert.equal(prep.length, 2);
  const prepPhase = plan.find((r) => r.kind === 'phase');
  const bbrIso = plan.find((r) => r.label === 'BBR').milestoneIso;
  assert.equal(prepPhase.endIso, bbrIso, 'Preparation ends at BBR');
  assert.equal(diffDaysIso(prepPhase.startIso, prepPhase.endIso) + 1, 60, 'Preparation is a true 60-day task');
  assert.equal(prep[0].startIso, prepPhase.startIso, 'first preparation task starts with the phase');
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

check('BBR and BRR are top-level milestones after the Preparation row', () => {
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
  const lastPrepTask = plan.find((r) => r.label === 'Equipment preparation');
  assert.equal(bbr.depth, 0, 'BBR is a top-level milestone');
  assert.equal(brr.depth, 0, 'BRR is a top-level milestone');
  assert.ok(plan.indexOf(bbr) > plan.indexOf(lastPrepTask), 'BBR sits after the preparation tasks');
  assert.equal(plan.indexOf(brr), plan.indexOf(bbr) + 1, 'BRR sits right after BBR');
  assert.equal(parent.endIso, bbr.milestoneIso, 'Preparation ends at BBR, not BRR');
});

check('a one-day preparation window keeps both tasks on that day', () => {
  const slices = api.modelPhasePrepSlices('2026-11-01', '2026-11-01');
  assert.equal(slices.length, 2);
  slices.forEach((s) => {
    assert.equal(s.startIso, '2026-11-01');
    assert.equal(s.endIso, '2026-11-01');
  });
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
  assert.equal(diffDaysIso(bbr.milestoneIso, brr.milestoneIso), 7, 'BBR is 7 days before BRR');
  assert.equal(diffDaysIso(brr.milestoneIso, first.startIso), 7, 'BRR is 7 days before MBO');
  assert.equal(bbr.kind, 'milestone');
  assert.equal(brr.kind, 'milestone');
});

check('PBR sits one week after the last Data summary finish', () => {
  const pbr = plan.find((r) => r.kind === 'milestone' && r.label === 'PBR');
  const lastDataEnd = plan
    .filter((r) => r.kind === 'task' && r.stepKey === 'data')
    .map((r) => r.endIso)
    .sort()
    .pop();
  assert.equal(pbr.depth, 0);
  assert.equal(diffDaysIso(lastDataEnd, pbr.milestoneIso), 7);
});

check('each config x side row connects MBO to FACA in one bar with no child task rows', () => {
  const lines1 = plan.filter((r) => r.kind === 'line' && r.buildNo === 1);
  assert.equal(lines1.length, 2);
  assert.deepEqual(lines1.map((r) => r.label), ['ME11-RHS', 'ME11-LHS']);
  lines1.forEach((row) => {
    const item = items.find((i) => i.primaryLineKey === row.label);
    assert.equal(row.startIso, item.schedule.mboStart, `${row.label} starts at MBO`);
    assert.equal(row.endIso, item.schedule.facaEnd, `${row.label} ends at FACA`);
    assert.ok(row.endIso > item.schedule.oqcEnd, 'FACA sits after OQC in the same row');
    assert.equal(row.gateId, 'main');
    assert.deepEqual(row.rowKeys, item.rowKeys);
    const children = plan.filter((r) => r.kind === 'task' && r.parentId === row.id);
    assert.equal(children.length, 0, 'no FACA task row under the line');
    assert.equal(plan.filter((r) => r.stepKey === 'faca').length, 0, 'no separate FACA rows');
  });
  const lines2 = plan.filter((r) => r.kind === 'line' && r.buildNo === 2);
  assert.deepEqual(lines2.map((r) => r.label), ['ME13-RHS', 'ME13-LHS']);
});

check('each build has Data summary and OK2S rows at build level before shipment', () => {
  [1, 2].forEach((buildNo) => {
    const config = buildNo === 1 ? 'ME11' : 'ME13';
    const buildRows = items.filter((i) => i.label === config);
    const dataRow = plan.find((r) => r.id === `PRJ-XTEST_b${buildNo}_data`);
    const ok2sRow = plan.find((r) => r.id === `PRJ-XTEST_b${buildNo}_ok2s`);
    const shipmentRow = plan.find((r) => r.kind === 'shipment' && r.buildNo === buildNo);
    assert.ok(dataRow && ok2sRow, `build ${buildNo} rows missing`);
    assert.equal(dataRow.label, 'Data summary');
    assert.equal(ok2sRow.label, 'OK2S');
    assert.equal(dataRow.depth, 1);
    assert.equal(ok2sRow.depth, 1);
    assert.equal(dataRow.parentId, undefined, 'Data summary is not under a config x side row');
    assert.equal(ok2sRow.parentId, undefined, 'OK2S is not under a config x side row');
    assert.equal(dataRow.gateId, 'oqc');
    assert.equal(ok2sRow.gateId, 'ship');
    assert.equal(dataRow.startIso, buildRows.map((i) => i.schedule.dataStart).sort()[0]);
    assert.equal(dataRow.endIso, buildRows.map((i) => i.schedule.dataEnd).sort().pop());
    assert.equal(ok2sRow.startIso, buildRows.map((i) => i.schedule.ok2sStart).sort()[0]);
    assert.equal(ok2sRow.endIso, buildRows.map((i) => i.schedule.ok2sEnd).sort().pop());
    assert.equal(diffDaysIso(dataRow.startIso, dataRow.endIso) + 1, 1, 'Data summary is one day');
    assert.equal(diffDaysIso(ok2sRow.startIso, ok2sRow.endIso) + 1, 1, 'OK2S is one day');
    const dataIdx = plan.indexOf(dataRow);
    const ok2sIdx = plan.indexOf(ok2sRow);
    const shipmentIdx = plan.indexOf(shipmentRow);
    assert.ok(dataIdx > plan.indexOf(plan.find((r) => r.id === `PRJ-XTEST_b${buildNo}_${config}_LHS`)));
    assert.equal(ok2sIdx, dataIdx + 1, 'OK2S follows Data summary');
    assert.equal(shipmentIdx, ok2sIdx + 1, 'Shipment follows OK2S');
  });
  assert.equal(plan.filter((r) => r.stepKey === 'data').length, 2, 'one Data summary per build');
  assert.equal(plan.filter((r) => r.stepKey === 'ok2s').length, 2, 'one OK2S per build');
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

check('each build has its own OK2S task and FATP MIH shipment window', () => {
  assert.equal(plan.filter((r) => r.kind === 'milestone' && r.label === 'OK2S').length, 0);
  const ok2sSteps = plan.filter((r) => r.kind === 'task' && r.stepKey === 'ok2s');
  assert.equal(ok2sSteps.length, 2);
  assert.deepEqual(ok2sSteps.map((r) => r.buildNo), [1, 2]);
  ok2sSteps.forEach((row) => {
    assert.equal(row.depth, 1);
    assert.equal(row.startIso, row.endIso, 'OK2S is one day');
    assert.equal(row.gateId, 'ship');
  });
});

check('each build has its own ETD - MIH shipment window', () => {
  const shipments = plan.filter((r) => r.kind === 'shipment');
  assert.equal(shipments.length, 2);
  const first = shipments.find((r) => r.buildNo === 1);
  assert.equal(first.label, 'Shipment ETD to FATP MIH');
  assert.equal(first.gateId, 'ship');
  assert.deepEqual(first.configChips, ['ME11']);
  const build1Items = items.filter((i) => i.label === 'ME11');
  assert.equal(first.startIso, build1Items.map((i) => i.schedule.etd).sort()[0]);
  assert.equal(first.endIso, build1Items.map((i) => i.schedule.mih).sort().pop());
  assert.equal(diffDaysIso(first.startIso, first.endIso) + 1, 5, 'shipment window is 5 days');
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
  assert.equal(single.filter((r) => r.kind === 'milestone' && r.label === 'OK2S').length, 0);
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
