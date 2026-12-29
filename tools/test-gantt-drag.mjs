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
  const streamStart = part1.indexOf('const GANTT_WORKSTREAM_FIELDS =');
  assert.ok(streamStart !== -1, 'workstream field list missing');
  const streamList = part1.slice(streamStart, part1.indexOf('];', streamStart));
  for (const f of ['mboStart', 'mboEnd', 'ok2bStart', 'ok2bEnd', 'mainStart', 'mainEnd', 'oqcStart', 'oqcEnd', 'facaStart', 'facaEnd', 'dataStart', 'dataEnd', 'ok2sStart', 'ok2sEnd']) {
    assert.ok(streamList.includes(`'${f}'`), `${f} not in workstream fields`);
  }
  assert.ok(!streamList.includes('prepStart') && !streamList.includes(`'bbr'`), 'prep anchors must not shift');
  const buildStart = part1.indexOf('const GANTT_BUILD_SPAN_FIELDS =');
  assert.ok(buildStart !== -1, 'build-span field list missing');
  const buildList = part1.slice(buildStart, part1.indexOf('];', buildStart));
  assert.ok(buildList.includes('...GANTT_WORKSTREAM_FIELDS'), 'build span must reuse workstream fields');
  for (const f of ['etd', 'mih', 'pbr']) {
    assert.ok(buildList.includes(`'${f}'`), `${f} not in build-span fields`);
  }
  const helper = part1.slice(part1.indexOf('function shiftScheduleFields('));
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

// --- Task 5: milestone drag + click routing + warn-on-drag ---

check('milestone rows carry milestoneKind and contributing lineKeys', () => {
  const bbrStart = part1.indexOf('id: `${project.id}-bbr`');
  assert.ok(bbrStart !== -1, 'BBR milestone row not found');
  const bbr = part1.slice(bbrStart, bbrStart + 700);
  assert.ok(bbr.includes("milestoneKind: 'BBR'"), 'BBR milestoneKind missing');
  assert.ok(bbr.includes('lineKeys: allRowKeys'), 'BBR lineKeys missing');
  const brrStart = part1.indexOf('id: `${project.id}-brr`');
  const brr = part1.slice(brrStart, brrStart + 700);
  assert.ok(brr.includes("milestoneKind: 'BRR'"), 'BRR milestoneKind missing');
  const pbrStart = part1.indexOf('id: `${project.id}-pbr`');
  assert.ok(pbrStart !== -1, 'PBR milestone row not found');
  const pbr = part1.slice(pbrStart, pbrStart + 700);
  assert.ok(pbr.includes("milestoneKind: 'PBR'"), 'PBR milestoneKind missing');
  assert.ok(pbr.includes('lineKeys: allRowKeys'), 'PBR lineKeys missing');
});

check('milestones drag with the bar pointer handlers', () => {
  const start = part3.indexOf('{isMilestone && taskRow.milestoneIso');
  assert.ok(start !== -1, 'milestone button not found');
  const win = part3.slice(start, start + 2000);
  assert.ok(win.includes('onPointerDown={handleBarPointerDown(taskRow)}'), 'milestone lacks pointer-down handler');
  assert.ok(win.includes('onPointerUp={finishBarGesture(taskRow)}'), 'milestone lacks pointer-up finish');
  assert.ok(win.includes('cursor-grab'), 'milestone lacks grab cursor');
  assert.ok(win.includes('openTaskModal(project, taskRow)'), 'milestone click does not open the task modal');
});

check('milestone drop shifts only the driving field per contributing line', () => {
  const start = part3.indexOf('const finishBarGesture');
  assert.ok(start !== -1, 'finishBarGesture not found');
  const win = part3.slice(start, start + 7000);
  assert.ok(win.includes("row.kind === 'milestone'"), 'no milestone branch in finishBarGesture');
  assert.ok(win.includes('row.milestoneKind'), 'milestone branch does not read milestoneKind');
  assert.ok(win.includes('lineGateSchedule('), 'milestone branch does not load line schedules');
  assert.ok(win.includes("'bbr'") && win.includes("'brrEnd'"), 'BBR/BRR driving fields missing');
  assert.ok(win.includes("'ok2sEnd'") && win.includes("'oqcEnd'"), 'OK2S driving-field fallback missing');
  assert.ok(win.includes('const shifted = shiftWorkingDaysIso(sched[field], deltaDays, holidays)'), 'driving field value not shifted by working days');
  assert.ok(win.includes('[field]: shifted'), 'driving field not shifted alone');
});

check('PBR drags via the allowlists and shifts only pbr', () => {
  assert.ok(part3.includes("const DRAGGABLE_MILESTONE_KINDS = ['BBR', 'BRR', 'OK2S', 'PBR']"), 'drag allowlist constant missing PBR');
  assert.equal(part3.split('DRAGGABLE_MILESTONE_KINDS.includes').length - 1, 3, 'expected 3 allowlist uses (isDraggableBar, drag guard, milestone cursor)');
  assert.equal(part3.split('DRAGGABLE_MILESTONE_KINDS').length - 1, 4, 'allowlist constant must be referenced only at its definition and the 3 known sites (no Set/indexOf fourth site)');
  assert.equal(part3.split("['BBR', 'BRR', 'OK2S', 'PBR']").length - 1, 1, 'raw allowlist literal should appear only in the constant definition');
  const start = part3.indexOf('const finishBarGesture');
  const win = part3.slice(start, start + 7000);
  assert.ok(win.includes("'pbr'"), 'PBR driving field missing');
  assert.ok(win.includes("'mih', 'pbr']"), 'pbr must stay last in FIELD_ORDER');
  assert.ok(win.includes('if (!sched[field]) return'), 'lines without the driving field must be skipped');
});

check('drag finish warns once when a dependency link would violate', () => {
  const start = part3.indexOf('const finishBarGesture');
  const win = part3.slice(start, start + 7000);
  assert.ok(win.includes('ganttLinkViolation('), 'finishBarGesture does not evaluate links');
  assert.ok(win.includes('onDepWarn()'), 'finishBarGesture does not call onDepWarn');
});

check('bar, milestone, label and pencil clicks open the task modal', () => {
  assert.equal(
    part3.split('openTaskModal(project, taskRow)').length - 1,
    4,
    'expected bar + milestone + label + pencil openTaskModal calls'
  );
  const labelTitle = part3.indexOf("title={tr('ganttTask.title')}");
  assert.ok(labelTitle !== -1, 'label button not found');
  const label = part3.slice(labelTitle - 400, labelTitle);
  assert.ok(label.includes('openTaskModal(project, taskRow)'), 'label click does not open the task modal');
  const pencilTitle = part3.indexOf('title="Edit Schedule Dates"');
  assert.ok(pencilTitle !== -1, 'pencil button not found');
  const win = part3.slice(pencilTitle - 400, pencilTitle + 200);
  assert.ok(win.includes('openTaskModal(project, taskRow)'), 'pencil does not open the task modal');
  assert.ok(!win.includes('onEditSchedule({'), 'pencil still calls onEditSchedule');
});

check('shipment ETD and FATP MIH milestone symbols are removed', () => {
  assert.ok(!part3.includes("onOpenGate(project.id, 'ship', driverLineKey)"), 'shipment ETD milestone symbol still present');
  assert.ok(!part3.includes("onOpenGate(project.id, 'mih', driverLineKey)"), 'FATP MIH milestone symbol still present');
});

check('App threads onOpenTask, onDepWarn and ganttTaskMeta into the timeline view', () => {
  assert.ok(part2.includes('onOpenTask={handleOpenTask}'), 'App does not pass onOpenTask');
  assert.ok(part2.includes('onDepWarn={'), 'App does not pass onDepWarn');
  assert.ok(part2.includes('ganttTaskMeta={ganttTaskMeta}'), 'App does not pass ganttTaskMeta');
  assert.ok(part3.includes('onOpenTask={onOpenTask}'), 'wrapper does not forward onOpenTask');
  assert.ok(part3.includes('ganttTaskMeta={ganttTaskMeta}'), 'wrapper does not forward ganttTaskMeta');
});

console.log(`test-gantt-drag: ${passed} checks passed`);
