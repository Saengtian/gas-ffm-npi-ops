import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataSrc = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');
const appSrc = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');
const viewsSrc = readFileSync(ROOT + '/Part3_ViewsA.html', 'utf8').replace(/\r\n/g, '\n');
const viewsBSrc = readFileSync(ROOT + '/Part4_ViewsB.html', 'utf8').replace(/\r\n/g, '\n');
const codeSrc = readFileSync(ROOT + '/Code.js', 'utf8').replace(/\r\n/g, '\n');

/** Slice one top-level `function NAME(...) { ... }` out of a source part. */
function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found in source`);
  const end = src.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return src.slice(start, end + 2);
}

/** Slice the STAGE_SUBTASK_TEMPLATES const declaration out of Part1_Data. */
function extractTemplates(src) {
  const start = src.indexOf('const STAGE_SUBTASK_TEMPLATES = {');
  assert.ok(start !== -1, 'STAGE_SUBTASK_TEMPLATES not found in source');
  const end = src.indexOf('\n};', start);
  assert.ok(end !== -1, 'STAGE_SUBTASK_TEMPLATES has no closing brace');
  return src.slice(start, end + 3);
}

const api = new Function(
  [
    extractTemplates(dataSrc),
    extractFunction(dataSrc, 'stageSubtaskKey'),
    extractFunction(dataSrc, 'stageSubtaskListFor'),
    extractFunction(dataSrc, 'stageSubtaskProgress'),
    extractFunction(dataSrc, 'stageHasSubtaskList'),
    'return { STAGE_SUBTASK_TEMPLATES, stageSubtaskKey, stageSubtaskListFor, stageSubtaskProgress, stageHasSubtaskList };'
  ].join('\n')
)();

const { STAGE_SUBTASK_TEMPLATES, stageSubtaskKey, stageSubtaskListFor, stageSubtaskProgress, stageHasSubtaskList } = api;

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

check('Preparation template is the five standard steps with their owner roles', () => {
  assert.deepEqual(
    STAGE_SUBTASK_TEMPLATES.prep.map((i) => [i.title, i.owner, i.done]),
    [
      ['Release Build matrix', 'Customer', false],
      ['Release production requirement and build schedule', 'PL (Factory)', false],
      ['Release DFM/DWG/BOM', 'PM (MTCE)', false],
      ['Sample Request sheet', 'PL', false],
      ['Materials order and delivery for each part', 'PCMC', false]
    ]
  );
});

check('Equipment template is the six optional steps, owners blank until filled in', () => {
  assert.deepEqual(
    STAGE_SUBTASK_TEMPLATES.equipment.map((i) => [i.title, i.owner, i.done]),
    [
      ['Design concept and review', '', false],
      ['DFM review', '', false],
      ['Issue AOE until approval', '', false],
      ['Equipment making until delivery', '', false],
      ['Setup and debug', '', false],
      ['SAT / OK2Use', '', false]
    ]
  );
});

check('stageSubtaskKey joins project and stage with ::', () => {
  assert.equal(stageSubtaskKey('PRJ-X4151', 'prep'), 'PRJ-X4151::prep');
});

check('a stored list wins over the template', () => {
  const stored = [{ id: 'custom-1', title: 'Mine', owner: '', done: true }];
  const map = { 'PRJ-X4151::prep': stored };
  assert.equal(stageSubtaskListFor(map, 'PRJ-X4151', 'prep'), stored);
});

check('the template is handed out as a copy, so ticks never rewrite the standard list', () => {
  const first = stageSubtaskListFor({}, 'PRJ-X4151', 'prep');
  first[0].done = true;
  first.push({ id: 'x', title: 'Extra', owner: '', done: false });
  assert.equal(STAGE_SUBTASK_TEMPLATES.prep[0].done, false);
  assert.equal(STAGE_SUBTASK_TEMPLATES.prep.length, 5);
  const second = stageSubtaskListFor({}, 'PRJ-X4152', 'prep');
  assert.equal(second.length, 5);
  assert.equal(second[0].done, false);
});

check('a stage with no template and no stored list reads as empty', () => {
  assert.deepEqual(stageSubtaskListFor({}, 'PRJ-X4151', 'mbo'), []);
  assert.deepEqual(stageSubtaskListFor(null, 'PRJ-X4151', 'oqc'), []);
});

check('progress counts ticked items and tolerates junk', () => {
  assert.deepEqual(stageSubtaskProgress([{ done: true }, { done: false }, null, { done: true }]), { done: 2, total: 4 });
  assert.deepEqual(stageSubtaskProgress(null), { done: 0, total: 0 });
  assert.deepEqual(stageSubtaskProgress([]), { done: 0, total: 0 });
});

check('the progress chip shows for templated stages and for any stage once stored', () => {
  assert.equal(stageHasSubtaskList({}, 'P', 'prep'), true);
  assert.equal(stageHasSubtaskList({}, 'P', 'equipment'), true);
  assert.equal(stageHasSubtaskList({}, 'P', 'mbo'), false);
  assert.equal(stageHasSubtaskList({ 'P::mbo': [] }, 'P', 'mbo'), true);
  assert.equal(stageHasSubtaskList(null, 'P', 'main'), false);
  assert.equal(stageHasSubtaskList(null, 'P', 'prep'), true);
});

check('stageSubtasks is a persisted workspace slice on the server', () => {
  assert.match(codeSrc, /PERSISTED_SLICES = \[[\s\S]*?'stageSubtasks'/);
});

check('the app hydrates, saves and edits the subtask map', () => {
  assert.match(appSrc, /if \(data\.stageSubtasks && typeof data\.stageSubtasks === 'object'\) setStageSubtasks\(data\.stageSubtasks\)/);
  assert.match(appSrc, /function handleToggleStageSubtask|const handleToggleStageSubtask/);
  assert.match(appSrc, /handleAddStageSubtask/);
  assert.match(appSrc, /handleRemoveStageSubtask/);
  assert.match(appSrc, /handleSetEquipmentSubtasks/);
  assert.match(appSrc, /onOpenSubtasks=\{\(projectId, stageId\) => setSubtasksPanel/);
  assert.match(appSrc, /<StageSubtasksPanel/);
});

check('the Gantt row opens its stage checklist from the hover cluster', () => {
  assert.match(viewsSrc, /stageHasSubtaskList\(/);
  assert.match(viewsSrc, /const stageSubtaskTarget =/);
  assert.match(viewsSrc, /onOpenSubtasks\(project\.id, stageSubtaskTarget\)/);
  assert.match(viewsSrc, /<ClipboardCheck className="w-3 h-3" \/>/);
  // The cluster renders for a checklist row even when adding parallel tasks is off.
  assert.match(viewsSrc, /\(onAddParallelTask \|\| stageSubtaskTarget\) && \(/);
  assert.match(viewsSrc, /opacity-0 group-hover:opacity-100/);
});

check('no Subtasks chip renders in the row label', () => {
  // The chip was a button whose text node was the translated label; the hover
  // icon carries the same key as its tooltip and must contain an icon instead.
  assert.doesNotMatch(viewsSrc, /\{tr\('timeline\.subtasks'\)\}\s*<\/button>/);
  assert.match(viewsSrc, /title=\{tr\('timeline\.subtasks'\)\}\s+aria-label=\{tr\('timeline\.subtasks'\)\}/);
});

check('the panel and its sections are defined', () => {
  assert.match(viewsBSrc, /function SubtaskListSection\(/);
  assert.match(viewsBSrc, /function StageSubtasksPanel\(/);
});

check('every subtask i18n key exists in English, Thai and Japanese', () => {
  const keys = [
    'timeline.subtasks',
    'timeline.subtasks.done',
    'timeline.subtasks.addPlaceholder',
    'timeline.subtasks.ownerPlaceholder',
    'timeline.subtasks.add',
    'timeline.subtasks.remove',
    'timeline.subtasks.equipmentToggle',
    'timeline.subtasks.equipment'
  ];
  for (const key of keys) {
    const re = new RegExp("'" + key.replace(/\./g, '\\.') + "'", 'g');
    assert.equal((dataSrc.match(re) || []).length, 3, `${key} should appear once per language`);
  }
});

check('the Preparation row reads as a summary bar in every language', () => {
  assert.match(viewsSrc, /taskRow\.kind === 'summary' \|\| taskRow\.kind === 'phase'/);
  assert.match(viewsSrc, /taskRow\.labelKey \? tr\(taskRow\.labelKey\) : taskRow\.label/);
  assert.doesNotMatch(viewsSrc, /isDraggableBar[\s\S]{0,200}'phase'/);
  const keys = (dataSrc.match(/'timeline\.phasePreparation':/g) || []).length;
  assert.equal(keys, 3, 'timeline.phasePreparation must exist in en, th and ja');
});

console.log(`\ntest-stage-subtasks: ${passed} checks passed`);
