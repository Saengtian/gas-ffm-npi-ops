import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataSrc = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');
const part2Src = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');
const part3Src = readFileSync(ROOT + '/Part3_ViewsA.html', 'utf8').replace(/\r\n/g, '\n');
const part4Src = readFileSync(ROOT + '/Part4_ViewsB.html', 'utf8').replace(/\r\n/g, '\n');
const codeSrc = readFileSync(ROOT + '/Code.js', 'utf8').replace(/\r\n/g, '\n');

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

function extractConst(src, startMarker, endMarker) {
  const start = src.indexOf(startMarker);
  assert.ok(start !== -1, `${startMarker} not found in source`);
  const end = src.indexOf(endMarker, start);
  assert.ok(end !== -1, `${startMarker} block end not found`);
  return src.slice(start, end + endMarker.length);
}

const api = new Function(
  [
    extractConst(dataSrc, 'const TASK_STATUS_OPTIONS', ';'),
    extractConst(dataSrc, 'const PRODUCT_FAMILY_OWNERS', '};'),
    extractFunction(dataSrc, 'normalizePersonName'),
    extractFunction(dataSrc, 'teamMemberForOwner'),
    extractFunction(dataSrc, 'parseIsoDate'),
    extractFunction(dataSrc, 'isoDateParts'),
    extractFunction(dataSrc, 'firstIsoDateIn'),
    extractFunction(dataSrc, 'addDaysIso'),
    extractOptional(dataSrc, 'ganttTaskMetaKey'),
    extractOptional(dataSrc, 'normalizeGanttTaskMeta'),
    extractOptional(dataSrc, 'ganttTaskMetaFor'),
    extractOptional(dataSrc, 'defaultGanttAssignee'),
    extractOptional(dataSrc, 'ganttLinkViolation'),
    extractOptional(dataSrc, 'ganttCriticalPathInfo'),
    extractOptional(dataSrc, 'ganttWouldCreateDependencyCycle'),
    extractOptional(dataSrc, 'ganttTaskPredecessorKeys'),
    extractOptional(dataSrc, 'ganttWithPredecessorKeys'),
    extractOptional(dataSrc, 'ganttMetaFromDescriptorRows'),
    extractOptional(dataSrc, 'ganttCycleSafePredecessorOptions'),
    extractOptional(dataSrc, 'ganttSummaryWarnBounds'),
    extractOptional(dataSrc, 'ganttMilestoneWarnIso'),
    extractOptional(dataSrc, 'ganttKnownDepth'),
    extractOptional(dataSrc, 'pruneProjectFromWorkspace'),
    extractOptional(dataSrc, 'ganttPredecessorOptions'),
    extractOptional(dataSrc, 'projectDeletionImpact'),
    'return { ganttTaskMetaKey, normalizeGanttTaskMeta, ganttTaskMetaFor, defaultGanttAssignee, ganttLinkViolation, ganttCriticalPathInfo, ganttWouldCreateDependencyCycle, ganttTaskPredecessorKeys, ganttWithPredecessorKeys, ganttMetaFromDescriptorRows, ganttCycleSafePredecessorOptions, ganttSummaryWarnBounds, ganttMilestoneWarnIso, ganttKnownDepth, pruneProjectFromWorkspace, ganttPredecessorOptions, projectDeletionImpact };'
  ].join('\n')
)();

const {
  ganttTaskMetaKey, normalizeGanttTaskMeta, ganttTaskMetaFor,
  defaultGanttAssignee, ganttLinkViolation, ganttCriticalPathInfo, ganttWouldCreateDependencyCycle, ganttTaskPredecessorKeys, ganttWithPredecessorKeys, ganttMetaFromDescriptorRows, ganttCycleSafePredecessorOptions, ganttSummaryWarnBounds, ganttMilestoneWarnIso, ganttKnownDepth, pruneProjectFromWorkspace,
  ganttPredecessorOptions, projectDeletionImpact
} = api;

let checks = 0;
function check(name, fn) {
  fn();
  checks += 1;
  console.log(`ok - ${name}`);
}

check('ganttTaskMetaKey joins project and row ids', () => {
  assert.equal(ganttTaskMetaKey('P1', 'R2'), 'P1::R2');
  assert.equal(ganttTaskMetaKey('P1', ''), '');
  assert.equal(ganttTaskMetaKey('', 'R2'), '');
});

check('normalizeGanttTaskMeta rejects non-object input', () => {
  assert.deepEqual(normalizeGanttTaskMeta(null), {});
  assert.deepEqual(normalizeGanttTaskMeta(undefined), {});
  assert.deepEqual(normalizeGanttTaskMeta([]), {});
  assert.deepEqual(normalizeGanttTaskMeta('nope'), {});
});

check('normalizeGanttTaskMeta keeps only known statuses', () => {
  const out = normalizeGanttTaskMeta({
    'P1::R1': { status: 'Blocked' },
    'P1::R2': { status: 'Banana', assignee: 'Ann' },
    'P1::R3': { status: 'Open' }
  });
  assert.equal(out['P1::R1'].status, 'Blocked');
  assert.equal(out['P1::R2'].status, undefined);
  assert.equal(out['P1::R2'].assignee, 'Ann');
  assert.equal(out['P1::R3'], undefined, 'entry with only a bad status is dropped');
});

check('normalizeGanttTaskMeta clamps and rounds progressPct, keeps a stored 0', () => {
  const out = normalizeGanttTaskMeta({
    'P1::R1': { progressPct: 150 },
    'P1::R2': { progressPct: -5 },
    'P1::R3': { progressPct: 42.6 },
    'P1::R4': { progressPct: 0 },
    'P1::R5': { progressPct: 'not a number', status: 'To Do' }
  });
  assert.equal(out['P1::R1'].progressPct, 100);
  assert.equal(out['P1::R2'].progressPct, 0);
  assert.equal(out['P1::R3'].progressPct, 43);
  assert.equal(out['P1::R4'].progressPct, 0, 'a stored 0% is a real override');
  assert.equal(out['P1::R5'].progressPct, undefined);
  assert.equal(out['P1::R5'].status, 'To Do');
});

check('normalizeGanttTaskMeta drops self-referencing predecessors only', () => {
  const out = normalizeGanttTaskMeta({
    'P1::R1': { status: 'To Do', predecessorKey: 'P1::R1' },
    'P1::R2': { predecessorKey: 'P1::R1' },
    'P1::R3': { predecessorKey: 'P2::R1' }
  });
  assert.equal(out['P1::R1'].predecessorKey, undefined);
  assert.equal(out['P1::R1'].status, 'To Do', 'rest of the entry survives');
  assert.equal(out['P1::R2'].predecessorKey, 'P1::R1');
  assert.equal(out['P1::R3'], undefined, 'cross-project predecessor is dropped');
  const multi = normalizeGanttTaskMeta({
    'P1::R4': { predecessorKeys: ['P1::R1', 'P1::R1', 'P1::R4', 'P2::R1', 'P1::R2'] }
  });
  assert.deepEqual(multi['P1::R4'], { predecessorKeys: ['P1::R1', 'P1::R2'] });
});

check('normalizeGanttTaskMeta trims text and drops empty entries', () => {
  const out = normalizeGanttTaskMeta({
    'P1::R1': { assignee: '  Ann A  ', assigneeId: ' TM-09 ' },
    'P1::R2': {},
    'P1::R3': { assignee: '   ' },
    'P1::R4': null
  });
  assert.deepEqual(out['P1::R1'], { assigneeId: 'TM-09', assignee: 'Ann A' });
  assert.equal(out['P1::R2'], undefined);
  assert.equal(out['P1::R3'], undefined);
  assert.equal(out['P1::R4'], undefined);
});

check('ganttTaskMetaFor returns the entry or an empty object', () => {
  const map = { 'P1::R1': { status: 'Done' } };
  assert.deepEqual(ganttTaskMetaFor(map, 'P1', 'R1'), { status: 'Done' });
  assert.deepEqual(ganttTaskMetaFor(map, 'P1', 'R9'), {});
  assert.deepEqual(ganttTaskMetaFor(null, 'P1', 'R1'), {});
});

check('ganttLinkViolation is strict and null-safe', () => {
  assert.equal(ganttLinkViolation('2026-01-05', '2026-01-05'), false);
  assert.equal(ganttLinkViolation('2026-01-04', '2026-01-05'), true);
  assert.equal(ganttLinkViolation('2026-01-06', '2026-01-05'), false);
  assert.equal(ganttLinkViolation('', '2026-01-05'), false);
  assert.equal(ganttLinkViolation('2026-01-05', ''), false);
  assert.equal(ganttLinkViolation(null, null), false);
});

const roster = [
  { id: 'TM-04', name: 'Patcharapong J.' },
  { id: 'TM-09', name: 'Ann A' },
  { id: 'TM-10', name: 'Bob B' }
];

check('defaultGanttAssignee follows owner -> leader -> pm -> family PL', () => {
  assert.deepEqual(
    defaultGanttAssignee({ owner: 'Ann A', leader: 'Bob B', pm: 'X Y' }, roster),
    { assigneeId: 'TM-09', assignee: 'Ann A' }
  );
  assert.deepEqual(
    defaultGanttAssignee({ leader: 'Bob B', pm: 'X Y' }, roster),
    { assigneeId: 'TM-10', assignee: 'Bob B' }
  );
  assert.deepEqual(
    defaultGanttAssignee({ pm: 'Off Roster Person' }, roster),
    { assigneeId: '', assignee: 'Off Roster Person' },
    'off-roster raw text is kept, id empty'
  );
  assert.deepEqual(
    defaultGanttAssignee({ family: 'MB14"' }, roster),
    { assigneeId: 'TM-04', assignee: 'Patcharapong J.' }
  );
  assert.deepEqual(defaultGanttAssignee({}, roster), { assigneeId: '', assignee: '' });
  assert.deepEqual(defaultGanttAssignee(null, roster), { assigneeId: '', assignee: '' });
});

check('pruneProjectFromWorkspace also prunes ganttTaskMeta by project prefix', () => {
  const out = pruneProjectFromWorkspace(
    'P1',
    [{ projectId: 'P1' }, { projectId: 'P2' }],
    { P1: {}, P2: {} },
    { 'P1::R1': {}, 'P2::R1': {} },
    { 'P1::R1': { status: 'Done' }, 'P2::R1': { status: 'Done' }, 'P1X::R1': { status: 'Done' } }
  );
  assert.deepEqual(Object.keys(out.ganttTaskMeta).sort(), ['P1X::R1', 'P2::R1']);
  assert.deepEqual(out.tasks, [{ projectId: 'P2' }]);
  assert.deepEqual(Object.keys(out.scheduleOverrides), ['P2::R1']);
});

check('pruneProjectFromWorkspace still works without a meta map', () => {
  const out = pruneProjectFromWorkspace('P1', [], {}, { 'P1::R1': {} });
  assert.deepEqual(out.ganttTaskMeta, {});
});

// --- Task 3: persistence wiring (Part2 state/save + Code.js slice mirror) ---
// Code.js has NO per-slice normalization: scheduleOverrides is a pure
// pass-through via the PERSISTED_SLICES allowlist (no server normalize exists
// to mirror). The server mirror for ganttTaskMeta is membership in that list;
// the client normalizes on load with normalizeGanttTaskMeta.

check('Code.js persists the ganttTaskMeta slice like scheduleOverrides', () => {
  assert.ok(codeSrc.includes("'ganttTaskMeta',"), 'ganttTaskMeta missing from PERSISTED_SLICES');
});

check('Part2 declares ganttTaskMeta state and loads it normalized from the payload', () => {
  assert.ok(part2Src.includes('const [ganttTaskMeta, setGanttTaskMeta] = useState({});'), 'state declaration missing');
  assert.ok(part2Src.includes('normalizeGanttTaskMeta(data.ganttTaskMeta)'), 'normalized load missing');
});

check('Part2 save payload carries ganttTaskMeta and autosaves on its change', () => {
  assert.ok(part2Src.includes('ganttTaskMeta,'), 'payload field missing');
  assert.ok(part2Src.includes('ganttTaskMeta]'), 'autosave dependency missing');
});

check('Part2 handleSaveTaskMeta merges through ganttTaskMetaKey', () => {
  const start = part2Src.indexOf('const handleSaveTaskMeta');
  assert.ok(start !== -1, 'handleSaveTaskMeta not found');
  const win = part2Src.slice(start, start + 3200);
  assert.ok(win.includes('ganttTaskMetaKey('), 'handler does not key via ganttTaskMetaKey');
  assert.ok(win.includes('setGanttTaskMeta'), 'handler does not write state');
});

check('Part2 project delete prunes ganttTaskMeta', () => {
  assert.ok(
    part2Src.includes('pruneProjectFromWorkspace(project.id, tasks, gateRecords, scheduleOverrides, ganttTaskMeta)'),
    'delete path does not pass the meta map to the prune helper'
  );
  const start = part2Src.indexOf('pruneProjectFromWorkspace(project.id, tasks, gateRecords, scheduleOverrides, ganttTaskMeta)');
  const win = part2Src.slice(start, start + 800);
  assert.ok(win.includes('setGanttTaskMeta(pruned.ganttTaskMeta)'), 'delete path does not store pruned meta');
});

check('Part2 custom-row remove also clears meta and successor predecessor links', () => {
  const start = part2Src.indexOf('const handleRemoveParallelTask');
  assert.ok(start !== -1, 'handleRemoveParallelTask not found');
  const win = part2Src.slice(start, start + 6000);
  assert.ok(win.includes('setGanttTaskMeta'), 'remove handler does not touch meta state');
  assert.ok(win.includes('ganttWithPredecessorKeys('), 'remove handler does not update successor predecessors');
});

// --- Task 4: task modal (Part4) + i18n + Part2 handleSaveTask wiring ---
// Ruling: the modal submits once as onSubmit(schedule, metaPatch) instead of a
// separate onSaveMeta prop — Part2's handleSaveTask must see both halves to run
// the warn-only dependency check. Footer strings reuse the existing
// 'timeline.tasks.remove' key instead of a new duplicate.

const modalSlice = () => {
  const start = part4Src.indexOf('function EditScheduleModal');
  assert.ok(start !== -1, 'EditScheduleModal not found');
  const end = part4Src.indexOf('function ApproverSignOffModal', start);
  return part4Src.slice(start, end === -1 ? start + 24000 : end);
};

check('ganttTask i18n keys exist in all three dictionaries', () => {
  const keys = [
    'ganttTask.title',
    'ganttTask.assignee',
    'ganttTask.status',
    'ganttTask.predecessor',
    'ganttTask.noPredecessor',
    'ganttTask.depWarn',
    'ganttTask.missingPredecessor',
    'ganttTask.milestoneNote',
    'ganttTask.assigneeName',
    'ganttTask.detailsSaved',
    'ganttTask.manualProgress',
    'ganttTask.clearManualProgress',
    'ganttTask.manualProgressPending',
    'ganttTask.excludedPredecessor'
  ];
  for (const k of keys) {
    const count = dataSrc.split(`'${k}':`).length - 1;
    assert.equal(count, 3, `${k} should exist in en/th/ja (found ${count})`);
  }
  assert.equal(dataSrc.split(`'timeline.subtasks':`).length - 1, 0, 'stage subtask strings removed');
  assert.equal(dataSrc.split(`'timeline.tasks.remove':`).length - 1, 3, 'timeline.tasks.remove reused ×3');
});

check('task modal renders assignee/status/predecessor sections and no progress field', () => {
  const modal = modalSlice();
  assert.ok(modal.includes('defaultGanttAssignee('), 'assignee does not default via defaultGanttAssignee');
  assert.ok(modal.includes('TASK_STATUS_OPTIONS'), 'status select does not use TASK_STATUS_OPTIONS');
  assert.ok(!modal.includes('ganttTask.progress'), 'progress field must be removed from the modal');
  assert.ok(!modal.includes('type="number"'), 'progress numeric input must stay removed');
  assert.ok(modal.includes("tr('ganttTask.clearManualProgress')"), 'manual progress clear control missing');
  assert.ok(modal.includes('metaPatch.progressPct = null'), 'clear control must patch progressPct null');
  assert.ok(modal.includes('predecessorKeys: predecessorKeys.length ? predecessorKeys : null'), 'empty dependency list does not patch predecessorKeys: null');
  assert.ok(modal.includes('ganttCycleSafePredecessorOptions('), 'predecessor options do not come from the cycle-safe predecessor filter');
  for (const key of ['ganttTask.title', 'ganttTask.assignee', 'ganttTask.status', 'ganttTask.predecessor', 'ganttTask.noPredecessor']) {
    assert.ok(modal.includes(`tr('${key}')`), `modal does not render ${key}`);
  }
});

check('task modal has one delete footer and no subtasks button', () => {
  const modal = modalSlice();
  assert.ok(modal.includes("tr('timeline.tasks.remove')"), 'remove button missing');
  assert.ok(modal.includes('onDeleteTask(target.project.id, target.rowId)'), 'delete handler not wired');
  assert.ok(!modal.includes('onRemoveTask'), 'separate custom remove handler survived');
  assert.ok(!modal.includes('onOpenSubtasks'), 'subtasks button must not be in the task modal');
});

check('Part2 handleSaveTask saves meta and warns on dependency violations', () => {
  const start = part2Src.indexOf('const handleSaveTask =');
  assert.ok(start !== -1, 'handleSaveTask not found');
  const saveEnd = part2Src.indexOf('// Task modal opener', start);
  const win = part2Src.slice(start, saveEnd === -1 ? start + 9000 : saveEnd);
  assert.ok(win.includes('handleSaveTaskMeta('), 'does not save meta');
  assert.ok(win.includes('ganttLinkViolation('), 'does not check violations');
  assert.ok(win.includes("toastText('ganttTask.depWarn')"), 'no localized depWarn toast');
  assert.ok(win.includes("'warning'"), 'toast is not warning tone');
});

check('ganttKnownDepth preserves finite depth and keeps unknown depth undefined', () => {
  assert.equal(ganttKnownDepth(0), 0, 'depth 0 is a real depth and must survive');
  assert.equal(ganttKnownDepth(2), 2, 'finite depth must survive unchanged');
  assert.equal(ganttKnownDepth(undefined), undefined, 'missing depth must stay unknown');
  assert.equal(ganttKnownDepth(null), undefined, 'null depth must stay unknown');
  assert.equal(ganttKnownDepth('1'), undefined, 'string depth must stay unknown');
  assert.equal(ganttKnownDepth(NaN), undefined, 'NaN depth must stay unknown');
});

check('Part2 milestone warn uses the driving milestone date (behavioural)', () => {
  const start = part2Src.indexOf('const handleSaveTask =');
  assert.ok(start !== -1, 'handleSaveTask not found');
  const saveEnd = part2Src.indexOf('// Task modal opener', start);
  const win = part2Src.slice(start, saveEnd === -1 ? start + 9000 : saveEnd);
  assert.ok(win.includes('ganttMilestoneWarnIso('), 'milestone warn helper not used');
  assert.equal(
    ganttMilestoneWarnIso('PBR', { pbr: '2026-02-10' }, '2026-02-01'),
    '2026-02-10',
    'PBR must warn on scheduleForm.pbr'
  );
  assert.equal(
    ganttMilestoneWarnIso('PBR', {}, '2026-02-01'),
    '2026-02-01',
    'PBR must fall back to milestoneIso when form.pbr is empty'
  );
  assert.equal(
    ganttMilestoneWarnIso('BBR', { bbr: '2026-03-01', brrEnd: '2026-04-01' }, null),
    '2026-03-01',
    'BBR must warn on bbr (not brrEnd)'
  );
  assert.equal(
    ganttMilestoneWarnIso('BRR', { brrEnd: '2026-04-01' }, null),
    '2026-04-01',
    'BRR must warn on brrEnd'
  );
  assert.equal(
    ganttMilestoneWarnIso('OK2S', { ok2sEnd: '2026-05-01', oqcEnd: '2026-04-30' }, null),
    '2026-05-01',
    'OK2S must prefer ok2sEnd'
  );
  assert.equal(
    ganttMilestoneWarnIso('OK2S', { ok2sEnd: '', oqcEnd: '2026-04-30' }, null),
    '2026-05-01',
    'OK2S must fall back to oqcEnd+1 when ok2sEnd is empty'
  );
  assert.equal(
    ganttMilestoneWarnIso('OTHER', { brrEnd: '2026-06-01' }, null),
    '2026-06-01',
    'unknown kinds must fall through to brrEnd (prior inline default)'
  );
  assert.equal(
    ganttMilestoneWarnIso('OTHER', {}, null),
    null,
    'unknown kinds without brrEnd must warn on no date'
  );
});

check('Part2 summary save warn unions form dates with the rendered aggregate', () => {
  const start = part2Src.indexOf('const handleSaveTask =');
  assert.ok(start !== -1, 'handleSaveTask not found');
  const saveEnd = part2Src.indexOf('// Task modal opener', start);
  const win = part2Src.slice(start, saveEnd === -1 ? start + 9000 : saveEnd);
  assert.ok(win.includes("target.kind === 'summary'"), 'summary union gate missing');
  assert.ok(win.includes('d.rowId === target.rowId'), 'own-descriptor lookup missing');
  assert.ok(win.includes('ganttSummaryWarnBounds('), 'summary union helper not used');
  assert.ok(
    win.includes('ganttSummaryWarnBounds(newStart, newFinish, selfDesc.startIso || null, selfDesc.endIso || null)'),
    'summary union must pass form bounds first, then rendered start/end in that order'
  );
  const union = ganttSummaryWarnBounds('2026-01-10', '2026-01-15', '2026-01-05', '2026-01-20');
  assert.deepEqual(union, { start: '2026-01-05', end: '2026-01-20' }, 'summary bounds must widen to min start / max end');
  const partial = ganttSummaryWarnBounds('2026-01-10', '2026-01-15', '2026-01-12', null);
  assert.deepEqual(partial, { start: '2026-01-10', end: '2026-01-15' }, 'missing rendered bounds must not narrow form bounds');
});

check('Part2 modal render wires handleSaveTask; task opener enriches meta', () => {
  assert.ok(part2Src.includes('handleSaveTask(editingScheduleTarget'), 'modal submit does not route through handleSaveTask');
  const start = part2Src.indexOf('const handleOpenTask');
  assert.ok(start !== -1, 'handleOpenTask not found');
  const win = part2Src.slice(start, start + 600);
  assert.ok(win.includes('ganttTaskMetaFor('), 'task opener does not enrich meta');
});

check('Part3 task opener carries rowId and kind', () => {
  const start = part3Src.indexOf('const openTaskModal');
  assert.ok(start !== -1, 'openTaskModal not found');
  const win = part3Src.slice(start, start + 3200);
  assert.ok(win.includes('rowId: taskRow.id'), 'task target missing rowId');
  assert.ok(win.includes('kind: taskRow.kind'), 'task target missing kind');
  assert.ok(win.includes('onOpenTask({'), 'task opener does not call onOpenTask');
});

// --- Task 6: meta rendering + connectors ---

check('manual progressPct overrides derived progress', () => {
  const start = part3Src.indexOf('if (rowMeta.progressPct != null)');
  assert.ok(start !== -1, 'progress derivation not found');
  const win = part3Src.slice(Math.max(0, start - 600), start + 600);
  assert.ok(win.includes('progressPct != null'), 'no null-coalescing override in derivation');
  assert.ok(win.includes('rowMeta.progressPct'), 'override does not read stored progressPct');
});

check('assignee label and status render from row meta', () => {
  assert.ok(part3Src.includes('rowMeta.assignee'), 'assignee label not rendered');
  assert.ok(part3Src.includes('rowMeta.status'), 'status text not rendered');
});

check('violation badge shows rose AlertTriangle with depWarn title', () => {
  const start = part3Src.indexOf('rowMeta.status && (');
  assert.ok(start !== -1, 'status render not found');
  const win = part3Src.slice(start, start + 1200);
  assert.ok(win.includes('incomingViolated'), 'badge not gated on incoming violation');
  assert.ok(win.includes('AlertTriangle'), 'badge icon missing');
  assert.ok(win.includes("tr('ganttTask.depWarn')"), 'badge title missing depWarn text');
});

check('stored predecessor connectors build with orphan skip', () => {
  const start = part3Src.indexOf('const metaLinks');
  assert.ok(start !== -1, 'metaLinks build not found');
  const win = part3Src.slice(start, start + 2000);
  assert.ok(win.includes('ganttTaskMetaFor('), 'connectors do not read stored meta');
  assert.ok(win.includes('ganttTaskPredecessorKeys('), 'connectors do not use predecessor keys');
  assert.ok(win.includes('if (!pred) return;'), 'unresolved predecessor does not skip drawing');
  assert.ok(win.includes('ganttLinkViolation('), 'connector violation not evaluated');
});

check('connectors render in the dep overlay, rose when violated', () => {
  assert.ok(part3Src.includes('metaLinks.map('), 'connectors not rendered in overlay');
  assert.ok(part3Src.includes('strokeDasharray'), 'normal connectors not distinguished (dash) from stage arrows');
  assert.ok(part3Src.includes("l.violated ? '#f43f5e'"), 'violating connector not rose');
});

// --- Final review fix pass ---

check('F1: task opener gives custom rows real dates and customId', () => {
  const start = part3Src.indexOf('const openTaskModal');
  assert.ok(start !== -1, 'openTaskModal not found');
  const win = part3Src.slice(start, start + 3200);
  assert.ok(win.includes('customId: taskRow.customId'), 'custom target missing customId');
  assert.ok(win.includes('startIso: taskRow.startIso'), 'custom schedule does not carry real startIso');
  assert.ok(!win.includes('prepStart: startIso'), 'synthetic smeared schedule still present');
});

check('F1: task opener gives milestones their milestoneKind', () => {
  const start = part3Src.indexOf('const openTaskModal');
  const win = part3Src.slice(start, start + 3500);
  assert.ok(win.includes('milestoneKind: taskRow.milestoneKind'), 'milestone target missing milestoneKind');
});

check('F1: modal renders real Start/Finish date inputs for custom rows', () => {
  const modal = modalSlice();
  assert.ok(modal.includes('form.startIso'), 'custom start input missing');
  assert.ok(modal.includes('form.endIso'), 'custom finish input missing');
});

check('F1: remove handler derives customId and meta key from either id form', () => {
  const start = part2Src.indexOf('const handleRemoveParallelTask');
  assert.ok(start !== -1, 'handleRemoveParallelTask not found');
  const win = part2Src.slice(start, start + 1500);
  assert.ok(win.includes("'-custom-'"), 'handler does not recognize custom rowId form');
  assert.ok(win.includes('customId'), 'handler does not derive customId');
  assert.ok(win.includes('ganttTaskMetaKey('), 'handler does not clean meta');
});

check('F1/F2: save routes custom rows to the parallel-task move with real dates', () => {
  const start = part2Src.indexOf('const handleSaveTask =');
  assert.ok(start !== -1, 'handleSaveTask not found');
  const saveEnd = part2Src.indexOf('// Task modal opener', start);
  const win = part2Src.slice(start, saveEnd === -1 ? start + 9000 : saveEnd);
  assert.ok(win.includes('handleMoveParallelTask('), 'custom save does not move parallel task');
  assert.ok(win.includes('target.customId'), 'custom save does not use customId');
  assert.ok(!win.includes('Object.values(scheduleForm)'), 'warn dates still derived from all form fields');
  const customStart = win.indexOf("if (target.kind === 'custom')");
  const customBranch = win.slice(customStart, win.indexOf('} else if (target.rowKeys', customStart));
  assert.ok(customBranch.includes('setEditingScheduleTarget(null)'), 'custom save does not close the task dialog');
});

check('F2: warn dates derived per kind (milestone driving field, line span)', () => {
  const start = part2Src.indexOf('const handleSaveTask =');
  const win = part2Src.slice(start, start + 6000);
  assert.ok(win.includes("target.kind === 'milestone'"), 'no milestone warn branch');
  assert.ok(win.includes('target.milestoneKind'), 'milestone warn does not use milestoneKind');
  assert.ok(win.includes('mboStart'), 'line warn does not use rendered mboStart');
  assert.ok(win.includes('ok2sEnd'), 'line warn does not use rendered ok2sEnd');
});

check('F3: connectors route around valid task bars and reach the successor', () => {
  assert.ok(part3Src.includes('const depArrowPath = ('), 'arrow router missing');
  assert.ok(part3Src.includes('rowBarBoxes'), 'arrow router has no bar obstacle list');
  assert.ok(part3Src.includes('const depExitPad = (row) => (depRowIsMilestone(row) ? 12 : 44)'), 'router does not clear the finish-date label');
  const helper = part3Src.slice(part3Src.indexOf('const depArrowPath = ('), part3Src.indexOf('const depPaths ='));
  assert.ok(helper.includes('depExitPad('), 'router does not use the finish-date label clearance');
  assert.ok(helper.includes('H ${xOut} V ${corridorY} H ${laneX} V ${y2} H ${x2}'), 'router path shape changed');
  assert.ok(helper.includes('merged'), 'router does not skip intermediate bar spans');
  assert.ok(part3Src.includes('group flex h-[37px] border-b'), 'row height must match the 37px arrow layout');
  const build = part3Src.indexOf('const metaLinks');
  assert.ok(build !== -1, 'metaLinks build not found');
  const bwin = part3Src.slice(build, build + 2200);
  assert.ok(bwin.includes('depArrowPath('), 'connectors do not use the arrow router');
  const render = part3Src.indexOf('metaLinks.map(');
  const rwin = part3Src.slice(render, render + 800);
  assert.ok(rwin.includes('d={l.d}'), 'connector path does not use the routed path');
  assert.ok(!rwin.includes('l.x2 - 2'), 'connector still stops short of the successor');
  assert.ok(part3Src.includes('depMarkerId}-rose'), 'no rose marker for violated connectors');
  assert.ok(part3Src.includes('strokeDasharray="4 3"'), 'dependency lines are not small dashed lines');
  const depBuild = part3Src.indexOf('const depPaths =');
  const dwin = part3Src.slice(depBuild, depBuild + 1600);
  assert.ok(dwin.includes('depArrowPath('), 'stage arrow does not use the arrow router');
  assert.ok(dwin.includes('d: depArrowPath('), 'stage arrow does not store the routed path');
});

check('F4: clearing the assignee select clears the stored name too', () => {
  const modal = modalSlice();
  const start = modal.indexOf('setAssigneeId(e.target.value)');
  assert.ok(start !== -1, 'assignee select handler not found');
  const win = modal.slice(start, start + 300);
  assert.ok(win.includes("setAssigneeName('')"), 'clearing select leaves stale assignee name');
});

check('F5: milestone drop validates the shifted field against its neighbours', () => {
  const start = part3Src.indexOf('const finishBarGesture');
  assert.ok(start !== -1, 'finishBarGesture not found');
  const win = part3Src.slice(start, start + 8000);
  assert.ok(win.includes('FIELD_ORDER'), 'no canonical field order for neighbour checks');
  assert.ok(win.includes('orderBad'), 'milestone drop does not evaluate neighbour order');
});

check('F6: section snapshot expands bounded scroll panes in the clone', () => {
  const start = part2Src.indexOf('async function serializeSectionToPng');
  assert.ok(start !== -1, 'serializeSectionToPng not found');
  const win = part2Src.slice(start, start + 3200);
  assert.ok(win.includes('max-h-[70vh]'), 'snapshot clone does not expand the Gantt pane');
  assert.ok(win.includes('maxHeight'), 'snapshot clone does not clear pane maxHeight');
});

// --- Deferred minors (final-review backlog) ---

check('M1: predecessor options exclude self, ancestors and descendants', () => {
  const rows = [
    { rowId: 'self-line', label: 'LINE A', startIso: '2026-01-01', rowKeys: ['a'] },
    { rowId: 'summary', label: 'SUM', startIso: '2026-01-01', rowKeys: ['a', 'b'] },
    { rowId: 'other-line', label: 'LINE B', startIso: '2026-02-01', rowKeys: ['b'] },
    { rowId: 'custom-1', label: 'LINE B', startIso: '2026-03-01', rowKeys: [] },
    { rowId: 'equal', label: 'MILESTONE X', startIso: '2026-01-15', rowKeys: ['a'] }
  ];
  const out = ganttPredecessorOptions(rows, 'self-line', ['a']);
  assert.deepEqual(out.map((o) => o.rowId), ['other-line', 'custom-1', 'equal'],
    'self and proper-superset summary excluded; unrelated, empty-key custom and equal-scope rows kept');
  const out2 = ganttPredecessorOptions(
    [
      { rowId: 'line', label: 'L', startIso: '2026-01-01', rowKeys: ['a'] },
      { rowId: 'peer', label: 'P', startIso: '2026-01-01', rowKeys: ['c'] },
      { rowId: 'anc', label: 'A', startIso: '2026-01-01', rowKeys: ['a', 'b', 'c'] }
    ],
    'sum',
    ['a', 'b']
  );
  assert.deepEqual(out2.map((o) => o.rowId), ['peer'],
    'proper-subset descendant and proper-superset ancestor excluded for a summary target');
});

check('M1+: milestone candidates and milestone targets are always eligible', () => {
  const rows = [
    { rowId: 'line', label: 'L', startIso: '2026-01-01', rowKeys: ['a'] },
    { rowId: 'ms', label: 'BBR', startIso: '2026-01-02', rowKeys: ['a'], kind: 'milestone', depth: 0 },
    { rowId: 'anc', label: 'SUM', startIso: '2026-01-01', rowKeys: ['a', 'b'], kind: 'summary', depth: 0 }
  ];
  const out = ganttPredecessorOptions(rows, 'line', ['a'], { kind: 'line', depth: 1 });
  assert.deepEqual(out.map((o) => o.rowId), ['ms'],
    'milestone kept despite subset/equal scope; summary ancestor still excluded');
  const out2 = ganttPredecessorOptions(
    [
      { rowId: 'ms', label: 'PBR', startIso: '2026-02-01', rowKeys: ['a', 'b'], kind: 'milestone', depth: 0 },
      { rowId: 'child', label: 'L', startIso: '2026-01-01', rowKeys: ['a'], kind: 'line', depth: 1 }
    ],
    'ms', ['a', 'b'], { kind: 'milestone', depth: 0 }
  );
  assert.deepEqual(out2.map((o) => o.rowId), ['child'],
    'subset child stays eligible for a milestone target');
});

check('M1+: equal scope with differing depth excluded, missing depth keeps legacy behaviour', () => {
  const rows = [
    { rowId: 'anc', label: 'A', startIso: '2026-01-01', rowKeys: ['a'], kind: 'summary', depth: 0 },
    { rowId: 'peer', label: 'P', startIso: '2026-01-01', rowKeys: ['a'], kind: 'summary', depth: 1 },
    { rowId: 'plain', label: 'X', startIso: '2026-01-01', rowKeys: ['a'] }
  ];
  const out = ganttPredecessorOptions(rows, 't', ['a'], { kind: 'line', depth: 1 });
  assert.deepEqual(out.map((o) => o.rowId), ['peer', 'plain'],
    'depth mismatch on equal scope excluded; row without depth stays eligible as today');
  const legacy = ganttPredecessorOptions(
    [
      { rowId: 'anc', label: 'A', startIso: '2026-01-01', rowKeys: ['a'], kind: 'summary', depth: 0 },
      { rowId: 'plain', label: 'X', startIso: '2026-01-01', rowKeys: ['a'] }
    ],
    't',
    ['a'],
    { kind: 'line' }
  );
  assert.deepEqual(legacy.map((o) => o.rowId), ['anc', 'plain'],
    'missing target depth falls back to legacy subset-only behaviour');
});

check('M1+: UI passes undefined (not 0) when depth is unknown, so legacy path is reachable', () => {
  const start = part3Src.indexOf('const buildTaskDescriptors');
  const win = part3Src.slice(start, start + 900);
  assert.ok(win.includes('depth: ganttKnownDepth(r.depth)'), 'descriptor coerces missing depth to 0');
  const modal = modalSlice();
  assert.ok(modal.includes('ganttKnownDepth(targetDescriptor.depth)'), 'modal does not resolve depth via ganttKnownDepth');
  assert.ok(!modal.includes('target.depth ?? 0'), 'modal still defaults unknown depth to 0');
});

check('M1+: descriptors carry kind/depth; modal passes targetInfo and splits excluded vs missing', () => {
  const start = part3Src.indexOf('const buildTaskDescriptors');
  const win = part3Src.slice(start, start + 900);
  assert.ok(win.includes('kind: r.kind'), 'descriptor kind missing');
  assert.ok(win.includes('depth: ganttKnownDepth(r.depth)'), 'descriptor coerces missing depth to 0');
  const modal = modalSlice();
  assert.ok(modal.includes('targetInfo'), 'modal does not pass targetInfo to ganttPredecessorOptions');
  assert.ok(modal.includes("tr('ganttTask.excludedPredecessor')"), 'excluded-predecessor placeholder missing');
});

check('M1: duplicate predecessor labels are disambiguated with start date', () => {
  const out = ganttPredecessorOptions(
    [
      { rowId: 'r1', label: 'LINE B', startIso: '2026-02-01', rowKeys: ['b'] },
      { rowId: 'r2', label: 'LINE B', startIso: '2026-03-01', rowKeys: [] },
      { rowId: 'r3', label: 'UNIQUE', startIso: '2026-04-01', rowKeys: ['d'] }
    ],
    'self-line',
    ['a']
  );
  const byId = Object.fromEntries(out.map((o) => [o.rowId, o.displayLabel]));
  assert.equal(byId.r1, 'LINE B · 2026-02-01');
  assert.equal(byId.r2, 'LINE B · 2026-03-01');
  assert.equal(byId.r3, 'UNIQUE', 'un-duplicated labels stay plain');
});

check('M1: Part3 descriptors carry rowKeys for kinship filtering', () => {
  const start = part3Src.indexOf('const buildTaskDescriptors');
  assert.ok(start !== -1, 'buildTaskDescriptors not found');
  const win = part3Src.slice(start, start + 900);
  assert.ok(win.includes('rowKeys:'), 'descriptor does not carry rowKeys');
});

check('M1: modal shows a placeholder option for a stored-but-unavailable predecessor', () => {
  const modal = modalSlice();
  assert.ok(modal.includes("tr('ganttTask.missingPredecessor')"), 'missing-predecessor placeholder missing');
  assert.ok(modal.includes('storedPredecessorKeys'), 'modal does not detect an unavailable stored predecessor');
});

check('M2: milestone modal notes that edits apply to the first line only', () => {
  const modal = modalSlice();
  assert.ok(modal.includes("target.kind === 'milestone'"), 'milestone note not gated on milestone kind');
  assert.ok(modal.includes("tr('ganttTask.milestoneNote')"), 'milestone note text missing');
});

check('M3: projectDeletionImpact counts ganttTaskMeta entries per project', () => {
  assert.deepEqual(
    projectDeletionImpact('P1', [], {}, {}, { 'P1::R1': {}, 'P1::R2': {}, 'P2::R1': {} }),
    { tasks: 0, lines: 0, dossiers: 0, scheduleOverrides: 0, ganttTaskMeta: 2 }
  );
  assert.equal(projectDeletionImpact('', [], {}, {}, { 'P1::R1': {} }).ganttTaskMeta, 0, 'empty project id counts nothing');
  assert.equal(projectDeletionImpact('P1', [], {}, {}).ganttTaskMeta, 0, 'callers without a meta map still work');
});

check('M3: both Part2 delete call sites pass the meta map; modal + toast surface the count', () => {
  assert.ok(
    part2Src.includes('projectDeletionImpact(project.id, tasks, gateRecords, scheduleOverrides, ganttTaskMeta)'),
    'delete flow does not pass ganttTaskMeta to projectDeletionImpact'
  );
  const start = part2Src.indexOf('impact={projectDeletionImpact(');
  assert.ok(start !== -1, 'DeleteProjectModal impact prop not found');
  const win = part2Src.slice(start, start + 300);
  assert.ok(win.includes('ganttTaskMeta'), 'modal impact does not pass ganttTaskMeta');
  const dstart = part4Src.indexOf('function DeleteProjectModal');
  assert.ok(dstart !== -1, 'DeleteProjectModal not found');
  const dwin = part4Src.slice(dstart, dstart + 4200);
  assert.ok(dwin.includes('counts.ganttTaskMeta'), 'delete modal does not list the meta count');
  assert.ok(dwin.includes('ganttTaskMeta: 0'), 'delete modal default counts lack ganttTaskMeta');
});

check('M4: handleSaveTaskMeta routes the merged entry through normalizeGanttTaskMeta', () => {
  const start = part2Src.indexOf('const handleSaveTaskMeta');
  assert.ok(start !== -1, 'handleSaveTaskMeta not found');
  const win = part2Src.slice(start, start + 3200);
  assert.ok(win.includes('normalizeGanttTaskMeta('), 'write-time validation missing');
});

check('M5: assignee select and name input have distinct, associated labels', () => {
  const modal = modalSlice();
  assert.ok(modal.includes('htmlFor="gantt-task-assignee"'), 'visible assignee label is not associated with the select');
  assert.ok(modal.includes('id="gantt-task-assignee"'), 'assignee select has no id for the label');
  assert.ok(modal.includes("tr('ganttTask.assigneeName')"), 'name input does not use its own aria-label key');
  assert.ok(!modal.includes("aria-label={tr('ganttTask.assignee')}"), 'duplicate assignee aria-labels remain');
});

check('successor tasks picker is removed', () => {
  for (const key of ['ganttTask.successor', 'ganttTask.noSuccessorOptions']) {
    const count = dataSrc.split(`'${key}':`).length - 1;
    assert.equal(count, 0, `${key} should be removed from all dictionaries`);
  }
  const modal = modalSlice();
  assert.ok(!modal.includes("ganttTask.successor"), 'modal still renders the successor label');
  assert.ok(!modal.includes('successorOptions'), 'modal still derives successor candidates');
  assert.ok(!modal.includes('successorKeys'), 'modal still keeps selected successors');
  assert.ok(!part2Src.includes('handleSetTaskSuccessors'), 'successor save handler survived');
  assert.ok(!modal.includes('successorSetup'), 'modal still passes the successor setup');
});

const makeDependencyAdder = (getStored, setStored, toasts) => {
  const start = part2Src.indexOf('const handleAddDependency');
  const end = part2Src.indexOf('// Task modal save', start);
  assert.ok(start !== -1 && end > start, 'handleAddDependency not found');
  return new Function(
    'ganttTaskMetaKey',
    'normalizeGanttTaskMeta',
    'ganttWouldCreateDependencyCycle',
    'ganttTaskPredecessorKeys',
    'ganttWithPredecessorKeys',
    'ganttLinkViolation',
    't',
    'showToast',
    'toastText',
    'ganttTaskMeta',
    'setGanttTaskMeta',
    `${part2Src.slice(start, end)}; return handleAddDependency;`
  )(
    ganttTaskMetaKey,
    normalizeGanttTaskMeta,
    ganttWouldCreateDependencyCycle,
    ganttTaskPredecessorKeys,
    ganttWithPredecessorKeys,
    ganttLinkViolation,
    (key) => key,
    (message, tone, options) => toasts.push({ message, tone, options }),
    (key) => key,
    getStored(),
    (updater) => setStored(updater(getStored()))
  );
};

check('dependency lines can be drawn by dragging a bar handle and snap to target rows', () => {
  assert.ok(part2Src.includes('handleAddDependency'), 'Part2 has no dependency handler');
  assert.ok(part2Src.includes('onAddDependency={handleAddDependency}'), 'dependency handler not passed to views');
  for (const key of ['timeline.tasks.dragDependency']) {
    const count = dataSrc.split(`'${key}':`).length - 1;
    assert.equal(count, 3, `${key} should exist in en/th/ja (found ${count})`);
  }
  assert.ok(part3Src.includes('onAddDependency,'), 'Gantt props miss onAddDependency');
  const handleStart = part3Src.indexOf('const renderDepHandle');
  assert.ok(handleStart !== -1, 'shared dependency handle helper missing');
  const handleSrc = part3Src.slice(handleStart, part3Src.indexOf('const activeDepDraw', handleStart));
  assert.ok(handleSrc.includes('data-dep-handle={taskRow.id}'), 'shared handle has no drag marker');
  assert.equal(part3Src.split('data-dep-handle={taskRow.id}').length - 1, 1, 'dependency handle markup is duplicated');
  assert.ok(handleSrc.includes('startDepDraw(e, taskRow, taskIdx, leftPx, widthPx)'), 'shared handle does not start dependency draw');
  assert.ok(handleSrc.includes('moveDepDraw') && handleSrc.includes('finishDepDraw(taskRow)') && handleSrc.includes('cancelDepDraw'), 'shared handle misses pointer handlers');
  assert.ok(handleSrc.includes("tr('timeline.tasks.dragDependency')"), 'shared handle lacks label');
  assert.ok(handleSrc.includes('left: `${leftPx + widthPx - 5}px`'), 'shared handle is not anchored at the bar end');
  assert.ok(part3Src.includes('renderDepHandle(taskRow, taskIdx, leftPx, widthPx)'), 'bar does not use the shared handle');
  assert.ok(part3Src.includes('data-dep-canvas={project.id}'), 'row canvas has no drag coordinate anchor');
  assert.ok(part3Src.includes('data-gantt-chart={project.id}'), 'row chart pane has no coordinate marker');
  assert.ok(part3Src.includes('const GANTT_CHART_LEFT_PX = 520;'), 'shared chart offset constant missing');
  assert.ok(!part3Src.includes('clientX - rect.left - 488'), 'dependency draw still uses the hardcoded 488 offset');
  const depPointStart = part3Src.indexOf('const depEventPoint');
  const depPointEnd = part3Src.indexOf('const findDepSnap', depPointStart);
  assert.ok(depPointStart !== -1 && depPointEnd !== -1, 'depEventPoint block missing');
  const depPointSrc = part3Src.slice(depPointStart, depPointEnd);
  assert.ok(depPointSrc.includes('getBoundingClientRect().left'), 'dependency draw does not measure the chart start');
  assert.ok(depPointSrc.includes("closest('[data-gantt-chart]')"), 'dependency draw does not find the chart pane');
  assert.ok(part3Src.includes('startDepDraw('), 'dependency drag does not start');
  assert.ok(part3Src.includes('findDepSnap('), 'dependency drag has no snap search');
  assert.ok(part3Src.includes('onAddDependency(project.id, sourceRow.id, active.targetId'), 'drop does not save the dependency');
  assert.ok(part3Src.includes('activeDepDraw && depDrawPath'), 'no preview path while drawing');
  assert.ok(part3Src.includes('ganttCycleSafePredecessorOptions'), 'snap does not exclude circular targets');
  const candStart = part3Src.indexOf('const depCandidateIds');
  const candEnd = part3Src.indexOf('const findDepSnap', candStart);
  assert.ok(candStart !== -1 && candEnd !== -1, 'depCandidateIds block missing');
  const candSrc = part3Src.slice(candStart, candEnd);
  assert.ok(
    candSrc.includes('ganttCycleSafePredecessorOptions(') && candSrc.includes('.map((o) => o.rowId)'),
    'depCandidateIds must use the shared cycle-safe predecessor picker'
  );
  assert.ok(part3Src.includes('active.pointerId === e.pointerId'), 'dependency draw does not track the pointer');
  assert.ok(part3Src.includes('findDepSnap(point.x, point.y, active.candidateIds)'), 'snap does not use precomputed candidates');
  const finishStart = part3Src.indexOf('const finishDepDraw');
  const finishEnd = part3Src.indexOf('const cancelDepDraw', finishStart);
  const finishSrc = part3Src.slice(finishStart, finishEnd);
  assert.ok(finishSrc.includes('predEndIso: depRowEndOf(sourceRow)'), 'drop does not pass predecessor finish');
  assert.ok(finishSrc.includes('succStartIso:'), 'drop does not pass successor start');
  let stored = { 'P1::B': { status: 'To Do' } };
  let toasts = [];
  const makeHandler = () => makeDependencyAdder(() => stored, (next) => { stored = next; }, toasts);
  makeHandler()('P1', 'A', 'B');
  assert.equal(stored['P1::B'].predecessorKey, 'P1::A', 'drawn link does not set predecessor');
  assert.equal(stored['P1::B'].status, 'To Do', 'drawn link loses other task fields');
  assert.equal(toasts.length, 1, 'valid drawn link must show one saved toast');
  assert.equal(toasts[0].tone, 'success', 'saved link toast must use success tone');
  assert.equal(toasts[0].options.action.label, 'Undo', 'saved link toast must offer Undo');
  makeHandler()('P1', 'B', 'A');
  assert.equal(stored['P1::A'], undefined, 'reverse drawn link must be rejected as a cycle');
  assert.equal(stored['P1::B'].predecessorKey, 'P1::A', 'rejected cycle must not change scaffold');
  makeHandler()('P1', 'B', 'C');
  assert.equal(stored['P1::C'].predecessorKey, 'P1::B', 'chained drawn link must save');
  makeHandler()('P1', 'C', 'A');
  assert.equal(stored['P1::A'], undefined, 'indirect cycle must be rejected');
  makeHandler()('P1', 'A', 'A');
  assert.equal(stored['P1::A'], undefined, 'self dependency must be ignored');
  toasts = [];
  makeHandler()('P1', 'A', 'D', { predEndIso: '2026-12-20', succStartIso: '2026-12-18' });
  assert.equal(stored['P1::D'].predecessorKey, 'P1::A', 'violating drawn link must still save');
  assert.equal(toasts.length, 1, 'violating drawn link must show one warning toast');
  assert.equal(toasts[0].message, 'ganttTask.depWarn', 'warning toast must use the dependency warning text');
  assert.equal(toasts[0].tone, 'warning', 'drawn dependency warning must use warning tone');
  toasts = [];
  makeHandler()('P1', 'A', 'E', { predEndIso: '2026-12-18', succStartIso: '2026-12-18' });
  assert.equal(toasts.length, 1, 'link starting when predecessor finishes must not warn');
  assert.equal(toasts[0].tone, 'success', 'non-violating link toast must use success tone');
});

check('Undo removes a drawn dependency link and keeps older links', () => {
  let stored = { 'P1::B': { status: 'To Do', predecessorKey: 'P1::X' } };
  const toasts = [];
  const add = makeDependencyAdder(() => stored, (next) => { stored = next; }, toasts);
  add('P1', 'A', 'B');
  assert.deepEqual(ganttTaskPredecessorKeys(stored['P1::B'], 'P1').sort(), ['P1::A', 'P1::X'], 'new link was not added beside the old link');
  assert.equal(toasts.length, 1, 'adding a link must show one toast');
  toasts[0].options.action.onClick();
  assert.deepEqual(ganttTaskPredecessorKeys(stored['P1::B'], 'P1'), ['P1::X'], 'Undo did not remove only the new link');
  assert.equal(stored['P1::B'].status, 'To Do', 'Undo lost other task fields');
});


check('custom milestones support create, update and delete', () => {
  const addStart = part2Src.indexOf('const handleAddParallelTask');
  const addWin = part2Src.slice(addStart, addStart + 1200);
  assert.ok(addWin.includes("task?.kind === 'milestone'"), 'add handler does not accept milestone kind');
  assert.ok(addWin.includes("item.kind = 'milestone'"), 'new milestone does not store its kind');
  assert.ok(!part2Src.includes('handleRenameParallelTask'), 'separate rename handler should be removed');
  const saveStart = part2Src.indexOf('const handleSaveTask =');
  const saveEnd = part2Src.indexOf('// Task modal opener', saveStart);
  const saveWin = part2Src.slice(saveStart, saveEnd === -1 ? saveStart + 9000 : saveEnd);
  assert.ok(saveWin.includes('title: scheduleForm.title'), 'save does not send the new title to the move handler');
  assert.ok(part3Src.includes("tr('timeline.tasks.addMilestone')"), 'add milestone control missing');
  assert.ok(part3Src.split("tr('timeline.tasks.addMilestone')").length - 1 >= 2, 'add milestone control should exist on both add rows');
  assert.ok(part3Src.includes('customMilestone: Boolean(taskRow.customMilestone)'), 'task opener does not carry customMilestone');
  const modal = modalSlice();
  assert.ok(modal.includes("'ganttTask.milestoneDate'"), 'modal has no custom milestone date input');
  assert.ok(modal.includes('customMilestone'), 'modal does not branch on a custom milestone');
  assert.ok(modal.includes('endIso: e.target.value'), 'milestone date does not sync start and finish');
  assert.ok(modal.includes("tr('ganttTask.taskTitle')"), 'modal cannot edit custom task title');
  assert.ok(part3Src.includes('isMilestone = depRowIsMilestone(taskRow)'), 'custom milestone not rendered as diamond');
  for (const key of ['timeline.tasks.addMilestone', 'timeline.deps.remove', 'ganttTask.taskTitle', 'ganttTask.milestoneDate']) {
    const count = dataSrc.split(`'${key}':`).length - 1;
    assert.equal(count, 3, `${key} should exist in en/th/ja (found ${count})`);
  }
});

check('add and move handlers create milestones and rename through one call', () => {
  const addStart = part2Src.indexOf('const handleAddParallelTask');
  const addEnd = part2Src.indexOf('const handleReorderParallelTask', addStart);
  assert.ok(addStart !== -1 && addEnd !== -1, 'handleAddParallelTask block not found');
  let lists = {};
  const add = new Function(
    'diffDaysIso',
    'parallelTasks',
    'setParallelTasks',
    `${part2Src.slice(addStart, addEnd)}; return handleAddParallelTask;`
  )(
    (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000),
    lists,
    (updater) => {
      const next = updater(lists);
      Object.keys(lists).forEach((key) => delete lists[key]);
      Object.assign(lists, next);
    }
  );
  add('P1', { title: 'Sign-off', startIso: '2026-12-18', kind: 'milestone', parentId: 'PRJ-1-custom-parent', afterId: '' });
  assert.equal(lists.P1.length, 1, 'milestone was not added');
  const ms = lists.P1[0];
  assert.equal(ms.kind, 'milestone', 'milestone kind not stored');
  assert.equal(ms.startIso, '2026-12-18', 'milestone start not stored');
  assert.equal(ms.endIso, '2026-12-18', 'milestone finish should match its single date');
  assert.equal(ms.parentId, 'PRJ-1-custom-parent', 'parentId not kept');
  assert.equal(ms.afterId, '', 'empty afterId not kept');
  add('P1', { title: 'Build', startIso: '2026-12-20', endIso: '2026-12-22' });
  const task = lists.P1[1];
  assert.equal(task.kind, undefined, 'plain task should not store milestone kind');
  assert.equal(task.endIso, '2026-12-22', 'plain task finish not stored');
  add('P1', { title: 'Bad', startIso: '2026-12-22', endIso: '2026-12-20' });
  add('P1', { title: '', startIso: '2026-12-20', endIso: '2026-12-21' });
  assert.equal(lists.P1.length, 2, 'invalid custom rows must be ignored');

  const moveStart = part2Src.indexOf('const handleMoveParallelTask');
  const moveEnd = part2Src.indexOf('const applyScheduleMoves', moveStart);
  assert.ok(moveStart !== -1 && moveEnd !== -1, 'handleMoveParallelTask block not found');
  let rows = { P1: [{ id: 'custom-1', title: 'Old name', startIso: '2026-12-20', endIso: '2026-12-22' }] };
  let toast = null;
  const move = new Function(
    'parallelTasks',
    'setParallelTasks',
    'showToast',
    `${part2Src.slice(moveStart, moveEnd)}; return handleMoveParallelTask;`
  )(
    rows,
    (updater) => {
      const next = updater(rows);
      Object.keys(rows).forEach((key) => delete rows[key]);
      Object.assign(rows, next);
    },
    (message, tone, options) => { toast = { message, tone, options }; }
  );
  move('P1', 'custom-1', '2026-12-21', '2026-12-23', { title: 'New name' });
  assert.equal(rows.P1[0].title, 'New name', 'title not updated by the move call');
  assert.equal(rows.P1[0].startIso, '2026-12-21', 'start not updated by the move call');
  assert.equal(rows.P1[0].endIso, '2026-12-23', 'finish not updated by the move call');
  assert.ok(toast && toast.options && toast.options.action && toast.options.action.label === 'Undo', 'move toast has no Undo action');
  toast.options.action.onClick();
  assert.equal(rows.P1[0].title, 'Old name', 'Undo must restore the old title');
  assert.equal(rows.P1[0].startIso, '2026-12-20', 'Undo must restore the old start');
  assert.equal(rows.P1[0].endIso, '2026-12-22', 'Undo must restore the old finish');
  move('P1', 'custom-1', '2026-12-20', '2026-12-22', { title: 'Renamed' });
  assert.equal(rows.P1[0].title, 'Renamed', 'rename-only call must update the title');
  assert.ok(toast.message.startsWith('Renamed'), 'rename-only call should show a rename toast');
  toast.options.action.onClick();
  assert.equal(rows.P1[0].title, 'Old name', 'rename Undo must restore the old title');
  toast = null;
  move('P1', 'custom-1', '2026-12-20', '2026-12-22', { title: '  ' });
  assert.equal(rows.P1[0].title, 'Old name', 'empty title must not rename');
  assert.equal(toast, null, 'no-op move must not toast');
});

check('drawn dependency lines can be selected and deleted', () => {
  assert.ok(part3Src.includes('data-dep-delete='), 'no delete control for a selected dependency');
  assert.ok(part3Src.includes('setSelectedDepLink('), 'dependency selection state missing');
  assert.ok(part3Src.includes("e.key !== 'Delete'"), 'Delete handler missing');
  assert.ok(part3Src.includes("e.key !== 'Backspace'"), 'Backspace handler missing');
  assert.ok(part3Src.includes("style={{ pointerEvents: 'stroke', cursor: 'pointer' }}"), 'dependency hit target not clickable');
  assert.ok(part2Src.includes('onRemoveDependency={handleRemoveDependency}'), 'remove handler not passed from App');
  assert.ok(part3Src.includes('onRemoveDependency={onRemoveDependency}'), 'remove handler not passed to Gantt view');
  const start = part2Src.indexOf('const handleRemoveDependency');
  assert.ok(start !== -1, 'handleRemoveDependency not found');
  const end = part2Src.indexOf('// Task modal save', start);
  let stored = { 'P1::B': { predecessorKey: 'P1::A', status: 'To Do' } };
  let toast = null;
  const makeHandler = () =>
    new Function(
      'ganttTaskMetaKey',
      'ganttTaskMetaFor',
      'ganttTaskMeta',
      'handleSaveTaskMeta',
      'showToast',
      'setGanttTaskMeta',
      'ganttWouldCreateDependencyCycle',
      'ganttTaskPredecessorKeys',
      'ganttWithPredecessorKeys',
      'normalizeGanttTaskMeta',
      `${part2Src.slice(start, end)}; return handleRemoveDependency;`
    )(
      ganttTaskMetaKey,
      ganttTaskMetaFor,
      stored,
      (projectId, rowId, patch) => {
        const key = ganttTaskMetaKey(projectId, rowId);
        const entry = { ...(stored[key] || {}) };
        Object.entries(patch || {}).forEach(([field, value]) => {
          if (value === null || value === undefined || value === '') delete entry[field];
          else entry[field] = value;
        });
        if (patch && Object.prototype.hasOwnProperty.call(patch, 'predecessorKeys')) {
          if (!patch.predecessorKeys || (Array.isArray(patch.predecessorKeys) && patch.predecessorKeys.length === 0)) {
            delete entry.predecessorKey;
            delete entry.predecessorKeys;
          }
        }
        if (Object.keys(entry).length) stored[key] = entry;
        else delete stored[key];
      },
      (message, tone, options) => { toast = { message, tone, options }; },
      (updater) => {
        const next = { ...updater(stored) };
        Object.keys(stored).forEach((key) => delete stored[key]);
        Object.assign(stored, next);
      },
      ganttWouldCreateDependencyCycle,
      ganttTaskPredecessorKeys,
      ganttWithPredecessorKeys,
      normalizeGanttTaskMeta
    );
  makeHandler()('P1', 'C', 'B');
  assert.equal(stored['P1::B'].predecessorKey, 'P1::A', 'wrong source must not clear the link');
  makeHandler()('P1', 'A', 'B');
  assert.equal(stored['P1::B'].predecessorKey, undefined, 'matching source must clear predecessor');
  assert.equal(stored['P1::B'].status, 'To Do', 'delete must keep other task fields');
  assert.ok(toast && toast.options && toast.options.action && toast.options.action.label === 'Undo', 'delete toast has no Undo action');
  toast.options.action.onClick();
  assert.equal(stored['P1::B'].predecessorKey, 'P1::A', 'Undo must restore the deleted predecessor');
  assert.equal(stored['P1::B'].status, 'To Do', 'Undo must keep other task fields');
  // A newer predecessor picked after the delete must stay when Undo restores the old one.
  makeHandler()('P1', 'A', 'B');
  stored['P1::B'] = { predecessorKey: 'P1::C', status: 'To Do' };
  toast.options.action.onClick();
  assert.deepEqual(ganttTaskPredecessorKeys(stored['P1::B']), ['P1::C', 'P1::A'], 'Undo must keep newer predecessors and restore the deleted one');
});


check('deleting custom tasks and milestones offers Undo that restores order and links', () => {
  const start = part2Src.indexOf('const restoreParallelTask');
  const end = part2Src.indexOf('const handleMoveParallelTask', start);
  assert.ok(start !== -1 && end !== -1, 'remove/restore handlers not found');
  let lists = {
    P1: [
      { id: 'custom-a', title: 'Task A', kind: 'task' },
      { id: 'custom-m', title: 'Milestone M', kind: 'milestone' },
      { id: 'custom-b', title: 'Task B', kind: 'task' }
    ]
  };
  let meta = {
    'P1::P1-custom-custom-a': { assignee: 'Ann', predecessorKey: 'P1::P1-custom-custom-b' },
    'P1::P1-custom-custom-b': { predecessorKey: 'P1::P1-custom-custom-a' }
  };
  let toast = null;
  const handler = new Function(
    'ganttTaskMetaKey',
    'normalizeGanttTaskMeta',
    'ganttTaskPredecessorKeys',
    'ganttWithPredecessorKeys',
    'parallelTasks',
    'ganttTaskMeta',
    'setParallelTasks',
    'setGanttTaskMeta',
    'showToast',
    `${part2Src.slice(start, end)}; return handleRemoveParallelTask;`
  )(
    ganttTaskMetaKey,
    normalizeGanttTaskMeta,
    ganttTaskPredecessorKeys,
    ganttWithPredecessorKeys,
    lists,
    meta,
    (updater) => {
      const next = updater(lists);
      Object.keys(lists).forEach((key) => delete lists[key]);
      Object.assign(lists, next);
    },
    (updater) => {
      const next = { ...updater(meta) };
      Object.keys(meta).forEach((key) => delete meta[key]);
      Object.assign(meta, next);
    },
    (message, tone, options) => { toast = { message, tone, options }; }
  );
  handler('P1', 'P1-custom-custom-a');
  assert.deepEqual(lists.P1.map((item) => item.id), ['custom-m', 'custom-b'], 'delete must remove the task');
  assert.equal(meta['P1::P1-custom-custom-a'], undefined, 'delete must clear removed task meta');
  assert.equal((meta['P1::P1-custom-custom-b'] || {}).predecessorKey, undefined, 'delete must clear successor link');
  assert.ok(toast && toast.options && toast.options.action && toast.options.action.label === 'Undo', 'task delete toast has no Undo action');
  toast.options.action.onClick();
  assert.deepEqual(lists.P1.map((item) => item.id), ['custom-a', 'custom-m', 'custom-b'], 'Undo must restore the task at its original position');
  assert.equal(meta['P1::P1-custom-custom-a'].assignee, 'Ann', 'Undo must restore task meta');
  assert.equal(meta['P1::P1-custom-custom-a'].predecessorKey, 'P1::P1-custom-custom-b', 'Undo must restore the task predecessor');
  assert.equal(meta['P1::P1-custom-custom-b'].predecessorKey, 'P1::P1-custom-custom-a', 'Undo must restore the successor link');
  handler('P1', 'P1-custom-custom-m');
  assert.deepEqual(lists.P1.map((item) => item.id), ['custom-a', 'custom-b'], 'delete must remove the milestone');
  toast.options.action.onClick();
  assert.deepEqual(lists.P1.map((item) => item.id), ['custom-a', 'custom-m', 'custom-b'], 'Undo must restore the milestone');
});

check('modal picker rejects circular predecessors', () => {
  const rows = [
    { rowId: 'A', label: 'A', rowKeys: [] },
    { rowId: 'B', label: 'B', rowKeys: [], predecessorKey: 'P1::A' },
    { rowId: 'C', label: 'C', rowKeys: [], predecessorKey: 'P1::B' },
    { rowId: 'D', label: 'D', rowKeys: [] }
  ];
  const meta = ganttMetaFromDescriptorRows(rows, 'P1');
  const preds = ganttCycleSafePredecessorOptions(rows, 'A', [], { kind: 'custom' }, meta, 'P1').map((r) => r.rowId);
  assert.ok(!preds.includes('B'), 'direct cycle predecessor not rejected');
  assert.ok(!preds.includes('C'), 'indirect cycle predecessor not rejected');
  assert.ok(preds.includes('D'), 'valid predecessor removed');
  const modal = modalSlice();
  assert.ok(modal.includes('ganttCycleSafePredecessorOptions('), 'modal does not filter circular predecessors');
  assert.ok(part2Src.includes('ganttWouldCreateDependencyCycle(prev, projectId,'), 'meta save has no cycle guard');
});

check('milestone diamonds start dependency links with the same handle', () => {
  const msStart = part3Src.indexOf('{isMilestone && taskRow.milestoneIso ? (');
  const msEnd = part3Src.indexOf(") : taskRow.kind === 'phase' ? null : rowStartIso && rowEndIso ? (", msStart);
  assert.ok(msStart !== -1 && msEnd !== -1, 'milestone branch not found');
  const win = part3Src.slice(msStart, msEnd);
  assert.ok(
    win.includes('renderDepHandle(taskRow, taskIdx, getOffsetPx(taskRow.milestoneIso), dayWidthPx / 2 + 9)'),
    'milestone handle does not use the shared handle anchored beside the diamond'
  );
  assert.ok(!win.includes('data-dep-handle'), 'milestone duplicates the dependency handle markup');
});

check('Gantt highlights the critical path and shows float per row', () => {
  const chain = [
    { id: 'A', startIso: '2026-12-01', endIso: '2026-12-02' },
    { id: 'B', startIso: '2026-12-03', endIso: '2026-12-04' },
    { id: 'C', startIso: '2026-12-05', endIso: '2026-12-06' },
    { id: 'M', kind: 'milestone', milestoneIso: '2026-12-07' },
    { id: 'D', startIso: '2026-12-01', endIso: '2026-12-03' },
    { id: 'P', kind: 'phase' }
  ];
  const meta = {
    'P1::B': { predecessorKey: 'P1::A' },
    'P1::C': { predecessorKey: 'P1::B' },
    'P1::M': { predecessorKey: 'P1::C' }
  };
  const info = ganttCriticalPathInfo(chain, meta, 'P1');
  for (const id of ['A', 'B', 'C', 'M']) {
    assert.equal(info[id].floatDays, 0, `${id} should have zero float`);
    assert.equal(info[id].critical, true, `${id} should be critical`);
  }
  assert.equal(info.D.floatDays, 4, 'unlinked row float runs to the project finish');
  assert.equal(info.D.critical, false, 'row with float must not be critical');
  assert.equal(info.P.floatDays, null, 'row without dates has no float');
  assert.equal(info.P.critical, false, 'row without dates is not critical');

  const gap = ganttCriticalPathInfo(
    [
      { id: 'A', startIso: '2026-12-01', endIso: '2026-12-02' },
      { id: 'B', startIso: '2026-12-05', endIso: '2026-12-06' }
    ],
    { 'P1::B': { predecessorKey: 'P1::A' } },
    'P1'
  );
  assert.equal(gap.A.floatDays, 2, 'predecessor float follows the gap before its successor');
  assert.equal(gap.A.critical, false, 'predecessor with slack is not critical');
  assert.equal(gap.B.floatDays, 0, 'successor at the project finish is critical');

  const loop = ganttCriticalPathInfo(
    [
      { id: 'A', startIso: '2026-12-01', endIso: '2026-12-02' },
      { id: 'B', startIso: '2026-12-01', endIso: '2026-12-05' }
    ],
    { 'P1::A': { predecessorKey: 'P1::B' }, 'P1::B': { predecessorKey: 'P1::A' } },
    'P1'
  );
  assert.equal(loop.A.floatDays, 3, 'loop links are ignored safely');
  assert.equal(loop.B.floatDays, 0, 'loop node still gets a finite float');

  const multiLoop = ganttCriticalPathInfo(
    [
      { id: 'A', startIso: '2026-12-01', endIso: '2026-12-02' },
      { id: 'B', startIso: '2026-12-01', endIso: '2026-12-05' },
      { id: 'C', startIso: '2026-12-01', endIso: '2026-12-01' },
      { id: 'D', startIso: '2026-12-01', endIso: '2026-12-01' }
    ],
    {
      'P1::A': { predecessorKeys: ['P1::C', 'P1::B'] },
      'P1::B': { predecessorKeys: ['P1::D', 'P1::A'] }
    },
    'P1'
  );
  assert.equal(multiLoop.A.floatDays, 3, 'cycle on second predecessor is ignored safely');
  assert.equal(multiLoop.B.floatDays, 0, 'multi-predecessor cycle node keeps finite float');

  const customMilestone = ganttCriticalPathInfo(
    [
      { id: 'T', startIso: '2026-12-01', endIso: '2026-12-03' },
      { id: 'CM', kind: 'custom', customMilestone: true, milestoneIso: '2026-12-05' }
    ],
    { 'P1::CM': { predecessorKey: 'P1::T' } },
    'P1'
  );
  assert.equal(customMilestone.T.floatDays, 1, 'custom milestone gap gives the task slack');
  assert.equal(customMilestone.CM.floatDays, 0, 'custom milestone uses its milestone date');

  assert.ok(part3Src.includes('ganttCriticalPathInfo(projRows, ganttTaskMeta, project.id)'), 'Gantt does not compute float per project');
  assert.ok(part3Src.includes('pathInfo[taskRow.id]'), 'row does not read its float');
  assert.ok(part3Src.includes("tr('timeline.outline.float')"), 'float column header missing');
  assert.ok(part3Src.includes("tr('timeline.criticalPath')"), 'critical path legend missing');
  assert.ok(part3Src.includes('data-critical-path'), 'critical rows are not marked');
  assert.ok(part3Src.includes('ring-rose-500'), 'critical rows are not highlighted');
  assert.ok(part3Src.includes("isCritical ? ' bg-rose-50/50 dark:bg-rose-950/25'"), 'critical row tint missing');
  assert.ok(part3Src.includes('critical: Boolean(pathInfo[pred.id]?.critical && pathInfo[r.id]?.critical)'), 'critical dependency link flag missing');
  for (const key of ['timeline.outline.float', 'timeline.criticalPath', 'timeline.criticalPathHint']) {
    const count = dataSrc.split(`'${key}':`).length - 1;
    assert.equal(count, 3, `${key} should exist in en/th/ja (found ${count})`);
  }
});

console.log(`\n${checks} checks passed`);
