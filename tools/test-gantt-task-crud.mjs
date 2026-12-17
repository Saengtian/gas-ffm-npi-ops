import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataSrc = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');
const appSrc = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');
const viewsSrc = readFileSync(ROOT + '/Part3_ViewsA.html', 'utf8').replace(/\r\n/g, '\n');
const modalSrc = readFileSync(ROOT + '/Part4_ViewsB.html', 'utf8').replace(/\r\n/g, '\n');

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found in source`);
  const end = src.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return src.slice(start, end + 2);
}

const api = new Function(
  [
    "const TASK_STATUS_OPTIONS = ['Open', 'To Do', 'In Progress', 'Blocked', 'Done'];",
    "function ganttTaskMetaKey(projectId, rowId) { return projectId && rowId ? `${projectId}::${rowId}` : ''; }",
    extractFunction(dataSrc, 'parseIsoDate'),
    extractFunction(dataSrc, 'addDaysIso'),
    extractFunction(dataSrc, 'ganttTaskMetaFor'),
    extractFunction(dataSrc, 'ganttTaskPredecessorKeys'),
    extractFunction(dataSrc, 'ganttWithPredecessorKeys'),
    extractFunction(dataSrc, 'normalizeGanttTaskMeta'),
    extractFunction(dataSrc, 'applyGanttTaskOverrides'),
    extractFunction(dataSrc, 'rollUpMainTaskDates'),
    extractFunction(dataSrc, 'ganttTaskRowCopyable'),
    extractFunction(dataSrc, 'buildCopiedTaskPlan'),
    extractFunction(dataSrc, 'ganttMilestoneDateField'),
    extractFunction(dataSrc, 'ganttScheduleWithDateOverride'),
    'return { normalizeGanttTaskMeta, applyGanttTaskOverrides, rollUpMainTaskDates, ganttTaskRowCopyable, buildCopiedTaskPlan, ganttScheduleWithDateOverride, ganttTaskPredecessorKeys, ganttWithPredecessorKeys };'
  ].join('\n')
)();

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

check('task meta keeps title, adjusted dates and hidden flag', () => {
  const out = api.normalizeGanttTaskMeta({
    'P1::R1': { title: '  New name  ', startIso: '2026-12-01', endIso: '2026-12-05' },
    'P1::R2': { startIso: 'bad', endIso: '2026-12-05', hidden: true },
    'P1::R3': { hidden: false }
  });
  assert.equal(out['P1::R1'].title, 'New name');
  assert.equal(out['P1::R1'].startIso, '2026-12-01');
  assert.equal(out['P1::R1'].endIso, '2026-12-05');
  assert.equal(out['P1::R2'].startIso, undefined, 'bad date must be dropped');
  assert.equal(out['P1::R2'].hidden, true);
  assert.equal(out['P1::R3'], undefined, 'hidden false alone is not an entry');
});

check('overrides rename, move and hide rows with their children', () => {
  const rows = [
    { id: 'A', kind: 'phase', depth: 0, label: 'Preparation', startIso: '2026-11-01', endIso: '2026-12-01' },
    { id: 'B', kind: 'task', depth: 1, label: 'Prep task', startIso: '2026-11-01', endIso: '2026-11-10' },
    { id: 'C', kind: 'milestone', depth: 1, label: 'BBR', milestoneIso: '2026-12-01' },
    { id: 'D', kind: 'task', depth: 0, label: 'Other', startIso: '2026-12-02', endIso: '2026-12-04' }
  ];
  const meta = {
    'P1::A': { title: 'Renamed phase', startIso: '2026-11-03', endIso: '2026-12-02' },
    'P1::B': { hidden: true },
    'P1::C': { startIso: '2026-12-05' }
  };
  const out = api.applyGanttTaskOverrides(rows, meta, 'P1');
  assert.deepEqual(out.map((r) => r.id), ['A', 'C', 'D'], 'hidden row and its child are removed');
  assert.equal(out[0].label, 'Renamed phase');
  assert.equal(out[0].startIso, '2026-11-03');
  assert.equal(out[0].endIso, '2026-12-02');
  assert.equal(out[0].dateOverridden, true);
  assert.equal(out[1].milestoneIso, '2026-12-05');
  assert.equal(out[2].label, 'Other', 'untouched row keeps its label');
  assert.equal(rows[0].label, 'Preparation', 'input rows are not mutated');
  const customMs = api.applyGanttTaskOverrides(
    [{ id: 'M', kind: 'custom', customMilestone: true, milestoneIso: '2026-12-01', startIso: '2026-12-01', endIso: '2026-12-01' }],
    { 'P1::M': { startIso: '2026-12-09' } },
    'P1'
  )[0];
  assert.equal(customMs.milestoneIso, '2026-12-09', 'moved custom milestone uses the new date');
  assert.equal(customMs.startIso, '2026-12-09', 'moved custom milestone start uses the new date');
  assert.equal(customMs.endIso, '2026-12-09', 'moved custom milestone end uses the new date');
});

check('main-task dates follow their subtasks', () => {
  const rows = [
    { id: 'P', kind: 'custom', depth: 0, label: 'Main', startIso: '2026-12-01', endIso: '2026-12-20' },
    { id: 'C1', kind: 'custom', depth: 1, label: 'Sub 1', startIso: '2026-11-28', endIso: '2026-12-03' },
    {
      id: 'P2', kind: 'custom', depth: 1, label: 'Nested main', startIso: '2026-12-05', endIso: '2026-12-06'
    },
    { id: 'C2', kind: 'custom', depth: 2, label: 'Nested sub', startIso: '2026-12-04', endIso: '2026-12-10' },
    { id: 'M', kind: 'milestone', depth: 1, label: 'Late milestone', milestoneIso: '2026-12-18' },
    { id: 'N', kind: 'custom', depth: 0, label: 'No children', startIso: '2026-12-01', endIso: '2026-12-02' }
  ];
  const out = api.rollUpMainTaskDates(rows);
  assert.equal(out[0].startIso, '2026-11-28', 'main starts at the earliest subtask');
  assert.equal(out[0].endIso, '2026-12-18', 'main ends at the latest subtask');
  assert.equal(out[2].startIso, '2026-12-04', 'nested main follows its own subtask');
  assert.equal(out[2].endIso, '2026-12-10');
  assert.equal(out[5].startIso, '2026-12-01', 'row without subtasks keeps its dates');
  assert.equal(out[5].endIso, '2026-12-02');
  assert.equal(rows[0].startIso, '2026-12-01', 'input rows are not changed');
});

check('hidden subtasks do not stretch the main task', () => {
  const rows = [
    { id: 'P', kind: 'custom', depth: 0, label: 'Main', startIso: '2026-12-01', endIso: '2026-12-05' },
    { id: 'C', kind: 'custom', depth: 1, label: 'Sub', startIso: '2026-12-10', endIso: '2026-12-20' }
  ];
  const out = api.rollUpMainTaskDates(
    api.applyGanttTaskOverrides(rows, { 'P1::C': { hidden: true } }, 'P1')
  );
  assert.equal(out[0].startIso, '2026-12-01');
  assert.equal(out[0].endIso, '2026-12-05');
});

check('Ctrl+drag copy shifts selected tasks and keeps their hierarchy', () => {
  const rows = [
    { id: 'P', kind: 'custom', depth: 0, label: 'Main', startIso: '2026-12-01', endIso: '2026-12-05' },
    { id: 'C', kind: 'custom', depth: 1, label: 'Sub', startIso: '2026-12-02', endIso: '2026-12-04', parentId: 'P' },
    { id: 'X', kind: 'custom', depth: 0, label: 'Unselected', startIso: '2026-12-06', endIso: '2026-12-07' },
    { id: 'M', kind: 'milestone', depth: 0, label: 'Gate', milestoneIso: '2026-12-10' }
  ];
  const copies = api.buildCopiedTaskPlan(rows, ['P', 'C', 'M'], 'P', 3, 'PRJ', (i) => `c${i}`);
  assert.equal(copies.length, 3, 'only selected copyable rows should be copied');
  assert.deepEqual(copies.map((c) => c.title), ['Main', 'Sub', 'Gate']);
  assert.equal(copies[0].startIso, '2026-12-04');
  assert.equal(copies[0].endIso, '2026-12-08');
  assert.equal(copies[0].afterId, 'M', 'copy block lands after the last selected row subtree');
  assert.equal(copies[1].parentId, 'PRJ-custom-c0', 'copied child points at copied parent');
  assert.equal(copies[1].startIso, '2026-12-05');
  assert.equal(copies[2].kind, 'milestone', 'milestone stays a milestone');
  assert.equal(copies[2].startIso, '2026-12-13');
  assert.equal(copies[2].endIso, '2026-12-13');
  const singleParent = api.buildCopiedTaskPlan(rows, ['P'], 'P', 2, 'PRJ', (i) => `d${i}`);
  assert.equal(singleParent[0].afterId, 'C', 'copy lands after the selected parent subtree');
  const childOnly = api.buildCopiedTaskPlan(rows, ['C'], 'C', 1, 'PRJ', (i) => `e${i}`);
  assert.equal(childOnly[0].parentId, undefined, 'an unselected parent does not carry over to the copy');
  assert.equal(api.buildCopiedTaskPlan(rows, [], 'X', 0, 'PRJ', () => 'z').length, 0, 'zero-day drag copies nothing');
  assert.equal(api.ganttTaskRowCopyable(rows[3]), true, 'milestone row is copyable');
  assert.equal(api.ganttTaskRowCopyable({ kind: 'phase', startIso: '2026-12-01', endIso: '2026-12-02' }), false);
});

check('copy handler appends copied rows and Undo removes them', () => {
  const start = appSrc.indexOf('const handleCopyTasks');
  const end = appSrc.indexOf('const handleReorderParallelTask', start);
  assert.ok(start !== -1 && end !== -1, 'handleCopyTasks block not found');
  const lists = {};
  let toast = null;
  const copy = new Function(
    'parallelTasks',
    'setParallelTasks',
    'showToast',
    't',
    `${appSrc.slice(start, end)}; return handleCopyTasks;`
  )(
    lists,
    (updater) => {
      const next = updater(lists);
      Object.keys(lists).forEach((key) => delete lists[key]);
      Object.assign(lists, next);
    },
    (message, tone, options) => { toast = { message, tone, options }; },
    (key, params) => `${key}:${params ? params.count : ''}`
  );
  copy('P1', [
    { id: 'copy-1', title: 'Main', startIso: '2026-12-04', endIso: '2026-12-08', afterId: 'R1' }
  ]);
  assert.equal(lists.P1.length, 1, 'copied row was not appended');
  assert.equal(lists.P1[0].title, 'Main');
  assert.ok(toast && toast.options && toast.options.action, 'copy toast has no Undo action');
  assert.equal(toast.message, 'timeline.tasks.copied:1');
  toast.options.action.onClick();
  assert.equal(lists.P1.length, 0, 'Undo did not remove the copied row');
});

check('timeline rows have move and resize controls; delete lives in the task modal', () => {
  const viewStart = viewsSrc.indexOf('function BuildTimelineGanttView(');
  const view = viewsSrc.slice(viewStart);
  assert.match(view, /applyGanttTaskOverrides\(/, 'view must apply per-row overrides');
  assert.match(
    view,
    /rollUpMainTaskDates\(\s*applyGanttTaskOverrides\(/,
    'view must roll up main-task dates from subtasks after overrides'
  );
  assert.match(view, /row\.kind === 'task' \|\|/, 'task rows must be draggable');
  assert.match(view, /row\.kind === 'shipment' \|\|/, 'shipment rows must be draggable');
  assert.match(view, /data-resize-handle="start"/, 'bars need a start resize handle');
  assert.match(view, /data-resize-handle="end"/, 'bars need an end resize handle');
  assert.ok(view.includes("handleBarPointerDown(taskRow, 'start')"), 'start resize must share the pointer-down handler');
  assert.ok(view.includes("handleBarPointerDown(taskRow, 'end')"), 'end resize must share the pointer-down handler');
  assert.ok(view.includes('finishBarGesture(taskRow)'), 'resize and drag must share the finish handler');
  assert.ok(!view.includes('handleResizePointer'), 'separate resize move/cancel handlers survived');
  assert.ok(!view.includes('barResize'), 'separate resize state survived');
  assert.match(view, /onUpdateTaskMeta\(/, 'resize and move must save row dates');
  assert.ok(!view.includes('data-task-delete'), 'row delete button must be in the task modal only');
  assert.ok(!view.includes('onRemoveParallelTask'), 'timeline still has a separate custom delete path');
  const matrixStart = viewsSrc.indexOf('function ProjectsMatrixView(');
  const matrix = viewsSrc.slice(matrixStart, viewStart);
  assert.ok(!viewsSrc.includes('onDeleteTask'), 'unused timeline delete prop survived');
  assert.ok(matrix.includes('onUpdateTaskMeta={onUpdateTaskMeta}'), 'matrix view must forward onUpdateTaskMeta');
});

check('the task modal offers Undo for task details and manual progress clear', () => {
  const start = appSrc.indexOf('const handleSaveTask =');
  const end = appSrc.indexOf('// Task modal opener', start);
  const win = appSrc.slice(start, end === -1 ? start + 9000 : end);
  assert.ok(win.includes("t('ganttTask.detailsSaved'"), 'details save toast missing');
  assert.ok(win.includes("label: t('ui.undo')"), 'details save Undo label missing');
  assert.ok(win.includes('undoMetaPatch.status'), 'status restore patch missing');
  assert.ok(win.includes('undoMetaPatch.predecessorKeys'), 'dependency restore patch missing');
  assert.ok(win.includes('undoMetaPatch.title'), 'title restore patch missing');
  assert.ok(win.includes('undoMetaPatch.progressPct'), 'manual progress restore patch missing');
  assert.ok(win.includes('handleSaveTaskMeta(projectId, target.rowId, undoMetaPatch)'), 'Undo does not restore task meta');
});

check('the app saves row deletes and date changes with Undo', () => {
  assert.match(appSrc, /const handleDeleteGanttTask = \(projectId, task\) =>/, 'delete handler missing');
  assert.match(appSrc, /const handleUpdateTaskDates = \(projectId, rowId, startIso, endIso, options = \{\}\) =>/, 'date handler missing');
  assert.match(appSrc, /onDeleteTask=\{\(projectId, rowId\) => \{/, 'delete handler not wired to task modal');
  assert.match(appSrc, /onUpdateTaskMeta=\{handleUpdateTaskDates\}/, 'date handler not wired to timeline');
  const delStart = appSrc.indexOf('const handleDeleteGanttTask');
  const delWin = appSrc.slice(delStart, delStart + 4000);
  assert.ok(delWin.includes('hidden: true'), 'built-in delete must hide the row');
  assert.ok(delWin.includes("label: t('ui.undo')"), 'delete must offer Undo');
  const dateWin = appSrc.slice(appSrc.indexOf('const handleUpdateTaskDates'), appSrc.indexOf('const handleUpdateTaskDates') + 1600);
  assert.ok(dateWin.includes('startIso, endIso'), 'date handler must save both dates');
  assert.ok(dateWin.includes("label: t('ui.undo')"), 'date change must offer Undo');
});

check('the task modal renames and deletes built-in rows', () => {
  const modalStart = modalSrc.indexOf('function EditScheduleModal(');
  const modal = modalSrc.slice(modalStart, modalSrc.indexOf('function ApproverSignOffModal(', modalStart));
  assert.match(modal, /const \[taskTitle, setTaskTitle\] = useState\(/, 'modal needs a title field for built-in rows');
  assert.match(modal, /title: target\.kind === 'custom' \? null : taskTitle\.trim\(\) \|\| null/, 'save must send the new title');
  assert.match(modal, /onDeleteTask\(target\.project\.id, target\.rowId\)/, 'all rows need one delete action in the modal');
  assert.ok(!modal.includes('onRemoveTask'), 'custom rows must use the same delete action');
  assert.ok(appSrc.includes('customId: editingScheduleTarget?.customId'), 'modal delete must pass the custom row id');
});

check('saving the modal updates or clears adjusted bar dates', () => {
  const viewStart = viewsSrc.indexOf('function BuildTimelineGanttView(');
  const view = viewsSrc.slice(viewStart);
  assert.ok(view.includes('taskRow.dateOverridden'), 'modal opener must detect an adjusted bar');
  assert.ok(view.includes('ganttScheduleWithDateOverride('), 'modal opener must apply the override dates');
  assert.ok(dataSrc.includes('mboStart: startIso'), 'modal must show the override start date');
  assert.ok(dataSrc.includes('oqcEnd: endIso'), 'modal must show the override finish date');
  assert.ok(dataSrc.includes('[field.key]: startIso'), 'milestone modal must show the override date');
  assert.ok(view.includes('startIso: depRowStartOf(taskRow)'), 'modal target must carry the shown start date');
  assert.ok(view.includes('dateOverridden: Boolean(taskRow.dateOverridden)'), 'modal target must carry the override flag');
  const saveStart = appSrc.indexOf('const handleSaveTask = (target, scheduleForm, metaPatch, options = {}) =>');
  const saveEnd = appSrc.indexOf('// Task modal opener', saveStart);
  const saveWin = appSrc.slice(saveStart, saveEnd === -1 ? saveStart + 9000 : saveEnd);
  assert.ok(saveWin.includes('nextMetaPatch.startIso = startIso;'), 'task rows must update their saved dates');
  assert.ok(saveWin.includes('nextMetaPatch.startIso = null;'), 'schedule saves must clear stale start override');
  assert.ok(saveWin.includes('nextMetaPatch.endIso = null;'), 'schedule saves must clear stale end override');
  const modalStart = modalSrc.indexOf('function EditScheduleModal(');
  const modal = modalSrc.slice(modalStart, modalSrc.indexOf('function ApproverSignOffModal(', modalStart));
  assert.ok(modal.includes("value={form.startIso || ''}"), 'task modal needs Start date input');
  assert.ok(modal.includes("value={form.endIso || ''}"), 'task modal needs Finish date input');
});

check('deleted built-in rows leave the day popup and pickers, and Undo restores links', () => {
  const viewStart = viewsSrc.indexOf('function BuildTimelineGanttView(');
  const view = viewsSrc.slice(viewStart);
  assert.match(view, /const appliedTaskPlanByProject = useMemo\(\(\) => \{/, 'shared applied plan missing');
  assert.ok(
    /appliedTaskPlanByProject = useMemo[\s\S]*?applyGanttTaskOverrides\([\s\S]*?ganttTaskMeta/.test(view),
    'applied plan must apply ganttTaskMeta overrides'
  );
  assert.ok(
    view.includes('(appliedTaskPlanByProject[project.id] || []).forEach((row) => {'),
    'day popup must read the applied plan'
  );
  const dayFnStart = view.indexOf('const tasksOnIso = (iso) => {');
  const dayFnEnd = view.indexOf('const allBuildRows = useMemo', dayFnStart);
  const dayFn = view.slice(dayFnStart, dayFnEnd);
  assert.ok(dayFn.includes('appliedTaskPlanByProject[project.id]'), 'day modal list must read the applied plan');
  assert.ok(!dayFn.includes('taskPlanByProject[project.id]'), 'day modal list must not read the raw plan');
  assert.ok(
    view.includes('const projRows = appliedTaskPlanByProject[project.id] || [];'),
    'outline must read the same applied plan'
  );
  const delStart = appSrc.indexOf('const handleDeleteGanttTask');
  const delWin = appSrc.slice(delStart, appSrc.indexOf('const handleUpdateTaskDates', delStart));
  assert.ok(delWin.includes('priorLinkedKeys.push(metaKey)'), 'delete must snapshot linked rows for Undo');
  assert.ok(delWin.includes('delete own.predecessorKey;'), 'deleted row must drop its own link');
  assert.ok(delWin.includes('ganttWithPredecessorKeys('), 'successor rows must update links via ganttWithPredecessorKeys');
  assert.ok(delWin.includes('priorOwn'), 'Undo must restore the prior row entry');
  assert.ok(delWin.includes('[...ganttTaskPredecessorKeys(current), key]'), 'Undo must restore the saved links without dropping others');
});

check('built-in delete clears predecessor and successor links, and Undo restores them', () => {
  const delStart = appSrc.indexOf('const handleDeleteGanttTask');
  const delEnd = appSrc.indexOf('const handleUpdateTaskDates', delStart);
  const meta = {
    'P1::A': { assignee: 'Ann', predecessorKey: 'P1::B' },
    'P1::B': { status: 'Done' },
    'P1::C': { title: 'Successor', predecessorKey: 'P1::A' },
    'P1::D': { predecessorKey: 'P1::B' }
  };
  let toast = null;
  const handler = new Function(
    'ganttTaskMetaKey',
    'normalizeGanttTaskMeta',
    'ganttTaskPredecessorKeys',
    'ganttWithPredecessorKeys',
    'ganttTaskMeta',
    'setGanttTaskMeta',
    'showToast',
    't',
    'handleRemoveParallelTask',
    `${appSrc.slice(delStart, delEnd)}; return handleDeleteGanttTask;`
  )(
    (projectId, rowId) => (projectId && rowId ? `${projectId}::${rowId}` : ''),
    api.normalizeGanttTaskMeta,
    api.ganttTaskPredecessorKeys,
    api.ganttWithPredecessorKeys,
    meta,
    (updater) => {
      const next = { ...updater(meta) };
      Object.keys(meta).forEach((key) => delete meta[key]);
      Object.assign(meta, next);
    },
    (message, tone, options) => { toast = { message, tone, options }; },
    (key) => key,
    () => { throw new Error('built-in delete must not call custom delete'); }
  );
  handler('P1', { rowId: 'A', kind: 'task', label: 'Task A' });
  assert.equal(meta['P1::A'].hidden, true, 'delete must hide the built-in row');
  assert.equal(meta['P1::A'].predecessorKey, undefined, 'delete must drop the row predecessor link');
  assert.equal(meta['P1::C'].predecessorKey, undefined, 'delete must drop the successor link');
  assert.equal(meta['P1::C'].title, 'Successor', 'delete must keep other successor meta');
  assert.equal(meta['P1::D'].predecessorKey, 'P1::B', 'delete must keep unrelated links');
  assert.ok(toast && toast.options && toast.options.action && toast.options.action.label === 'ui.undo', 'delete needs Undo');
  meta['P1::C'].predecessorKey = 'P1::B';
  toast.options.action.onClick();
  assert.equal(meta['P1::A'].hidden, undefined, 'Undo must unhide the row');
  assert.equal(meta['P1::A'].assignee, 'Ann', 'Undo must restore the row meta');
  assert.equal(meta['P1::A'].predecessorKey, 'P1::B', 'Undo must restore the row predecessor link');
  assert.deepEqual(
    api.ganttTaskPredecessorKeys(meta['P1::C']),
    ['P1::B', 'P1::A'],
    'Undo must restore the deleted successor link while keeping newer links'
  );
  assert.equal(meta['P1::C'].title, 'Successor', 'Undo must keep the successor meta');
});

check('task delete and adjusted date messages are translated', () => {
  for (const key of ['ganttTask.deleted', 'ganttTask.datesAdjusted', 'ui.undo']) {
    const count = dataSrc.split(`'${key}'`).length - 1;
    assert.equal(count, 3, `${key} must exist in English, Thai and Japanese`);
  }
  const delStart = appSrc.indexOf('const handleDeleteGanttTask');
  const delWin = appSrc.slice(delStart, delStart + 4000);
  assert.ok(delWin.includes("t('ganttTask.deleted', { label })"), 'delete toast must use the translated message');
  assert.ok(delWin.includes("label: t('ui.undo')"), 'delete Undo must use the translated label');
  const dateStart = appSrc.indexOf('const handleUpdateTaskDates');
  const dateWin = appSrc.slice(dateStart, dateStart + 1800);
  assert.ok(dateWin.includes("t('ganttTask.datesAdjusted', { label: options.label || rowId })"), 'adjusted toast must use the translated message');
  assert.ok(dateWin.includes("label: t('ui.undo')"), 'adjusted Undo must use the translated label');
});

check('modal shows adjusted dates for line, summary and milestone rows', () => {
  const schedule = {
    mboStart: '2026-12-01', mboEnd: '2026-12-03',
    mainStart: '2026-12-04', mainEnd: '2026-12-10',
    oqcStart: '2026-12-11', oqcEnd: '2026-12-12',
    etd: '2026-12-15', mih: '2026-12-20'
  };
  const lineRow = { kind: 'line', dateOverridden: true };
  const lineOut = api.ganttScheduleWithDateOverride(lineRow, schedule, '2026-11-30', '2026-12-14');
  assert.equal(lineOut.mboStart, '2026-11-30');
  assert.equal(lineOut.oqcEnd, '2026-12-14');
  assert.ok(lineOut.mboEnd >= lineOut.mboStart && lineOut.mboEnd <= lineOut.oqcEnd);
  assert.ok(lineOut.mainStart >= lineOut.mboStart && lineOut.mainEnd <= lineOut.oqcEnd);
  assert.equal(schedule.mboStart, '2026-12-01', 'the source schedule is not changed');
  const msOut = api.ganttScheduleWithDateOverride(
    { kind: 'milestone', milestoneKind: 'BBR', dateOverridden: true },
    { bbr: '2026-12-01', brrEnd: '2026-12-10' },
    '2026-12-04',
    '2026-12-04'
  );
  assert.equal(msOut.bbr, '2026-12-04');
  assert.equal(msOut.brrEnd, '2026-12-10');
  assert.equal(api.ganttScheduleWithDateOverride({ kind: 'line' }, schedule, '2026-11-30', '2026-12-14'), schedule);
});

check('the Gantt review keeps one modal date block and shared route helpers', () => {
  const modalStart = modalSrc.indexOf('function EditScheduleModal(');
  const modal = modalSrc.slice(modalStart, modalSrc.indexOf('function ApproverSignOffModal(', modalStart));
  assert.equal((modal.match(/id="gantt-task-title"/g) || []).length, 1, 'title input is rendered once');
  assert.equal((modal.match(/id="gantt-task-start"/g) || []).length, 1, 'start date input is rendered once');
  assert.equal((modal.match(/id="gantt-task-finish"/g) || []).length, 1, 'finish date input is rendered once');
  assert.equal((modal.match(/timeline\.tasks\.remove/g) || []).length, 1, 'delete footer is rendered once');
  const viewStart = viewsSrc.indexOf('function BuildTimelineGanttView(');
  const view = viewsSrc.slice(viewStart);
  assert.ok(view.includes('const taskRowRowKeys = (r) =>'), 'shared rowKeys helper missing');
  assert.ok(view.includes('const saveBarDates = (row, startIso, endIso) =>'), 'shared bar date saver missing');
  assert.ok(view.includes('ganttCycleSafePredecessorOptions('), 'dependency draw must use the shared cycle-safe picker');
  assert.ok(view.includes('Object.values(appliedTaskPlanByProject).forEach'), 'timeline bounds must use the applied plan');
  assert.ok(view.includes('data-task-select='), 'task rows need a copy-selection checkbox');
  assert.ok(view.includes('data-copy-selected='), 'copy selection needs a copy control');
  assert.ok(view.includes('data-cancel-copy-select='), 'copy selection needs a cancel control');
  assert.ok(view.includes('copyScopeKeyRef'), 'copy selection must clear when the scope or filters change');
  assert.ok(view.includes('e.ctrlKey || e.metaKey'), 'Ctrl+drag copy modifier is missing');
  assert.ok(view.includes('gesture.copy'), 'copy gesture handler is missing');
  assert.ok(view.includes('onCopyTasks(project.id, copies)'), 'copy handler is not wired');
  assert.ok(!view.includes('ganttPredecessorOptions(descriptors'), 'draw duplicates the predecessor picker');
  assert.ok(appSrc.includes('handleSaveTaskMeta(projectId, rowId, { startIso, endIso })'), 'date changes must use one meta writer');
});

check('individual task modals show only their own dates', () => {
  const modalStart = modalSrc.indexOf('function EditScheduleModal(');
  const modal = modalSrc.slice(modalStart, modalSrc.indexOf('function ApproverSignOffModal(', modalStart));
  assert.ok(modal.includes('const individualMilestoneField ='), 'individual milestone field map missing');
  assert.ok(modal.includes('ganttMilestoneDateField(target.milestoneKind)'), 'milestone field helper not used');
  assert.ok(modal.includes('id="gantt-task-milestone-date"'), 'individual milestone date input missing');
  assert.ok(modal.includes('id="gantt-task-etd"'), 'shipment ETD input missing');
  assert.ok(modal.includes('id="gantt-task-mih"'), 'shipment MIH input missing');
  const viewStart = viewsSrc.indexOf('function BuildTimelineGanttView(');
  const view = viewsSrc.slice(viewStart);
  assert.ok(view.includes("taskRow.kind === 'milestone' || taskRow.kind === 'shipment'"), 'shipment rows must open with a schedule');
});

check('copy task labels exist in English, Thai and Japanese', () => {
  [
    'timeline.tasks.select',
    'timeline.tasks.copyHint',
    'timeline.tasks.selectedCount',
    'timeline.tasks.cancelSelect',
    'timeline.tasks.copySelected',
    'timeline.tasks.copied'
  ].forEach((key) => {
    const count = dataSrc.split(`'${key}':`).length - 1;
    assert.ok(count >= 3, `${key} missing from a language dictionary`);
  });
});

console.log(`\nGantt task CRUD: ${passed} checks passed.`);
