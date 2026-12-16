import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataSrc = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');
const viewsSrc = readFileSync(ROOT + '/Part3_ViewsA.html', 'utf8').replace(/\r\n/g, '\n');
const modalSrc = readFileSync(ROOT + '/Part4_ViewsB.html', 'utf8').replace(/\r\n/g, '\n');

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found in source`);
  const end = src.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return src.slice(start, end + 2);
}

const gatesStart = dataSrc.indexOf('const NPI_GATES = [');
const gatesEnd = dataSrc.indexOf('];', gatesStart) + 2;
assert.ok(gatesStart !== -1 && gatesEnd > gatesStart, 'NPI_GATES not found');

const customStart = dataSrc.indexOf('const TASK_GATE_CUSTOM');
const customEnd = dataSrc.indexOf('// INITIAL NPI PROJECTS', customStart);
assert.ok(customStart !== -1 && customEnd > customStart, 'gate helper block not found');

const api = new Function(
  [
    "function todayIso() { return '2026-12-12'; }",
    dataSrc.slice(gatesStart, gatesEnd),
    extractFunction(dataSrc, 'parseIsoDate'),
    extractFunction(dataSrc, 'addDaysIso'),
    extractFunction(dataSrc, 'diffDaysIso'),
    extractFunction(dataSrc, 'isoDateParts'),
    extractFunction(dataSrc, 'lineProcessSegments'),
    dataSrc.slice(customStart, customEnd),
    'return { taskRowGateId, taskGateMeta, taskBarGateSegments, NPI_GATES, TASK_GATE_CUSTOM };'
  ].join('\n')
)();

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

check('each task row maps to one gate in gate order', () => {
  assert.equal(api.taskRowGateId({ id: 'PRJ-1-phase-prep', kind: 'phase', depth: 0 }), 'prep');
  assert.equal(api.taskRowGateId({ id: 'PRJ-1-prep-release-build-matrix', kind: 'task' }), 'prep');
  assert.equal(api.taskRowGateId({ id: 'PRJ-1-bbr', kind: 'milestone', gateId: 'bbr' }), 'bbr');
  assert.equal(api.taskRowGateId({ id: 'PRJ-1-brr', kind: 'milestone', gateId: 'brr' }), 'brr');
  assert.equal(api.taskRowGateId({ id: 'PRJ-1-build-1', kind: 'summary', gateId: 'mbo' }), 'mbo');
  assert.equal(api.taskRowGateId({ id: 'PRJ-1_b1_ME11_RHS', kind: 'line', gateId: 'main' }), 'main');
  assert.equal(api.taskRowGateId({ id: 'x-data', kind: 'task', stepKey: 'data' }), 'oqc');
  assert.equal(api.taskRowGateId({ id: 'x-ok2s', kind: 'task', stepKey: 'ok2s' }), 'ship');
  assert.equal(api.taskRowGateId({ id: 'PRJ-1-pbr', kind: 'milestone', gateId: 'pbr' }), 'pbr');
  assert.equal(api.taskRowGateId({ id: 'PRJ-1-custom-c1', kind: 'custom' }), 'custom');
});

check('a line bar is split into contiguous gate segments', () => {
  const schedule = {
    mboStart: '2026-12-01',
    mboEnd: '2026-12-03',
    mainStart: '2026-12-04',
    mainEnd: '2026-12-10',
    oqcStart: '2026-12-11',
    oqcEnd: '2026-12-12',
    etd: '2026-12-15',
    mih: '2026-12-20'
  };
  const segments = api.taskBarGateSegments({ kind: 'line', gateId: 'main', schedule });
  assert.deepEqual(segments.map((s) => s.gateId), ['mbo', 'main', 'oqc', 'ship']);
  assert.equal(segments[0].startIso, '2026-12-01');
  assert.equal(segments[segments.length - 1].endIso, '2026-12-14');
  for (let i = 1; i < segments.length; i += 1) {
    const prevEnd = new Date(segments[i - 1].endIso + 'T00:00:00Z');
    prevEnd.setUTCDate(prevEnd.getUTCDate() + 1);
    assert.equal(segments[i].startIso, prevEnd.toISOString().slice(0, 10), 'gate segments must not leave a gap');
  }
  segments.forEach((s) => assert.ok(s.gate && s.gate.code, 'each segment names its gate'));
});

check('segment widths add up to the task span at month, week and day zoom', () => {
  const schedule = {
    mboStart: '2026-12-01', mboEnd: '2026-12-03',
    mainStart: '2026-12-04', mainEnd: '2026-12-10',
    oqcStart: '2026-12-11', oqcEnd: '2026-12-12',
    etd: '2026-12-15', mih: '2026-12-20'
  };
  const row = { kind: 'line', gateId: 'main', schedule, startIso: '2026-12-01', endIso: '2026-12-12' };
  const segments = api.taskBarGateSegments(row);
  assert.deepEqual(segments.map((s) => s.gateId), ['mbo', 'main', 'oqc']);
  for (const dayWidth of [5, 14, 28]) {
    const spanDays = Math.round((Date.parse(row.endIso) - Date.parse(row.startIso)) / 86400000) + 1;
    const sum = segments.reduce(
      (total, seg) => total + (Math.round((Date.parse(seg.endIso) - Date.parse(seg.startIso)) / 86400000) + 1) * dayWidth,
      0
    );
    assert.equal(sum, spanDays * dayWidth, `segment widths must equal the bar span at ${dayWidth}px/day`);
  }
  const first = segments[0].startIso;
  assert.equal(first, row.startIso);
  assert.equal(segments[segments.length - 1].endIso, row.endIso);
});

check('a build summary bar tiles every item schedule without gaps', () => {
  const build = (mboStart, mboEnd, mainStart, mainEnd, oqcStart, oqcEnd, etd, mih) => ({
    schedule: { mboStart, mboEnd, mainStart, mainEnd, oqcStart, oqcEnd, etd, mih }
  });
  const row = {
    kind: 'summary',
    gateId: 'mbo',
    startIso: '2026-12-01',
    endIso: '2026-12-24',
    buildItems: [
      build('2026-12-01', '2026-12-03', '2026-12-04', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-15', '2026-12-24'),
      build('2026-12-10', '2026-12-12', '2026-12-14', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24')
    ]
  };
  const segments = api.taskBarGateSegments(row);
  assert.equal(segments[0].startIso, row.startIso);
  assert.equal(segments[segments.length - 1].endIso, row.endIso);
  for (let i = 1; i < segments.length; i += 1) {
    const prevEnd = new Date(segments[i - 1].endIso + 'T00:00:00Z');
    prevEnd.setUTCDate(prevEnd.getUTCDate() + 1);
    assert.equal(segments[i].startIso, prevEnd.toISOString().slice(0, 10), 'summary segments must be contiguous');
  }
});

check('a simple task row keeps one segment for its gate', () => {
  const segments = api.taskBarGateSegments({
    kind: 'task',
    id: 'PRJ-1-prep-sample-request',
    startIso: '2026-11-10',
    endIso: '2026-11-14'
  });
  assert.equal(segments.length, 1);
  assert.equal(segments[0].gateId, 'prep');
});

check('the Build Timeline outline draws gate headings and gate-segmented bars', () => {
  const viewStart = viewsSrc.indexOf('function BuildTimelineGanttView(');
  assert.ok(viewStart !== -1, 'Gantt view not found');
  const view = viewsSrc.slice(viewStart);
  assert.match(view, /taskRowGateId\(r\)/, 'outline rows must resolve their gate');
  assert.match(view, /kind: 'gate'/, 'outline must insert gate heading rows');
  assert.match(view, /data-gate-row=\{/, 'gate headings must be marked in the DOM');
  assert.match(view, /taskBarGateSegments\(taskRow\)/, 'task bars must split into gate segments');
  assert.match(view, /data-gate-bar=\{seg\.gateId\}/, 'each gate segment must be a separate bar');
});

check('each gate heading appears once per program and later rows use a compact gate label', () => {
  const viewStart = viewsSrc.indexOf('function BuildTimelineGanttView(');
  const view = viewsSrc.slice(viewStart);
  assert.match(view, /const seenGateIds = new Set\(\);/, 'outline must remember the gates already headed');
  assert.match(view, /if \(!gateAlreadyShown\) \{/, 'heading must be inserted only the first time a gate is seen');
  assert.match(view, /compactGate: gateAlreadyShown \? taskGateMeta\(rowGateId\) : null/, 'later rows must carry a compact gate label');
  assert.match(view, /data-compact-gate=\{compactGate\.id\}/, 'compact gate label must be marked in the DOM');
  assert.ok(view.includes('gateShortLabel(compactGate)'), 'compact gate label must use the translated short name');
  assert.ok(view.includes('`${compactGateLabel} · ${rowLabel}`'), 'gate code and task name must share one readable label');
  assert.ok(!view.includes('{compactGate.code}\n                                  </span>'), 'compact tag must not show the code alone');
});

check('gate headings and segment labels use translated gate names', () => {
  for (const key of [
    'gateName.prep.short', 'gateName.mbo.label', 'gateName.oqc.short',
    'gateName.ship.label', 'gateName.mih.short', 'gateName.pbr.label',
    'gateName.custom.short', 'gateName.custom.label'
  ]) {
    const count = dataSrc.split(`'${key}'`).length - 1;
    assert.equal(count, 3, `${key} must exist in English, Thai and Japanese`);
  }
  const viewStart = viewsSrc.indexOf('function BuildTimelineGanttView(');
  const view = viewsSrc.slice(viewStart);
  assert.ok(view.includes('gateShortLabel(gate)'), 'gate heading must use the translated short name');
  assert.ok(view.includes('gateFullLabel(gate)'), 'gate heading sublabel must use the translated full name');
  assert.ok(view.includes('gateShortLabel(seg.gate)'), 'segment tooltip must use the translated short name');
  assert.ok(view.includes('? gateShortLabel(seg.gate)'), 'segment label must show the readable short gate name, never only the code');
  assert.ok(view.includes('(diffDaysIso(seg.startIso, seg.endIso) + 1) * dayWidthPx'), 'segment widths must use exact day proportions');
  assert.ok(!view.includes('getOffsetPx(seg.endIso) + dayWidthPx - getOffsetPx(seg.startIso)'), 'segment widths must not be clamped past the bar span');
  assert.ok(view.includes('gateFullLabel(compactGate)'), 'compact gate tooltip must use the translated label');
  assert.ok(!view.includes('${gate.code} · ${gate.short}'), 'raw gate short name still in gate heading');
  assert.ok(!view.includes('${compactGate.code} · ${compactGate.label}'), 'raw gate label still in compact tag');
  const modalStart = modalSrc.indexOf('function EditScheduleModal(');
  const modal = modalSrc.slice(modalStart, modalSrc.indexOf('function ApproverSignOffModal(', modalStart));
  assert.ok(modal.includes('gateShortLabel(gate)'), 'modal gate heading must use the translated short name');
  assert.ok(!modal.includes('gate.code} · ${gate.short}'), 'raw gate short name still in modal heading');
});

check('the Task details modal groups its dates under gate headings', () => {
  const modalStart = modalSrc.indexOf('function EditScheduleModal(');
  assert.ok(modalStart !== -1, 'EditScheduleModal not found');
  const modal = modalSrc.slice(modalStart, modalSrc.indexOf('function ', modalStart + 30));
  assert.match(modal, /data-gate-section=\{section\.gateId\}/, 'gate sections must be marked');
  for (const id of ['prep', 'bbr', 'brr', 'mbo', 'main', 'oqc', 'ship', 'mih', 'pbr']) {
    assert.ok(modal.includes(`gateId: '${id}'`), `missing gate section ${id}`);
  }
  assert.match(modal, /NPI_GATES\.find\(\(g\) => g\.id === section\.gateId\)/, 'section headings must use the gate table');
  for (const label of ['Preparation Start', 'BBR', 'BRR End', 'MBO & OK2B Start', 'Main Build Start', 'Final OQC Start', 'ETD Shipment', 'FATP MIH', 'PBR Target']) {
    assert.ok(modal.includes(`label: '${label}'`), `missing date field ${label}`);
  }
});

console.log(`\nGantt gate split: ${passed} checks passed.`);
