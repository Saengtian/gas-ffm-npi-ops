import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const part1 = read('Part1_Data.html');
const part2 = read('Part2_App.html');
const part3 = read('Part3_ViewsA.html');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

check('shift helper moves only the build-span fields', () => {
  assert.ok(part1.includes('function shiftScheduleBuildSpan('), 'shift helper missing');
  const fields = part1.slice(part1.indexOf('GANTT_BUILD_SPAN_FIELDS'));
  const list = fields.slice(0, fields.indexOf(']'));
  for (const f of ['mboStart', 'mboEnd', 'mainStart', 'mainEnd', 'oqcStart', 'oqcEnd', 'ok2sEnd', 'etd', 'mih', 'pbr']) {
    assert.ok(list.includes(`'${f}'`), `${f} not in build-span fields`);
  }
  assert.ok(!list.includes('prepStart') && !list.includes(`'bbr'`), 'prep anchors must not shift');
  const helper = part1.slice(part1.indexOf('function shiftScheduleBuildSpan('));
  assert.ok(helper.slice(0, helper.indexOf('\n}\n')).includes('addDaysIso('), 'helper does not shift via addDaysIso');
});

check('line rows carry their schedule for dragging', () => {
  const plan = part1.slice(part1.indexOf('function buildModelPhaseTaskPlan('));
  assert.ok(plan.slice(0, plan.indexOf('const buildDataEnd')).includes('schedule: item.schedule'), 'line rows lack schedule');
});

check('dragConflict toast exists in EN, TH and JP', () => {
  assert.equal(part1.split("'timeline.dragConflict'").length - 1, 3, 'expected one entry per dictionary');
});

check('App saves drags as one batch through the generalized saver', () => {
  assert.ok(part2.includes('const applyScheduleMoves'), 'batch saver missing');
  assert.ok(part2.includes('const handleDragReschedule'), 'drag handler missing');
  assert.ok(part2.includes('applyScheduleMoves(projectId, [{'), 'modal save is not a one-move wrapper');
  assert.ok(part2.includes('onRescheduleMoves={handleDragReschedule}'), 'view does not receive the batch saver');
});

check('App can move a custom parallel task by drag', () => {
  assert.ok(part2.includes('const handleMoveParallelTask'), 'custom move handler missing');
  assert.ok(part2.includes('onMoveParallelTask={handleMoveParallelTask}'), 'view does not receive the custom mover');
});

check('bars drag with pointer capture and a click threshold', () => {
  assert.ok(part3.includes('onPointerDown'), 'bar pointer-down handler missing');
  assert.ok(part3.includes('onPointerMove'), 'bar pointer-move handler missing');
  assert.ok(part3.includes('onPointerCancel'), 'bar pointer-cancel handler missing');
  assert.ok(part3.includes('suppressBarClickRef'), 'trailing-click suppression missing');
  assert.ok(part3.includes('translateX('), 'live drag offset missing');
  assert.ok(part3.includes('Math.round(dx / dayWidthPx)'), 'day snap missing');
});

check('drop validates with stageMoveConflict and toasts on refusal', () => {
  assert.ok(part3.includes('shiftScheduleBuildSpan('), 'view does not shift schedules');
  assert.ok(part3.includes('stageMoveConflict('), 'view does not validate drops');
  assert.ok(part3.includes('timeline.dragConflict'), 'refusal toast key unused');
  assert.ok(part3.includes('onMoveParallelTask('), 'custom drag does not save');
});

console.log(`test-gantt-drag: ${passed} checks passed`);
