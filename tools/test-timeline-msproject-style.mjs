import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataSrc = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');
const viewsSrc = readFileSync(ROOT + '/Part3_ViewsA.html', 'utf8').replace(/\r\n/g, '\n');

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
    extractFunction(dataSrc, 'isDecidedApproverDecision'),
    extractFunction(dataSrc, 'stageGateProgressPct'),
    extractFunction(dataSrc, 'gateDossiersProgressPct'),
    extractFunction(dataSrc, 'ganttLineProgressPct'),
    'return { isDecidedApproverDecision, stageGateProgressPct, gateDossiersProgressPct, ganttLineProgressPct };'
  ].join('\n')
)();

const { isDecidedApproverDecision, stageGateProgressPct, gateDossiersProgressPct, ganttLineProgressPct } = api;

const ganttStart = viewsSrc.indexOf('function BuildTimelineGanttView(');
const ganttEnd = viewsSrc.indexOf('// VIEW 3:', ganttStart);
assert.ok(ganttStart !== -1 && ganttEnd > ganttStart, 'BuildTimelineGanttView slice not found');
const ganttSrc = viewsSrc.slice(ganttStart, ganttEnd);

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

check('only Approved, Conditional and Rejected count as decided', () => {
  assert.equal(isDecidedApproverDecision('Approved'), true);
  assert.equal(isDecidedApproverDecision('Conditional'), true);
  assert.equal(isDecidedApproverDecision('Rejected'), true);
  assert.equal(isDecidedApproverDecision('Pending'), false);
  assert.equal(isDecidedApproverDecision(''), false);
  assert.equal(isDecidedApproverDecision(null), false);
});

check('a stage gate reads decided approvers over all approver slots', () => {
  const dossier = {
    approvers: [
      { decision: 'Approved' },
      { decision: 'Pending' },
      { decision: 'Conditional' },
      { decision: 'Rejected' }
    ]
  };
  assert.equal(stageGateProgressPct(dossier), 75);
});

check('a gate with no approvers or no dossier reads 0%', () => {
  assert.equal(stageGateProgressPct({ approvers: [] }), 0);
  assert.equal(stageGateProgressPct({}), 0);
  assert.equal(stageGateProgressPct(null), 0);
});

check('progress rounds to a whole percent', () => {
  assert.equal(stageGateProgressPct({ approvers: [{ decision: 'Approved' }, { decision: 'Pending' }, { decision: 'Pending' }] }), 33);
  assert.equal(stageGateProgressPct({ approvers: [{ decision: 'Approved' }, { decision: 'Approved' }, { decision: 'Pending' }] }), 67);
});

check('the row total aggregates every gate dossier on the line', () => {
  const dossiers = {
    prep: { approvers: [{ decision: 'Approved' }, { decision: 'Pending' }] },
    mbo: { approvers: [{ decision: 'Approved' }, { decision: 'Pending' }] },
    main: { approvers: [{ decision: 'Conditional' }] },
    oqc: { approvers: [{ decision: 'Pending' }, { decision: 'Pending' }] }
  };
  // 3 decided of 7 slots = 42.857 → 43
  assert.equal(gateDossiersProgressPct(dossiers), 43);
  assert.equal(gateDossiersProgressPct({}), 0);
  assert.equal(gateDossiersProgressPct(null), 0);
});

check('a Compact Config row takes its weakest line, not an average', () => {
  const gateLines = {
    'ME11-RHS': {
      prep: { approvers: [{ decision: 'Approved' }, { decision: 'Approved' }] }
    },
    'ME11-LHS': {
      prep: { approvers: [{ decision: 'Pending' }, { decision: 'Pending' }] }
    }
  };
  assert.equal(ganttLineProgressPct(gateLines, ['ME11-RHS', 'ME11-LHS']), 0);
  assert.equal(ganttLineProgressPct(gateLines, ['ME11-RHS']), 100);
  assert.equal(ganttLineProgressPct(gateLines, []), 0);
  assert.equal(ganttLineProgressPct(gateLines, null), 0);
});

check('rows slim to h-9 and bars flatten to h-4', () => {
  assert.ok(ganttSrc.includes('relative isolate h-9 flex-1'), 'the row canvas must be h-9 and isolate its chart layers');
  assert.ok(ganttSrc.includes('sticky left-0 z-20 bg-white'), 'the frozen task cell must sit above chart layers');
  assert.ok(!ganttSrc.includes('relative h-12 flex-1'), 'an h-12 row canvas survived');
  assert.ok(ganttSrc.includes('top-2.5 h-4'), 'the flat bar geometry is missing');
  assert.ok(!ganttSrc.includes('top-2.5 h-7'), 'an old h-7 bar survived');
});

check('only ID and Task freeze; Duration · Start · Finish · % · edit scroll', () => {
  assert.ok(viewsSrc.includes('TIMELINE_FROZEN_GRID'), 'the frozen grid is not defined');
  assert.ok(viewsSrc.includes('TIMELINE_META_GRID'), 'the meta grid is not defined');
  assert.ok(ganttSrc.includes('w-[280px]'), 'the frozen pane is not 280px');
  assert.ok(!ganttSrc.includes('w-[400px]'), 'the old 400px outline pane survived');
  for (const key of ['id', 'task', 'duration', 'start', 'finish', 'pct']) {
    assert.ok(ganttSrc.includes(`timeline.outline.${key}`), `the ${key} column label is not rendered`);
  }
});

check('rows can be inserted below or as subtasks, collapsed, and dragged', () => {
  assert.ok(ganttSrc.includes('data-task-row-id'), 'rows carry no drag identity');
  assert.ok(ganttSrc.includes("tr('timeline.tasks.addBelow')"), 'no add-below action');
  assert.ok(ganttSrc.includes("tr('timeline.tasks.addSubtask')"), 'no add-subtask action');
  assert.ok(ganttSrc.includes("tr('timeline.tasks.move')"), 'no drag-reorder handle');
  assert.ok(ganttSrc.includes('collapsedTaskRows'), 'no collapse triangle state');
  assert.ok(ganttSrc.includes('onReorderParallelTask('), 'dragging does not persist order');
});

check('legend milestones are small dots; canvas diamonds are unchanged', () => {
  assert.ok(ganttSrc.includes('w-2 h-2 rounded-full bg-slate-900 dark:bg-slate-200'), 'legend dot missing');
  assert.ok(!ganttSrc.includes('w-2.5 h-2.5 rotate-45 bg-slate-900'), 'a legend diamond survived');
  assert.ok(ganttSrc.includes('w-3 h-3 rotate-45 bg-slate-900 dark:bg-slate-200'), 'canvas milestone diamonds changed');
});

check('bars carry an MS-style % fill and a printed finish date', () => {
  assert.ok(ganttSrc.includes('stageGateProgressPct('), 'the stage fill does not read the helper');
  assert.ok(ganttSrc.includes('width: `${progressPct}%`'), 'the % complete fill width is missing');
  assert.ok(ganttSrc.includes('{formatMonthDay(rowEndIso)}'), 'the printed finish date is missing');
  assert.ok(!/^[ 	]*\{progressPct\}%[ 	]*$/m.test(ganttSrc), 'the printed % text should be replaced by the finish date');
  assert.ok(ganttSrc.includes("taskRow.kind === 'phase' || taskRow.kind === 'summary' ? '—'"), 'phase or summary rows still print a percent');
  assert.ok(ganttSrc.includes('ganttLineProgressPct('), 'the outline % does not read the row helper');
});

check('each Model x phase renders its derived main-task plan', () => {
  assert.ok(ganttSrc.includes('taskPlanByProject'), 'no per-program task plan is built');
  assert.ok(ganttSrc.includes('buildModelPhaseTaskPlan('), 'the task plan builder is not called');
  assert.ok(ganttSrc.includes("tr('timeline.tasks.addParallel')"), 'the parallel-task add row is not translated');
  assert.ok(ganttSrc.includes('onAddParallelTask(project.id'), 'the add row does not save a parallel task');
  assert.ok(!ganttSrc.includes('data-task-delete'), 'row delete button must be in the task modal only');
});

check('the old grouping and conversion toggles are gone', () => {
  assert.ok(!ganttSrc.includes('groupMode'), 'the Side/Config grouping toggle survived');
  assert.ok(!ganttSrc.includes('showConversions'), 'the conversions toggle survived');
  assert.ok(!ganttSrc.includes('stageDrag'), 'drag-to-reschedule machinery survived');
});

check('today is a shaded one-day column, not a dashed line', () => {
  assert.ok(ganttSrc.includes('bg-rose-500/10'), 'the shaded today column is missing');
  assert.ok(ganttSrc.includes('border-rose-500/60'), 'the today column has no solid edge');
  assert.ok(!ganttSrc.includes('border-dashed border-rose-500'), 'the dashed today line survived');
});

check('milestones become black diamonds and the transit bar flattens', () => {
  assert.ok(ganttSrc.includes('bg-slate-900 dark:bg-slate-200'), 'a black diamond class is missing');
  assert.ok(ganttSrc.includes('bg-slate-900 dark:bg-slate-100'), 'the MIH black diamond is missing');
  assert.ok(!ganttSrc.includes('bg-gradient-to-r from-cyan-500 to-emerald-600'), 'the gradient transit bar survived');
  assert.ok(ganttSrc.includes('shipGate.tone.barClass'), 'the transit bar does not take the ship gate tone');
});

check('the footer explains the shaded column and the % fill', () => {
  assert.ok(ganttSrc.includes('timeline.footer.today'), 'the today footer is not translated');
  assert.ok(ganttSrc.includes('timeline.footer.help'), 'the help footer is not translated');
});

check('zoom offers a Month scale beside Weeks and Days', () => {
  assert.ok(ganttSrc.includes("setZoomLevel('month')"), 'no month zoom control');
  assert.ok(ganttSrc.includes("tr('timeline.zoomMonths')"), 'the month zoom is not translated');
  assert.ok(ganttSrc.includes('aria-pressed={zoomLevel === \'month\'}'), 'zoom buttons do not expose pressed state');
  assert.ok(ganttSrc.includes("tr('timeline.zoomLabel')"), 'zoom control has no group label');
});

check('the program header carries an overall summary bar', () => {
  assert.ok(ganttSrc.includes('groupSpanDays'), 'the overall bar does not span the program');
  assert.ok(ganttSrc.includes("tr('timeline.overall')"), 'the overall bar has no translated label');
  assert.ok(ganttSrc.includes('bg-slate-500/80'), 'the overall bar has no summary styling');
});

check('every new timeline key exists in English, Thai and Japanese', () => {
  const keys = [
    'timeline.outline.id',
    'timeline.outline.task',
    'timeline.outline.duration',
    'timeline.outline.start',
    'timeline.outline.finish',
    'timeline.outline.pct',
    'timeline.footer.today',
    'timeline.footer.help',
    'timeline.conversions',
    'timeline.zoomMonths',
    'timeline.zoomLabel',
    'timeline.toolbarHint',
    'timeline.emptyScope',
    'timeline.overall',
    'timeline.tasks.addParallel',
    'timeline.tasks.titlePlaceholder',
    'timeline.tasks.remove',
    'timeline.tasks.addBelow',
    'timeline.tasks.addSubtask',
    'timeline.tasks.move',
    'timeline.tasks.collapse',
    'timeline.tasks.expand'
  ];
  for (const key of keys) {
    const re = new RegExp("'" + key.replace(/\./g, '\\.') + "'", 'g');
    assert.equal((dataSrc.match(re) || []).length, 3, `${key} should appear once per language`);
  }
});

check('task bars are green at 100% or Done status, yellow while ongoing, grey before start', () => {
  assert.ok(ganttSrc.includes('progressPct >= 100'), 'no 100% threshold for the Done colour');
  assert.ok(ganttSrc.includes("rowMeta.status === 'Done'"), 'Done task status is not green');
  assert.ok(ganttSrc.includes('STATUS_TONES.emerald.solid'), 'Done bar is not green');
  assert.ok(ganttSrc.includes('progressPct > 0'), 'no ongoing threshold for the yellow colour');
  assert.ok(ganttSrc.includes("rowMeta.status === 'In Progress'"), 'In Progress task status is not yellow');
  assert.ok(ganttSrc.includes('progressPct > 0 || isInProgress'), 'In Progress is not included in the yellow rule');
  assert.ok(ganttSrc.includes('STATUS_TONES.yellow.solid'), 'Ongoing bar is not yellow');
  assert.ok(ganttSrc.includes('STATUS_TONES.slate.solid'), 'Pending bar is not grey');
  assert.ok(ganttSrc.includes("barClass += ' border-dashed'"), 'custom bars lost their dashed border');
});

check('Today button scrolls the board to the today column', () => {
  const scrollStart = ganttSrc.indexOf('boardScrollRef.current');
  assert.ok(scrollStart !== -1, 'today scroll target not found');
  const win = ganttSrc.slice(scrollStart, scrollStart + 400);
  assert.ok(win.includes('todayOffsetPx - 120'), 'today button does not scroll to the today offset');
  assert.ok(ganttSrc.includes("tr('ui.today')"), 'today button label missing');
  const autoScrollStart = ganttSrc.indexOf('didInitialScrollRef');
  assert.ok(
    autoScrollStart !== -1 && ganttSrc.slice(autoScrollStart, autoScrollStart + 450).includes('todayOffsetPx - 120'),
    'board does not scroll to today on first open'
  );
});

check('task bars keep their date width and clip labels at every zoom', () => {
  const barClasses = [...ganttSrc.matchAll(/className=\{`(relative h-4 [^`]*)`\}/g)].map((m) => m[1].split(/\s+/));
  assert.ok(barClasses.length >= 2, 'task bar classes were not found');
  for (const tokens of barClasses) {
    assert.ok(tokens.includes('shrink-0'), 'a task bar can shrink below its date width');
    assert.ok(tokens.includes('overflow-hidden'), 'a task bar label can widen or overhang the bar');
    assert.ok(!tokens.some((token) => token.startsWith('px-')), 'a task bar padding sets a minimum wider than a one-day month bar');
  }
  assert.ok(ganttSrc.includes('style={{ width: `${shownWidthPx}px` }}'), 'task bar width is not tied to the day width');
});

check('Gantt Export CSV button saves the timeline rows as a file', () => {
  const csvApi = new Function(
    [
      extractFunction(dataSrc, 'csvText'),
      extractFunction(viewsSrc, 'ganttTimelineCsv'),
      'return { ganttTimelineCsv };'
    ].join('\n')
  )();
  const csv = csvApi.ganttTimelineCsv([
    { model: 'X4152', task: 'Preparation, ready', startIso: '2026-12-01', endIso: '2027-01-10', progressPct: 40, status: 'In Progress' },
    { model: 'X4152', task: '=SUM(A1)', startIso: '2026-12-05', endIso: '2026-12-05', progressPct: 100, status: 'Done' }
  ]);
  const lines = csv.split('\n');
  assert.equal(lines[0], 'Model,Task,Start,Finish,ProgressPct,Status');
  assert.equal(lines[1], '"X4152","Preparation, ready","2026-12-01","2027-01-10","40","In Progress"');
  assert.equal(lines[2], '"X4152","\'=SUM(A1)","2026-12-05","2026-12-05","100","Done"');
  assert.ok(ganttSrc.includes('triggerCsvDownload(`FFM-Gantt_${todayIso()}.csv`, ganttTimelineCsv(exportRows))'), 'export handler does not download the CSV');
  assert.ok(ganttSrc.includes('onClick={handleExportTimeline}'), 'export button is not wired');
  assert.ok(ganttSrc.includes("tr('ui.exportCsv')"), 'export button has no label');
});

check('outline search and quick filters match rows and are wired to the toolbar', () => {
  const filterApi = new Function(
    [extractFunction(dataSrc, 'ganttOutlineRowMatches'), 'return { ganttOutlineRowMatches };'].join('\n')
  )();
  const { ganttOutlineRowMatches } = filterApi;
  const project = { model: 'X4152' };
  const row = { hasHold: false };
  const meta = { status: 'In Progress', assignee: 'Ann' };
  assert.equal(ganttOutlineRowMatches(row, meta, project, { label: 'Main Build', search: 'main build' }), true);
  assert.equal(ganttOutlineRowMatches(row, meta, project, { label: 'Main Build', search: 'x4152' }), true);
  assert.equal(ganttOutlineRowMatches(row, meta, project, { label: 'Main Build', search: 'ann' }), true);
  assert.equal(ganttOutlineRowMatches(row, meta, project, { label: 'Main Build', search: 'shipment' }), false);
  assert.equal(ganttOutlineRowMatches(row, {}, project, { filter: 'critical', critical: true }), true);
  assert.equal(ganttOutlineRowMatches(row, {}, project, { filter: 'critical', critical: false }), false);
  assert.equal(ganttOutlineRowMatches(row, { status: 'In Progress' }, project, { filter: 'inProgress' }), true);
  assert.equal(ganttOutlineRowMatches(row, { status: 'Done' }, project, { filter: 'inProgress' }), false);
  assert.equal(ganttOutlineRowMatches(row, {}, project, { filter: 'atRisk' }), false);
  assert.equal(ganttOutlineRowMatches({ hasHold: true }, {}, project, { filter: 'atRisk' }), true);
  assert.equal(ganttOutlineRowMatches(row, { status: 'Blocked' }, project, { filter: 'atRisk' }), true);
  assert.equal(ganttOutlineRowMatches(row, {}, project, { filter: 'atRisk', violated: true }), true);
  assert.equal(ganttOutlineRowMatches(row, {}, project, { label: 'Main Build', search: 'main', filter: 'critical', critical: true }), true);
  for (const key of ['timeline.searchPlaceholder', 'timeline.filterAll', 'timeline.filterCritical', 'timeline.filterInProgress', 'timeline.filterAtRisk', 'timeline.filterClear', 'timeline.emptyFilter']) {
    const re = new RegExp("'" + key.replace(/\./g, '\\.') + "'", 'g');
    assert.equal((dataSrc.match(re) || []).length, 3, `${key} should appear once per language`);
  }
  assert.ok(ganttSrc.includes('ganttOutlineRowMatches('), 'the outline does not use the row filter helper');
  assert.ok(ganttSrc.includes('setOutlineFilter(option.id)'), 'quick filter buttons are not wired');
  assert.ok(ganttSrc.includes('aria-pressed={outlineFilter === option.id}'), 'quick filters do not expose pressed state');
  assert.ok(ganttSrc.includes("tr('timeline.emptyFilter')"), 'empty filtered result has no message');
  assert.ok(ganttSrc.includes('outlineFilterCounts[option.id]'), 'quick filters do not show result counts');
  assert.ok(ganttSrc.includes("tr('timeline.filterClear')"), 'no Clear button for search and filters');
});

check('outline auto-opens matched programs, jumps to a date, moves by keyboard, shows match counts, baseline bars and keeps filter state', () => {
  assert.ok(
    ganttSrc.includes('Boolean(collapsedProjects[project.id]) && !outlineFilterActive'),
    'collapsed programs do not auto-open while a filter is active'
  );
  assert.ok(ganttSrc.includes("tr('timeline.jumpDate')"), 'jump-to-date input is missing');
  assert.ok(ganttSrc.includes('getOffsetPx(e.target.value) - 120'), 'jump-to-date does not scroll to the chosen date');
  assert.ok(ganttSrc.includes('handleBarKeyDown'), 'keyboard bar handler is missing');
  assert.ok(ganttSrc.includes("e.key !== 'ArrowLeft' && e.key !== 'ArrowRight'"), 'arrow keys are not handled');
  assert.ok(ganttSrc.includes('e.shiftKey') && ganttSrc.includes('e.altKey'), 'keyboard resize keys are missing');
  assert.ok(ganttSrc.includes('tabIndex={isDraggableBar(taskRow) ? 0 : undefined}'), 'bars are not keyboard focusable');
  assert.ok(
    ganttSrc.includes("tr('timeline.matching', { count: outlineMatchedRows[project.id].length })"),
    'program header does not show the match count'
  );
  assert.ok(ganttSrc.includes('baselinePlanByProject'), 'baseline plan is not computed');
  assert.ok(ganttSrc.includes('data-baseline-bar'), 'baseline bars are not rendered');
  assert.ok(ganttSrc.includes("tr('timeline.baseline')"), 'baseline label is not translated');
  assert.ok(ganttSrc.includes('focus-visible:ring-offset-1'), 'multi-segment bars have no keyboard focus ring');
  assert.ok(viewsSrc.includes('timelineOutlineSearch') && viewsSrc.includes('timelineOutlineFilter'), 'outline filter state is not held by the parent view');
  assert.ok(ganttSrc.includes('useState(persistedOutlineSearch') && ganttSrc.includes('onOutlineFilterChange'), 'outline filter state does not persist across tabs');
  for (const key of ['timeline.matching', 'timeline.jumpDate', 'timeline.jumpDateHint', 'timeline.baseline', 'timeline.kpiSequence', 'timeline.kpiRuns', 'timeline.kpiNextMih', 'timeline.kpiDaysLeft', 'timeline.kpiConversions', 'timeline.kpiChangeover', 'timeline.kpiConversionNote', 'timeline.kpiHolds', 'timeline.kpiHoldsSome', 'timeline.kpiHoldsClear', 'timeline.todayHint', 'timeline.exportHint', 'timeline.addProject', 'timeline.realign', 'timeline.realignHint', 'timeline.legendTitle', 'timeline.legendShipment']) {
    const re = new RegExp("'" + key.replace(/\./g, '\\.') + "'", 'g');
    assert.equal((dataSrc.match(re) || []).length, 3, `${key} should appear once per language`);
  }
  assert.ok(dataSrc.includes('Focus a bar and press Left/Right'), 'English keyboard hint is missing');
  assert.ok(dataSrc.includes('โฟกัสแท่งแล้วกดซ้าย/ขวา'), 'Thai keyboard hint is missing');
  assert.ok(dataSrc.includes('バーにフォーカスして左右キー'), 'Japanese keyboard hint is missing');
});

console.log(`\ntest-timeline-msproject-style: ${passed} checks passed`);
