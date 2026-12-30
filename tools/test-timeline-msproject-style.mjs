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

check('bars fill by gate sign-off state and custom rows follow progress', () => {
  assert.ok(
    ganttSrc.includes('ganttStageGateDriver(rowGateLines, rowGateKeys, rowGateId).tone.barClass'),
    'bars do not fill by gate state'
  );
  assert.ok(ganttSrc.includes('segmentBarClass(seg.gateId)'), 'step segments do not fill by gate state');
  assert.ok(ganttSrc.includes('progressPct >= 100'), 'no 100% threshold for the custom Done colour');
  assert.ok(ganttSrc.includes("rowMeta.status === 'Done'"), 'Done task status is not green');
  assert.ok(ganttSrc.includes('STATUS_TONES.emerald.solid'), 'custom Done bar is not green');
  assert.ok(ganttSrc.includes('progressPct > 0'), 'no ongoing threshold for the custom yellow colour');
  assert.ok(ganttSrc.includes("rowMeta.status === 'In Progress'"), 'In Progress task status is not yellow');
  assert.ok(ganttSrc.includes('progressPct > 0 || isInProgress'), 'In Progress is not included in the yellow rule');
  assert.ok(ganttSrc.includes('STATUS_TONES.yellow.solid'), 'custom Ongoing bar is not yellow');
  assert.ok(ganttSrc.includes('STATUS_TONES.slate.solid'), 'custom Pending bar is not grey');
  assert.ok(ganttSrc.includes("barClass += ' border-dashed'"), 'custom bars lost their dashed border');
});

check('Today button and first open land on the today column', () => {
  assert.ok(ganttSrc.includes('scrollBoardToIso(todayIso())'), 'today button does not use the shared today scroll');
  assert.ok(ganttSrc.includes("tr('ui.today')"), 'today button label missing');
  const autoScrollStart = ganttSrc.indexOf('didInitialScrollRef');
  assert.ok(
    autoScrollStart !== -1 &&
      ganttSrc.slice(autoScrollStart, autoScrollStart + 1600).includes('scrollBoardToIso(initialScrollIso)'),
    'board does not land on today or the nearest plan date on first open'
  );
  assert.ok(ganttSrc.includes('const todayInRange ='), 'Today range check missing');
  assert.ok(ganttSrc.includes('todayDate < timelineBounds.minIso'), 'nearest plan date fallback missing');
  assert.ok(ganttSrc.includes('scrollBoardToIso = (iso) =>'), 'shared today scroll helper missing');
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
  assert.equal(ganttOutlineRowMatches(row, {}, project, { filter: 'late', late: true }), true);
  assert.equal(ganttOutlineRowMatches(row, {}, project, { filter: 'late', late: false }), false);
  assert.equal(ganttOutlineRowMatches(row, {}, project, { filter: 'early', early: true }), true);
  assert.equal(ganttOutlineRowMatches(row, {}, project, { filter: 'early', early: false }), false);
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
  assert.ok(ganttSrc.includes('scrollBoardToIso(e.target.value)'), 'jump-to-date does not scroll to the chosen date');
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

check('saved frozen baseline can be saved, shown or hidden, restored, persisted and is fully translated', () => {
  const codeSrc = readFileSync(ROOT + '/Code.js', 'utf8').replace(/\r\n/g, '\n');
  const appSrc = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');
  const baselineApi = new Function(
    [
      extractFunction(dataSrc, 'parseIsoDate'),
      extractFunction(dataSrc, 'isoDateParts'),
      extractFunction(dataSrc, 'normalizeGanttBaseline'),
      'return { normalizeGanttBaseline };'
    ].join('\n')
  )();
  const { normalizeGanttBaseline } = baselineApi;
  const saved = normalizeGanttBaseline({
    savedAt: '2026-12-18',
    rows: {
      'p1::main': { startIso: '2026-12-01', endIso: '2026-12-20', extra: 'x' },
      'p1::bad': { startIso: 'nope', endIso: '2026-12-20' }
    }
  });
  assert.equal(saved.savedAt, '2026-12-18');
  assert.deepEqual(Object.keys(saved.rows), ['p1::main']);
  assert.deepEqual(saved.rows['p1::main'], { startIso: '2026-12-01', endIso: '2026-12-20' });
  assert.deepEqual(normalizeGanttBaseline(null), { savedAt: '', rows: {} });
  assert.ok(ganttSrc.includes('const saveBaselineSnapshot = () => {'), 'save baseline handler is missing');
  assert.ok(ganttSrc.includes('onClick={saveBaselineSnapshot}'), 'save baseline button is not wired');
  assert.ok(ganttSrc.includes('onSaveGanttBaseline({ savedAt: todayIso(), rows, name:'), 'save baseline does not send a dated snapshot');
  assert.ok(ganttSrc.includes('const [showBaseline, setShowBaseline] = useState(true);'), 'baseline is not shown by default');
  assert.ok(ganttSrc.includes('onClick={() => setShowBaseline((prev) => !prev)}'), 'show/hide toggle is not wired');
  assert.ok(ganttSrc.includes('aria-pressed={showBaseline}'), 'show/hide toggle does not expose pressed state');
  assert.ok(ganttSrc.includes("showBaseline ? tr('timeline.hideBaseline') : tr('timeline.showBaseline')"), 'toggle label does not switch');
  assert.ok(ganttSrc.includes('{showBaseline && baselineBar ? ('), 'baseline bars do not follow the toggle');
  assert.ok(ganttSrc.includes('hasFrozenBaseline && onRestoreGanttBaseline'), 'restore button ignores the saved snapshot');
  assert.ok(ganttSrc.includes('onClick={onRestoreGanttBaseline}'), 'restore button is not wired');
  assert.ok(ganttSrc.includes("ganttBaseline && ganttBaseline.savedAt ? ` (${ganttBaseline.savedAt})` : ''"), 'legend does not show the saved date');
  assert.ok(codeSrc.includes("'ganttBaseline',") && codeSrc.includes('PERSISTED_SLICES'), 'ganttBaseline is not a persisted workspace slice');
  assert.ok(appSrc.includes('const [ganttBaseline, setGanttBaseline] = useState({ savedAt: \'\', rows: {} });'), 'ganttBaseline state is missing');
  assert.ok(appSrc.includes('setGanttBaseline(normalizeGanttBaseline(data.ganttBaseline));'), 'ganttBaseline is not hydrated');
  assert.ok(appSrc.includes('const handleSaveGanttBaseline = (snapshot) => {'), 'save handler is missing');
  assert.ok(appSrc.includes('const handleRestoreGanttBaseline = () => {'), 'restore handler is missing');
  assert.ok(appSrc.includes("t('timeline.baselineRestored')") && appSrc.includes("t('ui.undo')"), 'restore toast has no Undo');
  assert.ok(appSrc.includes('onRestoreGanttBaseline={handleRestoreGanttBaseline}'), 'restore handler is not passed to the view');
  const keys = [
    'timeline.baseline',
    'timeline.saveBaseline',
    'timeline.showBaseline',
    'timeline.hideBaseline',
    'timeline.restoreBaseline',
    'timeline.baselineSaved',
    'timeline.baselineRestored'
  ];
  for (const key of keys) {
    const re = new RegExp("'" + key.replace(/\./g, '\\.') + "'", 'g');
    assert.equal((dataSrc.match(re) || []).length, 3, `${key} should appear once per language`);
  }
  for (const label of [
    'Save baseline',
    'บันทึกแผนฐาน',
    '基準計画を保存',
    'Show baseline',
    'แสดงแผนฐาน',
    '基準計画を表示',
    'Hide baseline',
    'ซ่อนแผนฐาน',
    '基準計画を隠す',
    'Restore baseline',
    'คืนค่าแผนฐาน',
    '基準計画に戻す'
  ]) {
    assert.ok(dataSrc.includes(`'${label}'`), `missing translated label: ${label}`);
  }
});

check('multi-step undo keeps a history stack and wires a toolbar button and Ctrl+Z', () => {
  const appSrc = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');
  assert.ok(appSrc.includes('const ganttUndoRef = useRef([]);'), 'undo history ref is missing');
  assert.ok(appSrc.includes('const [ganttUndoCount, setGanttUndoCount] = useState(0);'), 'undo count state is missing');
  assert.ok(appSrc.includes('const pushGanttUndo = () => {'), 'undo push helper is missing');
  assert.ok(appSrc.includes('const undoGanttChange = () => {'), 'undo handler is missing');
  assert.ok(appSrc.includes('ganttUndoRef.current.push({ ganttTaskMeta, parallelTasks, scheduleOverrides, fatpMihByProject });'), 'undo does not capture all three state slices and FATP MIH');
  assert.ok(appSrc.includes('fatpMihByProject[project.id] = byLineKey;'), 'undo does not snapshot buildMatrix FATP MIH');
  assert.ok(appSrc.includes("if (prior.fatpMihByProject && typeof setProjects === 'function')"), 'undo does not restore buildMatrix FATP MIH');
  assert.ok(appSrc.includes('ganttUndoRef.current.length > 30'), 'undo stack is not capped');
  assert.ok(appSrc.includes("setGanttTaskMeta(normalizeGanttTaskMeta(prior.ganttTaskMeta || {}));"), 'undo does not restore task meta');
  assert.ok(appSrc.includes('setParallelTasks(prior.parallelTasks || {});'), 'undo does not restore custom tasks');
  assert.ok(appSrc.includes('setScheduleOverrides(prior.scheduleOverrides || {});'), 'undo does not restore schedule overrides');
  assert.ok(appSrc.includes("showToast(toastText('timeline.undone'), 'success');"), 'undo does not toast');
  const pushSites = (appSrc.match(/pushGanttUndo\(\)/g) || []).length;
  assert.ok(pushSites >= 4, 'undo is not pushed before date edits, drags, custom moves and baseline restore');
  assert.ok(appSrc.includes('onUndoGantt={undoGanttChange}') && appSrc.includes('canUndoGantt={ganttUndoCount > 0}'), 'undo is not wired to the view');
  assert.ok(ganttSrc.includes("String(e.key).toLowerCase() !== 'z'"), 'Ctrl+Z handler is missing');
  assert.ok(ganttSrc.includes('onClick={() => onUndoGantt && onUndoGantt()}'), 'toolbar Undo button is not wired');
  assert.ok(ganttSrc.includes('disabled={!canUndoGantt || !onUndoGantt}'), 'Undo button is not disabled without history');
});

check('selected rows can be moved and resized in one bulk action', () => {
  const appSrc = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');
  assert.ok(ganttSrc.includes('const [selectedTaskKeys, setSelectedTaskKeys] = useState({});'), 'selection state is missing');
  assert.ok(ganttSrc.includes("role=\"checkbox\""), 'row selection checkbox is missing');
  assert.ok(ganttSrc.includes('onClick={(e) => {') && ganttSrc.includes('toggleTaskSelection('), 'checkbox is not wired to selection');
  assert.ok(ganttSrc.includes("applyBulkSelected('move', -1)") && ganttSrc.includes("applyBulkSelected('move', 1)"), 'bulk move buttons are missing');
  assert.ok(ganttSrc.includes("applyBulkSelected('resize', 1)") && ganttSrc.includes("applyBulkSelected('resize', -1)"), 'bulk resize buttons are missing');
  assert.ok(ganttSrc.includes("tr('timeline.selected', { count: selectedCount })"), 'selection count label is missing');
  assert.ok(ganttSrc.includes("tr('timeline.clearSelection')"), 'clear selection button is missing');
  assert.ok(ganttSrc.includes('const bulkRowDates = (row, mode, deltaDays) =>'), 'bulk date helper is missing');
  assert.ok(ganttSrc.includes('shiftWorkingDaysIso(endIso, deltaDays, holidays)'), 'bulk resize does not move finishes by working days');
  assert.ok(ganttSrc.includes('onBulkUpdateTaskDates(pending.map(({ update }) => update))'), 'bulk action does not send one batch');
  assert.ok(ganttSrc.includes('selectedTaskKeys[`${project.id}::${row.id}`]'), 'selected bar keyboard and drag moves do not include selected rows');
  assert.ok(appSrc.includes('const handleBulkUpdateTaskDates = (updatesList) => {'), 'bulk handler is missing');
  assert.ok(appSrc.includes('const metaUpdates = updates.filter((u) => !u.customId);'), 'bulk handler does not split built-in and custom rows');
  assert.ok(appSrc.includes('const customUpdates = updates.filter((u) => u.customId);'), 'bulk handler does not update custom rows');
  assert.ok(appSrc.includes("onBulkUpdateTaskDates={handleBulkUpdateTaskDates}"), 'bulk handler is not wired to the view');
  assert.ok(appSrc.includes("showToast(toastText('timeline.bulkMoved', { count: updates.length })"), 'bulk action has no toast');
  const bulkStart = appSrc.indexOf('const handleBulkUpdateTaskDates');
  assert.ok(appSrc.slice(bulkStart, bulkStart + 1200).includes('pushGanttUndo();'), 'bulk action is not one undo step');
});

check('named baselines keep up to 10 normalized snapshots and switch the active one', () => {
  const appSrc = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');
  const api = new Function(
    [
      extractFunction(dataSrc, 'parseIsoDate'),
      extractFunction(dataSrc, 'isoDateParts'),
      extractFunction(dataSrc, 'normalizeGanttBaseline'),
      'return { normalizeGanttBaseline };'
    ].join('\n')
  )();
  const norm = api.normalizeGanttBaseline;
  const withSnaps = norm({
    savedAt: '2026-12-18',
    rows: { 'p1::main': { startIso: '2026-12-01', endIso: '2026-12-20' } },
    activeId: 'b1',
    snapshots: [
      { id: 'b1', name: 'Gate 2', savedAt: '2026-12-18', rows: { 'p1::main': { startIso: '2026-12-01', endIso: '2026-12-20', junk: 1 } } },
      { id: 'bad', name: 'Empty', savedAt: '2026-12-17', rows: { x: { startIso: 'nope', endIso: '2026-12-01' } } }
    ]
  });
  assert.equal(withSnaps.snapshots.length, 1, 'invalid snapshot should be dropped');
  assert.equal(withSnaps.snapshots[0].name, 'Gate 2');
  assert.deepEqual(withSnaps.snapshots[0].rows['p1::main'], { startIso: '2026-12-01', endIso: '2026-12-20' });
  assert.equal(withSnaps.activeId, 'b1');
  const noSnaps = norm({ savedAt: '2026-12-18', rows: {} });
  assert.equal('snapshots' in noSnaps, false, 'empty snapshot list should stay out of the shape');
  assert.equal('activeId' in noSnaps, false, 'active id should stay out of the shape when no snapshots exist');
  assert.ok(ganttSrc.includes('const [baselineName, setBaselineName] = useState(\'\');'), 'baseline name state is missing');
  assert.ok(ganttSrc.includes("placeholder={tr('timeline.baselineNamePlaceholder')}"), 'baseline name input is missing');
  assert.ok(ganttSrc.includes('name: baselineName.trim()'), 'save baseline does not send the name');
  assert.ok(ganttSrc.includes("ganttBaseline.snapshots.length > 1 && onSelectGanttBaseline"), 'baseline selector is missing');
  assert.ok(ganttSrc.includes('onSelectGanttBaseline(e.target.value);'), 'baseline selector is not wired');
  assert.ok(ganttSrc.includes("tr('timeline.activeBaselineShort')") && ganttSrc.includes("tr('timeline.compareShort')"), 'baseline selects need visible labels');
  assert.ok(ganttSrc.includes('snap.id !== (ganttBaseline.activeId || \'\')'), 'compare list should exclude the active baseline');
  assert.ok(appSrc.includes('const handleSelectGanttBaseline = (id) => {'), 'select baseline handler is missing');
  assert.ok(appSrc.includes('const snapshots = [...existing, entry].slice(-10);'), 'named baselines are not capped at 10');
  assert.ok(appSrc.includes('const name = String((snapshot && snapshot.name) || \'\').trim() || next.savedAt;'), 'unnamed baseline should fall back to the saved date');
  assert.ok(appSrc.includes('onSelectGanttBaseline={handleSelectGanttBaseline}'), 'select baseline handler is not wired');
});

check('keyboard and drag moves announce results, auto-scroll near edges, jump to base date and show finish variance', () => {
  assert.ok(ganttSrc.includes('role="status" aria-live="polite"'), 'live region is missing');
  assert.ok(ganttSrc.includes("tr('timeline.srMoved'"), 'screen reader move message is missing');
  assert.ok(ganttSrc.includes("tr('timeline.srBulkMoved'"), 'screen reader bulk message is missing');
  assert.ok(ganttSrc.includes('setSrAnnouncement('), 'move handlers do not set the announcement');
  const moveStart = ganttSrc.indexOf('const handleBarPointerMove');
  const moveWin = ganttSrc.slice(moveStart, moveStart + 1400);
  assert.ok(moveWin.includes('boardScrollRef.current'), 'drag move does not read the board scroller');
  assert.ok(moveWin.includes('const edge = 60'), 'drag auto-scroll edge zone is missing');
  assert.ok(moveWin.includes('board.scrollLeft += step') && moveWin.includes('gesture.startX -= step'), 'drag auto-scroll does not keep the drag offset aligned');
  assert.ok(ganttSrc.includes("tr('timeline.jumpBaseline')"), 'baseline jump button is missing');
  assert.ok(ganttSrc.includes('scrollBoardToIso(ganttBaseline.savedAt)'), 'baseline jump does not scroll to the saved date');
  assert.ok(ganttSrc.includes("tr('timeline.outline.variance')"), 'variance title is missing');
  assert.ok(ganttSrc.includes('diffDaysIso(baseRow.endIso, rowEndIso)'), 'variance does not compare finish dates');
  assert.ok(ganttSrc.includes("tr('timeline.varianceLate'") && ganttSrc.includes("tr('timeline.varianceEarly'"), 'variance labels are missing');
  assert.ok(ganttSrc.includes('diffDaysIso(baseRow.startIso, rowStartIso)'), 'start variance does not compare start dates');
  assert.ok(ganttSrc.includes("tr('timeline.baselineSummary'"), 'baseline summary is missing');
  assert.ok(ganttSrc.includes('late += 1') && ganttSrc.includes('early += 1'), 'baseline summary does not count late and early rows');
  assert.ok(ganttSrc.includes('rowBaselineMoves(') && ganttSrc.includes('startDelta > 0 || endDelta > 0'), 'baseline summary ignores start variance');
  assert.ok(ganttSrc.includes("setOutlineFilter('late')") && ganttSrc.includes("setOutlineFilter('early')"), 'baseline summary counts are not clickable filters');
  assert.ok(ganttSrc.includes('setBulkConflictKeys(Object.fromEntries(stageKeys'), 'bulk stage conflicts do not highlight rows');
  assert.ok(ganttSrc.includes('setBulkConflictKeys(Object.fromEntries(linkKeys'), 'bulk link conflicts do not highlight rows');
  assert.ok(ganttSrc.includes("tr('timeline.clearEdits')"), 'clear edits since baseline button is missing');
  assert.ok(ganttSrc.includes('compareBaselineId') && ganttSrc.includes("tr('timeline.compareSummary'"), 'baseline compare control is missing');
  assert.ok(readFileSync(ROOT + '/Part2_App.html', 'utf8').includes('setScheduleOverrides({});'), 'clear edits does not reset schedule overrides');
});

check('new undo, bulk, baseline, screen reader, jump and variance labels exist in English, Thai and Japanese', () => {
  const keys = [
    'timeline.undo',
    'timeline.undone',
    'timeline.selected',
    'timeline.clearSelection',
    'timeline.moveEarlier',
    'timeline.moveLater',
    'timeline.finishLater',
    'timeline.finishEarlier',
    'timeline.bulkMoved',
    'timeline.bulkResized',
    'timeline.srMoved',
    'timeline.srBulkMoved',
    'timeline.selectRow',
    'timeline.baselineNamePlaceholder',
    'timeline.baselineSelectLabel',
    'timeline.jumpBaseline',
    'timeline.varianceLate',
    'timeline.varianceEarly',
    'timeline.outline.variance',
    'timeline.baselineSummary',
    'timeline.baselineSummaryLabel',
    'timeline.lateCount',
    'timeline.earlyCount',
    'timeline.filterLate',
    'timeline.filterEarly',
    'timeline.bulkConflictRow',
    'timeline.clearEdits',
    'timeline.clearEditsHint',
    'timeline.compareSelectLabel',
    'timeline.comparePlaceholder',
    'timeline.compareSummary',
    'timeline.activeBaselineShort',
    'timeline.compareShort'
  ];
  for (const key of keys) {
    const re = new RegExp("'" + key.replace(/\./g, '\\.') + "'", 'g');
    assert.equal((dataSrc.match(re) || []).length, 3, `${key} should appear once per language`);
  }
  for (const label of [
    'Undo last change',
    'เลิกแก้ไขล่าสุด',
    '直前の変更を元に戻す',
    'Move earlier',
    'เลื่อนเร็วขึ้น',
    '前へ移動',
    'Finish later',
    'เลื่อนวันเสร็จช้าลง',
    '完了を後ろへ',
    'Clear selection',
    'ล้างการเลือก',
    '選択を解除',
    'Active baseline',
    'แผนฐานที่ใช้งาน',
    '使用中の基準計画',
    'Baseline date',
    'วันที่แผนฐาน',
    '基準計画の日付',
    'Late {days}d',
    'ช้า {days} วัน',
    '{days} 日遅れ',
    'Baseline: {late} late, {early} early',
    'แผนฐาน: ช้า {late} รายการ เร็วขึ้น {early} รายการ',
    '基準計画: 遅れ {late} 件、早い {early} 件'
  ]) {
    assert.ok(dataSrc.includes(`'${label}'`), `missing translated label: ${label}`);
  }
});

check('undo stack runs: undo restores task meta, custom tasks, overrides and buildMatrix FATP MIH in order and caps at 30', () => {
  const appSrc = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');
  const start = appSrc.indexOf('const pushGanttUndo = () => {');
  const end = appSrc.indexOf('const handleSaveGanttBaseline = (snapshot) => {');
  assert.ok(start !== -1 && end > start, 'undo handlers not found');
  const undoSlice = appSrc.slice(start, end);
  const makeRunner = (initial) => {
    const state = { ...initial, toasts: [], undoCount: 0, ganttUndoRef: { current: [] } };
    const src = [
      'const ganttUndoRef = state.ganttUndoRef;',
      'let ganttTaskMeta = state.ganttTaskMeta;',
      'let parallelTasks = state.parallelTasks;',
      'let scheduleOverrides = state.scheduleOverrides;',
      'let projects = state.projects;',
      'const setGanttTaskMeta = (v) => { ganttTaskMeta = typeof v === "function" ? v(ganttTaskMeta) : v; state.ganttTaskMeta = ganttTaskMeta; };',
      'const setParallelTasks = (v) => { parallelTasks = typeof v === "function" ? v(parallelTasks) : v; state.parallelTasks = parallelTasks; };',
      'const setScheduleOverrides = (v) => { scheduleOverrides = typeof v === "function" ? v(scheduleOverrides) : v; state.scheduleOverrides = scheduleOverrides; };',
      'const setProjects = (v) => { projects = typeof v === "function" ? v(projects) : v; state.projects = projects; };',
      'const setGanttUndoCount = (n) => { state.undoCount = n; };',
      'const normalizeGanttTaskMeta = (v) => (v && typeof v === "object" ? { ...v } : {});',
      'const showToast = (key, type, opts) => { state.toasts.push({ key, type, opts }); };',
      'const t = (key) => key;',
      'const toastText = (key) => key;',
      undoSlice,
      'return { pushGanttUndo, undoGanttChange, setCurrent: (v) => { ganttTaskMeta = v.ganttTaskMeta; parallelTasks = v.parallelTasks; scheduleOverrides = v.scheduleOverrides; projects = v.projects; state.ganttTaskMeta = ganttTaskMeta; state.parallelTasks = parallelTasks; state.scheduleOverrides = scheduleOverrides; state.projects = projects; } };'
    ].join('\n');
    return { state, runner: new Function('state', src)(state) };
  };
  const snap = (marker, mih = '2027-03-01') => ({
    ganttTaskMeta: { [`p::${marker}`]: { startIso: '2026-12-01', endIso: '2026-12-05' } },
    parallelTasks: { p: [{ id: 'c1', startIso: '2026-12-01' }] },
    scheduleOverrides: { p: { marker } },
    projects: [{
      id: 'p',
      model: 'X4026',
      buildMatrix: [
        { config: 'ME11', side: 'LHS', fatpMih: mih, total: 100 },
        { config: 'ME12', side: 'RHS', fatpMih: '2027-02-02', total: 200 }
      ]
    }]
  });
  const first = makeRunner(snap(0, '2027-03-01'));
  first.runner.pushGanttUndo();
  first.runner.setCurrent(snap(1, '2027-04-01'));
  first.runner.pushGanttUndo();
  first.runner.setCurrent(snap(2, '2027-05-01'));
  first.runner.undoGanttChange();
  assert.deepEqual(first.state.ganttTaskMeta, snap(1).ganttTaskMeta);
  assert.deepEqual(first.state.parallelTasks, snap(1).parallelTasks);
  assert.deepEqual(first.state.scheduleOverrides, snap(1).scheduleOverrides);
  assert.deepEqual(first.state.projects, snap(1, '2027-04-01').projects, 'undo should restore buildMatrix FATP MIH');
  assert.equal(first.state.undoCount, 1);
  assert.equal(first.state.toasts.length, 1);
  assert.equal(first.state.toasts[0].key, 'timeline.undone');
  assert.equal(first.state.toasts[0].type, 'success');
  first.runner.undoGanttChange();
  assert.deepEqual(first.state.ganttTaskMeta, snap(0).ganttTaskMeta);
  assert.deepEqual(first.state.parallelTasks, snap(0).parallelTasks);
  assert.deepEqual(first.state.scheduleOverrides, snap(0).scheduleOverrides);
  assert.deepEqual(first.state.projects, snap(0, '2027-03-01').projects, 'second undo should restore the older FATP MIH');
  assert.equal(first.state.projects[0].buildMatrix[0].total, 100, 'undo should keep other buildMatrix fields');
  assert.equal(first.state.undoCount, 0);
  first.runner.undoGanttChange();
  assert.equal(first.state.toasts.length, 2, 'empty undo should do nothing');
  assert.deepEqual(first.state.scheduleOverrides, snap(0).scheduleOverrides);

  const capped = makeRunner(snap(0));
  for (let i = 0; i < 35; i += 1) {
    capped.runner.setCurrent(snap(i));
    capped.runner.pushGanttUndo();
  }
  assert.equal(capped.state.ganttUndoRef.current.length, 30, 'undo stack should keep only 30 entries');
  capped.runner.setCurrent(snap(99));
  for (let i = 0; i < 30; i += 1) capped.runner.undoGanttChange();
  assert.deepEqual(capped.state.scheduleOverrides, snap(5).scheduleOverrides, 'oldest kept undo should be restored last');
  assert.equal(capped.state.undoCount, 0);
  capped.runner.undoGanttChange();
  assert.deepEqual(capped.state.scheduleOverrides, snap(5).scheduleOverrides, 'undo with empty stack should keep state');
});

check('timeline bar label counts working days, including a weekend start', () => {
  const api = new Function(
    [
      extractFunction(dataSrc, 'parseIsoDate'),
      extractFunction(dataSrc, 'addDaysIso'),
      extractFunction(dataSrc, 'diffDaysIso'),
      extractFunction(dataSrc, 'isoDateParts'),
      extractFunction(dataSrc, 'holidayTypeMap'),
      extractFunction(dataSrc, 'isWorkingDayIso'),
      extractFunction(dataSrc, 'countWorkingDaysIso'),
      'return { countWorkingDaysIso };'
    ].join('\n')
  )();
  const holidays = [{ id: 'h1', date: '2026-12-28', name: '', type: 'holiday' }, { id: 'h2', date: '2026-12-29', name: '', type: 'holiday' }];
  // Sun 27 to Wed 30: Mon, Tue, Wed are working days, so 3 (not 4 calendar days).
  assert.equal(api.countWorkingDaysIso('2026-12-27', '2026-12-30', []), 3, 'weekend start counts only working days');
  // Mon 21 is a holiday here, so Mon 21 to Fri 25 is 4 working days (not 5).
  assert.equal(api.countWorkingDaysIso('2026-12-28', '2026-12-31', holidays), 2, 'holiday is not counted');
  assert.equal(api.countWorkingDaysIso('2026-12-30', '2026-12-27', []), 0, 'reversed span counts 0');
});

check('bulk date helper moves and resizes rows by working days, preserves length and skips unselectable rows', () => {
  const dataApi = new Function(
    [
      extractFunction(dataSrc, 'parseIsoDate'),
      extractFunction(dataSrc, 'addDaysIso'),
      extractFunction(dataSrc, 'diffDaysIso'),
      extractFunction(dataSrc, 'isoDateParts'),
      extractFunction(dataSrc, 'holidayTypeMap'),
      extractFunction(dataSrc, 'isWorkingDayIso'),
      extractFunction(dataSrc, 'countWorkingDaysIso'),
      extractFunction(dataSrc, 'shiftWorkingDaysIso'),
      'return { addDaysIso, diffDaysIso, shiftWorkingDaysIso, isWorkingDayIso, countWorkingDaysIso };'
    ].join('\n')
  )();
  const start = viewsSrc.indexOf('const depRowMilestoneIso =');
  const end = viewsSrc.indexOf('const outlineFilterOptions =', start);
  assert.ok(start !== -1 && end > start, 'bulk helper slice not found');
  const bulkSlice = viewsSrc.slice(start, end);
  const runBulk = (cfg) => new Function(
    'shiftWorkingDaysIso', 'countWorkingDaysIso', 'addDaysIso', 'diffDaysIso', 'isWorkingDayIso', 'holidays', 'projects', 'appliedTaskPlanByProject',
    'selectedTaskKeys', 'setSelectedTaskKeys', 'setSrAnnouncement', 'onBulkUpdateTaskDates', 'tr',
    'showToast', 'toastText', 'onDepWarn', 'ganttTaskMeta', 'ganttTaskMetaFor', 'ganttTaskPredecessorKeys',
    'ganttLinkViolation', 'stageMoveConflict', 'shiftScheduleBuildSpan', 'lineGateSchedule', 'scheduleOverrides',
    'setBulkConflictKeys', 'useMemo', 'ganttBaseline', 'compareBaselineId', 'baselinePlanByProject', 'hasFrozenBaseline',
    bulkSlice + '\nreturn { bulkRowDates, applyBulkSelected, isBulkSelectableRow, bulkLinkConflictKeys };'
  )(
    dataApi.shiftWorkingDaysIso, dataApi.countWorkingDaysIso, dataApi.addDaysIso, dataApi.diffDaysIso, dataApi.isWorkingDayIso, cfg.holidays, cfg.projects,
    cfg.appliedTaskPlanByProject, cfg.selectedTaskKeys, () => {},
    cfg.setSrAnnouncement, cfg.onBulkUpdateTaskDates, cfg.tr,
    () => {}, (key) => key, () => {}, {}, () => ({}), () => [], () => false, () => null, (schedule) => schedule, () => null, {}, () => {}, () => null,
    {}, '', {}, false
  );
  const holidays = [{ id: 'h1', date: '2026-12-28', name: '', type: 'holiday' }, { id: 'h2', date: '2026-12-29', name: '', type: 'holiday' }];
  const rows = [
    { id: 't1', kind: 'task', label: 'Task 1', startIso: '2026-12-18', endIso: '2026-12-22' },
    { id: 'm1', kind: 'milestone', milestoneKind: 'PBR', milestoneIso: '2026-12-18', label: 'PBR' },
    { id: 'c1', kind: 'custom', customId: 'cust-1', startIso: '2026-12-18', endIso: '2026-12-22', label: 'Custom' },
    { id: 'e1', kind: 'milestone', milestoneKind: 'ETD', milestoneIso: '2026-12-18', label: 'ETD' },
    { id: 'u1', kind: 'task', label: 'Unselected', startIso: '2026-12-18', endIso: '2026-12-22' }
  ];
  const calls = [];
  const announcements = [];
  const api = runBulk({
    holidays,
    projects: [{ id: 'p1' }],
    appliedTaskPlanByProject: { p1: rows },
    selectedTaskKeys: { 'p1::t1': true, 'p1::m1': true, 'p1::c1': true, 'p1::e1': true },
    selectedCount: 4,
    onBulkUpdateTaskDates: (updates) => calls.push(updates),
    setSrAnnouncement: (text) => announcements.push(text),
    tr: (key, vars) => `${key}:${JSON.stringify(vars || {})}`
  });
  assert.equal(api.isBulkSelectableRow(rows[0]), true);
  assert.equal(api.isBulkSelectableRow(rows[1]), true);
  assert.equal(api.isBulkSelectableRow(rows[3]), false);
  assert.deepEqual(api.bulkRowDates(rows[0], 'move', 1), ['2026-12-21', '2026-12-23'], 'move should keep working-day length');
  // Real holidays Dec 28 and 29: Sun 27 to Wed 30 has 1 working day (Wed 30). Moving 1 day lands on Wed 30.
  assert.deepEqual(api.bulkRowDates({ id: 'w1', kind: 'task', startIso: '2026-12-27', endIso: '2026-12-30' }, 'move', 1), ['2026-12-30', '2026-12-30'], 'weekend start should keep working-day length');
  assert.deepEqual(api.bulkRowDates(rows[1], 'move', 1), ['2026-12-21', '2026-12-21'], 'milestone move should land on the next working day');
  assert.equal(api.bulkRowDates(rows[1], 'resize', 1), null, 'milestone resize should be skipped');
  assert.deepEqual(api.bulkRowDates(rows[2], 'resize', 1), ['2026-12-18', '2026-12-23'], 'resize should move finish one working day');
  assert.equal(api.bulkRowDates({ id: 's1', kind: 'task', startIso: '2026-12-22', endIso: '2026-12-22' }, 'resize', -1), null, 'resize should not move finish before start');
  api.applyBulkSelected('move', 1);
  assert.equal(calls.length, 1, 'bulk move should send one batch');
  assert.deepEqual(calls[0].map((u) => u.rowId), ['t1', 'm1', 'c1']);
  assert.equal('customId' in calls[0][0], false);
  assert.equal(calls[0][2].customId, 'cust-1');
  assert.deepEqual({ startIso: calls[0][0].startIso, endIso: calls[0][0].endIso }, { startIso: '2026-12-21', endIso: '2026-12-23' });
  assert.ok(announcements[0].startsWith('timeline.srBulkMoved:'));
  assert.deepEqual(JSON.parse(announcements[0].slice(announcements[0].indexOf(':') + 1)), { count: 3 });

  const resizeCalls = [];
  const resizeAnnouncements = [];
  const resizeApi = runBulk({
    holidays,
    projects: [{ id: 'p1' }],
    appliedTaskPlanByProject: { p1: rows },
    selectedTaskKeys: { 'p1::t1': true, 'p1::m1': true, 'p1::c1': true, 'p1::e1': true },
    selectedCount: 4,
    onBulkUpdateTaskDates: (updates) => resizeCalls.push(updates),
    setSrAnnouncement: (text) => resizeAnnouncements.push(text),
    tr: (key, vars) => `${key}:${JSON.stringify(vars || {})}`
  });
  resizeApi.applyBulkSelected('resize', 1);
  assert.equal(resizeCalls.length, 1);
  assert.deepEqual(resizeCalls[0].map((u) => u.rowId), ['t1', 'c1']);
  assert.deepEqual({ startIso: resizeCalls[0][0].startIso, endIso: resizeCalls[0][0].endIso }, { startIso: '2026-12-18', endIso: '2026-12-23' });
  assert.ok(resizeAnnouncements[0].startsWith('timeline.bulkResized:'));
  assert.deepEqual(JSON.parse(resizeAnnouncements[0].slice(resizeAnnouncements[0].indexOf(':') + 1)), { count: 2 });

  let noCall = 0;
  const noneApi = runBulk({
    holidays,
    projects: [{ id: 'p1' }],
    appliedTaskPlanByProject: { p1: rows },
    selectedTaskKeys: {},
    selectedCount: 0,
    onBulkUpdateTaskDates: () => { noCall += 1; },
    setSrAnnouncement: () => {},
    tr: (key) => key
  });
  noneApi.applyBulkSelected('move', 1);
  assert.equal(noCall, 0, 'bulk action with no selection should not send an update');
});

check('named baseline save and select run: caps at 10, defaults the name, normalizes rows and switches active snapshot', () => {
  const dataApi = new Function(
    [
      extractFunction(dataSrc, 'parseIsoDate'),
      extractFunction(dataSrc, 'isoDateParts'),
      extractFunction(dataSrc, 'normalizeGanttBaseline'),
      'return { normalizeGanttBaseline };'
    ].join('\n')
  )();
  const appSrc = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');
  const start = appSrc.indexOf('const handleSaveGanttBaseline = (snapshot) => {');
  const end = appSrc.indexOf('const handleBulkUpdateTaskDates = (updatesList) => {', start);
  assert.ok(start !== -1 && end > start, 'baseline handlers not found');
  const baselineSlice = appSrc.slice(start, end);
  const state = { ganttBaseline: { savedAt: '', rows: {} }, toasts: [], clock: 1000 };
  const src = [
    'let ganttBaseline = state.ganttBaseline;',
    'const Date = { now: () => (state.clock += 1) };',
    'const setGanttBaseline = (v) => { ganttBaseline = v; state.ganttBaseline = v; };',
    'const showToast = (...args) => state.toasts.push(args);',
    "const t = (key, vars) => `${key}:${JSON.stringify(vars || {})}`;",
    "const toastText = (key, vars) => `${key}:${JSON.stringify(vars || {})}`;",
    baselineSlice,
    'return { handleSaveGanttBaseline, handleSelectGanttBaseline };'
  ].join('\n');
  const runner = new Function('state', 'normalizeGanttBaseline', src)(state, dataApi.normalizeGanttBaseline);
  runner.handleSaveGanttBaseline({ savedAt: '2026-12-18', rows: { bad: { startIso: 'nope', endIso: 'nope' } }, name: 'Bad' });
  assert.deepEqual(state.ganttBaseline, { savedAt: '', rows: {} }, 'baseline with no valid rows should not save');
  assert.equal(state.toasts.length, 0);

  runner.handleSaveGanttBaseline({ savedAt: '2026-12-18', rows: { 'p1::a': { startIso: '2026-12-01', endIso: '2026-12-05', junk: 1 } }, name: ' Gate 2 ' });
  let gb = state.ganttBaseline;
  assert.equal(gb.savedAt, '2026-12-18');
  assert.deepEqual(gb.rows, { 'p1::a': { startIso: '2026-12-01', endIso: '2026-12-05' } });
  assert.equal(gb.snapshots.length, 1);
  assert.equal(gb.snapshots[0].name, 'Gate 2');
  assert.equal(gb.activeId, gb.snapshots[0].id);
  assert.ok(state.toasts[0][0].startsWith('timeline.baselineSaved:'));
  assert.equal(state.toasts[0][1], 'success');

  runner.handleSaveGanttBaseline({ savedAt: '2026-12-17', rows: { 'p1::b': { startIso: '2026-12-02', endIso: '2026-12-06' } }, name: '   ' });
  gb = state.ganttBaseline;
  assert.equal(gb.snapshots.length, 2);
  assert.equal(gb.snapshots[1].name, '2026-12-17', 'blank name should fall back to the saved date');

  for (let i = 0; i < 12; i += 1) {
    runner.handleSaveGanttBaseline({ savedAt: '2026-12-16', rows: { [`p1::n${i}`]: { startIso: '2026-12-03', endIso: '2026-12-07' } }, name: `B${i}` });
  }
  gb = state.ganttBaseline;
  assert.equal(gb.snapshots.length, 10, 'baseline history should cap at 10 snapshots');
  assert.deepEqual(gb.snapshots.map((snap) => snap.name), ['B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'B10', 'B11']);
  assert.equal(gb.activeId, gb.snapshots[9].id);
  assert.deepEqual(gb.rows, { 'p1::n11': { startIso: '2026-12-03', endIso: '2026-12-07' } });
  assert.equal(new Set(gb.snapshots.map((snap) => snap.id)).size, 10, 'snapshot ids should be unique');

  const first = gb.snapshots[0];
  const snapshotsBefore = JSON.stringify(gb.snapshots);
  runner.handleSelectGanttBaseline(first.id);
  gb = state.ganttBaseline;
  assert.equal(gb.activeId, first.id);
  assert.equal(gb.savedAt, first.savedAt);
  assert.deepEqual(gb.rows, first.rows);
  assert.equal(JSON.stringify(gb.snapshots), snapshotsBefore, 'switching baseline should keep all snapshots');
  const beforeMissing = JSON.stringify(gb);
  const toastCount = state.toasts.length;
  runner.handleSelectGanttBaseline('missing-id');
  assert.equal(JSON.stringify(state.ganttBaseline), beforeMissing, 'unknown baseline id should not change state');
  assert.equal(state.toasts.length, toastCount, 'unknown baseline id should not toast');
});

check('bulk moves and resizes reject stage and dependency conflicts with a warning and no updates', () => {
  const sliceConst = (name) => {
    const start = dataSrc.indexOf(`const ${name} =`);
    assert.ok(start !== -1, `${name} not found`);
    const end = dataSrc.indexOf('\n];', start);
    assert.ok(end !== -1, `${name} has no closing bracket`);
    return dataSrc.slice(start, end + 3);
  };
  const realApi = new Function(
    [
      extractFunction(dataSrc, 'parseIsoDate'),
      extractFunction(dataSrc, 'addDaysIso'),
      extractFunction(dataSrc, 'diffDaysIso'),
      extractFunction(dataSrc, 'isoDateParts'),
      extractFunction(dataSrc, 'firstIsoDateIn'),
      extractFunction(dataSrc, 'holidayTypeMap'),
      extractFunction(dataSrc, 'isWorkingDayIso'),
      extractFunction(dataSrc, 'countWorkingDaysIso'),
      extractFunction(dataSrc, 'shiftWorkingDaysIso'),
      extractFunction(dataSrc, 'ganttLinkViolation'),
      sliceConst('GANTT_STAGES'),
      sliceConst('GANTT_WORKSTREAM_FIELDS'),
      sliceConst('GANTT_BUILD_SPAN_FIELDS'),
      extractFunction(dataSrc, 'stageMoveConflict'),
      extractFunction(dataSrc, 'shiftScheduleFields'),
      extractFunction(dataSrc, 'shiftScheduleBuildSpan'),
      'return { addDaysIso, diffDaysIso, shiftWorkingDaysIso, isWorkingDayIso, countWorkingDaysIso, ganttLinkViolation, stageMoveConflict, shiftScheduleBuildSpan };'
    ].join('\n')
  )();
  const start = viewsSrc.indexOf('const depRowMilestoneIso =');
  const end = viewsSrc.indexOf('const outlineFilterOptions =', start);
  assert.ok(start !== -1 && end > start, 'bulk helper slice not found');
  const bulkSlice = viewsSrc.slice(start, end);
  const runBulk = (cfg) => {
    const calls = [];
    const announcements = [];
    const toasts = [];
    let depWarns = 0;
    const scheduleOverrides = cfg.scheduleOverrides || {};
    const api = new Function(
      'shiftWorkingDaysIso', 'countWorkingDaysIso', 'addDaysIso', 'diffDaysIso', 'isWorkingDayIso', 'holidays', 'projects', 'appliedTaskPlanByProject',
      'selectedTaskKeys', 'setSelectedTaskKeys', 'setSrAnnouncement', 'onBulkUpdateTaskDates', 'tr',
      'showToast', 'toastText', 'onDepWarn', 'ganttTaskMeta', 'ganttTaskMetaFor', 'ganttTaskPredecessorKeys',
      'ganttLinkViolation', 'stageMoveConflict', 'shiftScheduleBuildSpan', 'lineGateSchedule', 'scheduleOverrides',
      'setBulkConflictKeys', 'useMemo', 'ganttBaseline', 'compareBaselineId', 'baselinePlanByProject', 'hasFrozenBaseline',
      bulkSlice + '\nreturn { applyBulkSelected, bulkStageConflict, bulkLinkConflict };'
    )(
      realApi.shiftWorkingDaysIso, realApi.countWorkingDaysIso, realApi.addDaysIso, realApi.diffDaysIso, realApi.isWorkingDayIso, cfg.holidays || [],
      cfg.projects || [{ id: 'p1' }], cfg.appliedTaskPlanByProject, cfg.selectedTaskKeys,
      () => {}, (text) => announcements.push(text), (updates) => calls.push(updates),
      (key, vars) => (vars && Object.keys(vars).length ? `${key}:${JSON.stringify(vars)}` : key),
      (message, tone) => toasts.push({ message, tone }),
      (key) => key,
      cfg.onDepWarn === undefined ? () => { depWarns += 1; } : cfg.onDepWarn,
      cfg.ganttTaskMeta || {},
      (metaMap, projectId, rowId) => (metaMap || {})[`${projectId}::${rowId}`] || {},
      (meta) => (meta && meta.predecessorKey ? [meta.predecessorKey] : []),
      realApi.ganttLinkViolation, realApi.stageMoveConflict, realApi.shiftScheduleBuildSpan,
      cfg.lineGateSchedule || null, scheduleOverrides, () => {}, () => null,
      {}, '', {}, false
    );
    return { api, calls, announcements, toasts, depWarns: () => depWarns, scheduleOverrides };
  };
  const holidays = [{ id: 'h1', date: '2026-12-28', name: '', type: 'holiday' }, { id: 'h2', date: '2026-12-29', name: '', type: 'holiday' }];
  const lineSchedule = {
    prepStart: '2026-12-01',
    bbr: '2026-12-10',
    mboStart: '2026-12-11',
    mboEnd: '2026-12-20',
    mainStart: '2026-12-22',
    mainEnd: '2026-12-25',
    oqcStart: '2026-12-26',
    oqcEnd: '2026-12-27',
    etd: '2026-12-28',
    mih: '2026-12-30'
  };
  const lineRow = {
    id: 'line1', kind: 'line', label: 'ME11-LHS', startIso: '2026-12-11', endIso: '2026-12-27',
    schedule: lineSchedule
  };
  const taskRow = { id: 't1', kind: 'task', label: 'Task', startIso: '2026-12-18', endIso: '2026-12-22' };

  const stageMove = runBulk({
    holidays,
    appliedTaskPlanByProject: { p1: [lineRow, taskRow] },
    selectedTaskKeys: { 'p1::line1': true, 'p1::t1': true }
  });
  stageMove.api.applyBulkSelected('move', -1);
  assert.equal(stageMove.calls.length, 0, 'stage-conflicting bulk move must not save any row');
  assert.deepEqual(stageMove.toasts, [{ message: 'timeline.dragConflict', tone: 'warning' }]);
  assert.equal(stageMove.depWarns(), 0);
  assert.equal(stageMove.announcements.length, 0);

  const resizeRow = {
    id: 'line2', kind: 'line', label: 'ME11-RHS', startIso: '2026-12-11', endIso: '2026-12-30',
    schedule: { ...lineSchedule, mainStart: '2026-12-22', mainEnd: '2026-12-25', oqcStart: '2026-12-26', oqcEnd: '2026-12-30', mih: '2026-12-30' }
  };
  const stageResize = runBulk({
    holidays,
    appliedTaskPlanByProject: { p1: [resizeRow, taskRow] },
    selectedTaskKeys: { 'p1::line2': true, 'p1::t1': true }
  });
  stageResize.api.applyBulkSelected('resize', 1);
  assert.equal(stageResize.calls.length, 0, 'stage-conflicting bulk resize must not save any row');
  assert.deepEqual(stageResize.toasts, [{ message: 'timeline.dragConflict', tone: 'warning' }]);
  assert.equal(stageResize.depWarns(), 0);

  const dependentRows = [
    { id: 'a', kind: 'task', label: 'A', startIso: '2026-12-18', endIso: '2026-12-22' },
    { id: 'b', kind: 'task', label: 'B', startIso: '2026-12-23', endIso: '2026-12-25' },
    { id: 'c', kind: 'task', label: 'C', startIso: '2026-12-28', endIso: '2026-12-30' }
  ];
  const meta = { 'p1::b': { predecessorKey: 'p1::a' } };
  const linkMove = runBulk({
    holidays,
    appliedTaskPlanByProject: { p1: dependentRows },
    selectedTaskKeys: { 'p1::a': true, 'p1::c': true },
    ganttTaskMeta: meta
  });
  linkMove.api.applyBulkSelected('move', 2);
  assert.equal(linkMove.calls.length, 0, 'dependency-breaking bulk move must not save any row');
  assert.equal(linkMove.depWarns(), 1, 'dependency-breaking bulk move should warn about the link');
  assert.equal(linkMove.toasts.length, 0);
  assert.equal(linkMove.announcements.length, 0);

  const linkResize = runBulk({
    holidays,
    appliedTaskPlanByProject: { p1: dependentRows },
    selectedTaskKeys: { 'p1::a': true, 'p1::c': true },
    ganttTaskMeta: meta
  });
  linkResize.api.applyBulkSelected('resize', 2);
  assert.equal(linkResize.calls.length, 0, 'dependency-breaking bulk resize must not save any row');
  assert.equal(linkResize.depWarns(), 1);
  assert.equal(linkResize.toasts.length, 0);

  const linkFallback = runBulk({
    holidays,
    appliedTaskPlanByProject: { p1: dependentRows },
    selectedTaskKeys: { 'p1::a': true, 'p1::c': true },
    ganttTaskMeta: meta,
    onDepWarn: null
  });
  linkFallback.api.applyBulkSelected('move', 2);
  assert.equal(linkFallback.calls.length, 0);
  assert.deepEqual(linkFallback.toasts, [{ message: 'ganttTask.depWarn', tone: 'warning' }]);

  const safeMove = runBulk({
    holidays,
    appliedTaskPlanByProject: { p1: dependentRows },
    selectedTaskKeys: { 'p1::b': true },
    ganttTaskMeta: meta
  });
  safeMove.api.applyBulkSelected('move', 1);
  assert.equal(safeMove.calls.length, 1, 'a bulk move that keeps links valid should save once');
  assert.equal(safeMove.calls[0].length, 1);
  assert.equal(safeMove.depWarns(), 0);
  assert.equal(safeMove.toasts.length, 0);
  assert.ok(safeMove.announcements[0].startsWith('timeline.srBulkMoved:'));
});

check('working-day chart: bar width is the working-day count times the day width, and weekend ends snap to the right column', () => {
  const scaleApi = new Function(
    [
      extractFunction(dataSrc, 'isoDateParts'),
      extractFunction(dataSrc, 'parseIsoDate'),
      extractFunction(dataSrc, 'addDaysIso'),
      extractFunction(dataSrc, 'holidayTypeMap'),
      extractFunction(dataSrc, 'isWorkingDayIso'),
      extractFunction(dataSrc, 'countWorkingDaysIso'),
      extractFunction(dataSrc, 'workingDayOffsetPx'),
      'return { countWorkingDaysIso, workingDayOffsetPx, isWorkingDayIso };'
    ].join('\n')
  )();
  const { countWorkingDaysIso, workingDayOffsetPx, isWorkingDayIso } = scaleApi;
  const holidays = [
    { id: '2026-12-28-holiday', date: '2026-12-28', name: '', type: 'holiday' },
    { id: '2026-12-29-holiday', date: '2026-12-29', name: '', type: 'holiday' }
  ];
  const MIN = '2026-11-15';
  const DAY = 14;
  const left = (iso) => workingDayOffsetPx(MIN, iso, holidays, DAY);

  // The view sizes bars from durationDays, the same count the label shows.
  assert.ok(ganttSrc.includes('(durationDays || 0) * dayWidthPx'), 'bar width must use the working-day count');
  assert.ok(ganttSrc.includes('workingDayOffsetPx(timelineBounds.minIso'), 'bar offsets must use the working-day scale');

  // Working-day span: width is count x day width, and the right edge lands on the end date column.
  const spanDays = countWorkingDaysIso('2026-11-18', '2026-12-11', holidays);
  assert.equal(spanDays, 18);
  assert.equal(spanDays * DAY, 252);
  assert.equal(left('2026-11-18') + spanDays * DAY, left('2026-12-11') + DAY);

  // A weekend start (Sun Nov 22) snaps forward to Monday Nov 23.
  assert.equal(left('2026-11-22'), left('2026-11-23'));
  assert.equal(left('2026-11-28'), left('2026-11-30'));
  // A range that starts on a Sunday still covers its working days.
  const sundayStartDays = countWorkingDaysIso('2026-11-22', '2026-12-15', holidays);
  assert.equal(sundayStartDays, 17);
  assert.equal(left('2026-11-22') + sundayStartDays * DAY, left('2026-12-15') + DAY);

  // A holiday snaps to the next working day (Dec 28 and Dec 29 are holidays).
  assert.equal(left('2026-12-28'), left('2026-12-30'));
  assert.equal(left('2026-12-29'), left('2026-12-30'));

  // A weekend end (Sun Dec 13) snaps to Monday Dec 14. The bar ends where that column starts.
  const sundayEndDays = countWorkingDaysIso('2026-11-30', '2026-12-13', holidays);
  assert.equal(sundayEndDays, 10);
  assert.equal(isWorkingDayIso('2026-12-13', holidays), false);
  assert.equal(left('2026-12-13'), left('2026-12-14'));
  assert.equal(left('2026-11-30') + sundayEndDays * DAY, left('2026-12-13'));
});

console.log(`\ntest-timeline-msproject-style: ${passed} checks passed`);
