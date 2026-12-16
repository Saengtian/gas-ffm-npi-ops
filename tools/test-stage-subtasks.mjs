import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => readFileSync(join(ROOT, name), 'utf8').replace(/\r\n/g, '\n');
const dataSrc = read('Part1_Data.html');
const appSrc = read('Part2_App.html');
const viewsSrc = read('Part3_ViewsA.html');
const viewsBSrc = read('Part4_ViewsB.html');
const codeSrc = read('Code.js');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

check('stage subtask helpers and templates are gone from Part1', () => {
  for (const name of ['STAGE_SUBTASK_TEMPLATES', 'stageSubtaskKey', 'stageSubtaskListFor', 'stageSubtaskProgress', 'stageHasSubtaskList']) {
    assert.ok(!dataSrc.includes(name), `${name} still in Part1`);
  }
  assert.ok(!dataSrc.includes("subtaskStage:"), 'prep task template still carries subtaskStage');
});

check('stage subtask strings are gone from every language', () => {
  for (const key of [
    'timeline.subtasks',
    'timeline.subtasks.done',
    'timeline.subtasks.addPlaceholder',
    'timeline.subtasks.ownerPlaceholder',
    'timeline.subtasks.add',
    'timeline.subtasks.remove',
    'timeline.subtasks.equipmentToggle',
    'timeline.subtasks.equipment'
  ]) {
    assert.equal(dataSrc.split(`'${key}':`).length - 1, 0, `${key} still in a dictionary`);
  }
});

check('stageSubtasks slice and its handlers are gone from App and Code.js', () => {
  for (const token of [
    'stageSubtasks',
    'setStageSubtasks',
    'subtasksPanel',
    'StageSubtasksPanel',
    'handleToggleStageSubtask',
    'handleAddStageSubtask',
    'handleRemoveStageSubtask',
    'handleSetEquipmentSubtasks',
    'onOpenSubtasks'
  ]) {
    assert.ok(!appSrc.includes(token), `${token} still in Part2`);
  }
  assert.ok(!codeSrc.includes("'stageSubtasks'"), 'stageSubtasks still a persisted slice');
});

check('Gantt subtask button and its props are gone from the views', () => {
  for (const token of ['stageSubtasks', 'onOpenSubtasks', 'stageSubtaskTarget', 'timeline.subtasks']) {
    assert.ok(!viewsSrc.includes(token), `${token} still in Part3`);
  }
  assert.ok(!viewsBSrc.includes('StageSubtasksPanel'), 'StageSubtasksPanel still in Part4');
  assert.ok(!viewsBSrc.includes('SubtaskListSection'), 'SubtaskListSection still in Part4');
});

check('custom parallel task nesting keeps its Add subtask control', () => {
  assert.ok(dataSrc.includes("'timeline.tasks.addSubtask'"), 'Add subtask string removed with stage subtasks');
  assert.equal(dataSrc.split("'timeline.tasks.addSubtask':").length - 1, 3, 'Add subtask string must exist in en/th/ja');
  assert.ok(viewsSrc.includes("tr('timeline.tasks.addSubtask')"), 'custom Add subtask control missing');
});

console.log(`\ntest-stage-subtasks: ${passed} checks passed`);
