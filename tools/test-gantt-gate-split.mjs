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
  assert.deepEqual(segments.map((s) => s.gateId), ['mbo', 'ok2b', 'main', 'oqc', 'ship']);
  assert.equal(segments[0].startIso, '2026-12-01');
  assert.equal(segments[segments.length - 1].endIso, '2026-12-14');
  for (let i = 1; i < segments.length; i += 1) {
    const prevEnd = new Date(segments[i - 1].endIso + 'T00:00:00Z');
    prevEnd.setUTCDate(prevEnd.getUTCDate() + 1);
    assert.equal(segments[i].startIso, prevEnd.toISOString().slice(0, 10), 'gate segments must not leave a gap');
  }
  segments.forEach((s) => assert.ok(s.gate && s.gate.id && (s.gate.code || s.gate.short), 'each segment names its gate'));
});

check('FACA has its own segment and FACA label after OQC in the same bar', () => {
  const schedule = {
    mboStart: '2026-12-01', mboEnd: '2026-12-01',
    ok2bStart: '2026-12-02', ok2bEnd: '2026-12-02',
    mainStart: '2026-12-03', mainEnd: '2026-12-03',
    oqcStart: '2026-12-04', oqcEnd: '2026-12-05',
    facaStart: '2026-12-08', facaEnd: '2026-12-08',
    dataStart: '2026-12-09', dataEnd: '2026-12-09',
    ok2sStart: '2026-12-10', ok2sEnd: '2026-12-10'
  };
  const row = { kind: 'line', gateId: 'main', schedule, startIso: '2026-12-01', endIso: '2026-12-08' };
  const segments = api.taskBarGateSegments(row);
  assert.deepEqual(segments.map((s) => s.gateId), ['mbo', 'ok2b', 'main', 'oqc', 'faca']);
  const ok2b = segments[1];
  assert.equal(ok2b.gate.id, 'ok2b');
  assert.equal(ok2b.gate.short, 'OK2B');
  assert.deepEqual([ok2b.startIso, ok2b.endIso], ['2026-12-02', '2026-12-02']);
  const faca = segments[segments.length - 1];
  assert.equal(faca.gate.id, 'faca');
  assert.equal(faca.gate.short, 'FACA');
  assert.deepEqual([faca.startIso, faca.endIso], ['2026-12-08', '2026-12-08']);
  assert.equal(segments[segments.length - 2].gateId, 'oqc');
  const viewStart = viewsSrc.indexOf('function BuildTimelineGanttView(');
  const view = viewsSrc.slice(viewStart);
  assert.ok(!dataSrc.includes('TASK_SEGMENT_TONES'), 'the per-step colour map must be gone');
  assert.ok(view.includes('segmentBarClass(seg.gateId)'), 'segments must take the gate sign-off fill');
  assert.ok(
    view.includes('ganttStageGateDriver(rowGateLines, rowGateKeys, dossierGateId).tone.barClass'),
    'bar fill must read the gate state'
  );
  assert.ok(
    view.includes('border-r !border-r-slate-900/25 dark:!border-r-white/25'),
    'step dividers must be neutral and win over the segment tone border'
  );
  assert.ok(view.includes('relative h-4 flex shrink-0 min-w-0'), 'segments must sit side by side in the same row');
  assert.ok(view.includes("seg.gateId === 'mbo' ? 'MBO' : gateShortLabel(seg.gate)"), 'step labels must not need a gate code');
});

check('legend explains the gate sign-off bar fill, not step colours', () => {
  assert.ok(!dataSrc.includes("'timeline.legendTitle': 'Bar colour · task status:'"), 'stale status-colour legend title remains');
  for (const title of ['Bar fill · gate sign-off:', 'สีแท่ง · การลงนามเกต:', 'バーの塗り · ゲート署名:']) {
    assert.ok(dataSrc.includes(title), `legend title missing: ${title}`);
  }
  const start = viewsSrc.indexOf("tr('timeline.legendTitle')");
  const legend = viewsSrc.slice(start, start + 1100);
  assert.ok(start !== -1, 'legend title not found');
  assert.ok(!legend.includes('TASK_SEGMENT_TONES'), 'legend still shows step colours');
  for (const key of ['status.Approved', 'status.InReview', 'status.Pending']) {
    assert.ok(legend.includes(`'${key}'`), `legend missing gate state ${key}`);
  }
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
  assert.deepEqual(segments.map((s) => s.gateId), ['mbo', 'ok2b', 'main', 'oqc']);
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

check('the Build Timeline outline has no gate headings but keeps gate-segmented bars', () => {
  const viewStart = viewsSrc.indexOf('function BuildTimelineGanttView(');
  assert.ok(viewStart !== -1, 'Gantt view not found');
  const view = viewsSrc.slice(viewStart);
  assert.ok(!view.includes("kind: 'gate'"), 'outline must not insert gate heading rows');
  assert.ok(!view.includes('data-gate-row='), 'no gate heading rows may render');
  assert.match(view, /taskBarGateSegments\(taskRow\)/, 'task bars must split into gate segments');
  assert.match(view, /data-gate-bar=\{seg\.gateId\}/, 'each gate segment must be a separate bar');
});

check('the outline no longer shows compact gate labels on task rows', () => {
  const viewStart = viewsSrc.indexOf('function BuildTimelineGanttView(');
  const view = viewsSrc.slice(viewStart);
  assert.ok(!view.includes('seenGateIds'), 'gate heading state must be removed');
  assert.ok(!view.includes('compactGate'), 'compact gate labels must be removed');
  assert.ok(!view.includes('data-compact-gate='), 'no compact gate labels may render');
  assert.ok(!view.includes('nestedPrepMilestone'), 'gate heading nesting logic must be removed');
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
  assert.ok(view.includes('gateShortLabel(seg.gate)'), 'segment labels must use the translated short gate name');
  assert.match(view, /seg\.gate\.code\s*\?/, 'segment tooltip must show the gate code only when present');
  assert.ok(view.includes('Math.max(1, countWorkingDaysIso(seg.startIso, seg.endIso, holidays)) * dayWidthPx'), 'segment widths must count working days');
  assert.ok(!view.includes('getOffsetPx(seg.endIso) + dayWidthPx - getOffsetPx(seg.startIso)'), 'segment widths must not be clamped past the bar span');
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
  for (const label of ['Preparation Start', 'BBR', 'BRR End', 'MBO Start', 'MBO End', 'OK2B Start', 'OK2B End', 'Main Build Start', 'Final OQC Start', 'Final OQC End', 'FACA Start', 'FACA End', 'ETD Shipment', 'FATP MIH', 'PBR Target']) {
    assert.ok(modal.includes(`label: '${label}'`), `missing date field ${label}`);
  }
});

check('long task descriptions wrap instead of truncating', () => {
  const view = viewsSrc.slice(viewsSrc.indexOf('function BuildTimelineGanttView('));
  assert.ok(viewsSrc.includes("const TIMELINE_TASK_TEXT =\n  'min-w-0 flex-1 whitespace-normal break-words"), 'task description must wrap');
  assert.ok(view.includes('TIMELINE_TASK_TEXT'), 'task names must use the shared wrap style');
  assert.ok(!view.includes('min-w-0 truncate text-left font-bold'), 'task description must not truncate');
});

console.log(`\nGantt gate split: ${passed} checks passed.`);
