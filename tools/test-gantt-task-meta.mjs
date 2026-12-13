import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataSrc = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');
const part2Src = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');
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
    extractOptional(dataSrc, 'ganttTaskMetaKey'),
    extractOptional(dataSrc, 'normalizeGanttTaskMeta'),
    extractOptional(dataSrc, 'ganttTaskMetaFor'),
    extractOptional(dataSrc, 'defaultGanttAssignee'),
    extractOptional(dataSrc, 'ganttLinkViolation'),
    extractOptional(dataSrc, 'pruneProjectFromWorkspace'),
    'return { ganttTaskMetaKey, normalizeGanttTaskMeta, ganttTaskMetaFor, defaultGanttAssignee, ganttLinkViolation, pruneProjectFromWorkspace };'
  ].join('\n')
)();

const {
  ganttTaskMetaKey, normalizeGanttTaskMeta, ganttTaskMetaFor,
  defaultGanttAssignee, ganttLinkViolation, pruneProjectFromWorkspace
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
  const win = part2Src.slice(start, start + 2000);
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
  const win = part2Src.slice(start, start + 3000);
  assert.ok(win.includes('setGanttTaskMeta'), 'remove handler does not touch meta state');
  assert.ok(win.includes('predecessorKey'), 'remove handler does not clear successor predecessorKey');
});

console.log(`\n${checks} checks passed`);
