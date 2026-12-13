# Gantt Bar Drag Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users drag Build Timeline Gantt bars (line, summary, custom parallel tasks) left/right to shift their dates by whole days, keeping duration, validated and saved on drop.

**Architecture:** A pure `shiftScheduleBuildSpan` helper (Part1) shifts only build-span schedule fields; the view (Part3) implements a pointer-capture drag mirroring the existing grip pattern, validates each shifted schedule with the existing-but-uncalled `stageMoveConflict`, and saves through a batch generalization of `handleSaveScheduleOverride` (Part2). No new persisted shape, no server change.

**Tech Stack:** React 18 (global JSX in Part1–Part5 HTML fragments), esbuild bundle via `npm run build`, Node string-presence guard tests in `tools/`, Google Apps Script deployment (only if user asks).

**Spec:** `docs/superpowers/specs/2026-12-12-gantt-drag-design.md`

## Global Constraints

- Every new user-visible string via `tr()`/`t()` in EN/TH/JP; exactly one new key: `timeline.dragConflict`.
- No new persisted shape, no `Code.js` change; `scheduleOverrides` slice unchanged.
- The `handleSaveScheduleOverride` refactor must keep its current behavior and toast messages byte-equivalent for the schedule-edit modal path.
- Work only in this worktree (`task/gantt-drag`); precise git adds; after source changes: `npm run build`, then `npm run preview`, then `npm test`; generated artifacts (`Bundle.html`, `LocalPreview.html`, `Styles.html` if changed) committed with their sources.
- Deploy only if the user asks, on the pinned deployment in `docs/deployment.md`.

## Review Focus

1. Summary drag where one line has `ok2sEnd` and another doesn't — the shift applies per-item to fields present; validation runs per item. Pinned by Task 1 test (fields list includes `ok2sEnd`) and code shape in Tasks 1/3.
2. Pointer interrupted mid-drag (`pointercancel`, pointer leaves window) — bar snaps back, nothing saved, gate does not open. Pinned by Task 3 test (`onPointerCancel`) and browser check.
3. Sub-half-day drag at month zoom (5px/day) rounds to 0 days — must be a no-op, not a save. Pinned by Task 3 code (`deltaDays !== 0` guard) and browser check.
4. A real drag must not also fire the trailing click that opens the gate dialog. Pinned by Task 3 test (`suppressBarClickRef`) and browser check (plain click still opens gate).
5. MIH follow + `after-mih` refusal: dragging right moves `mih` with the span and the row's `fatpMih` follows via the batch saver; dragging so `oqcEnd` passes the shifted `mih` is refused. Pinned by Task 2 migration of the existing mih-follow logic (all suites must stay green) and Task 3 `stageMoveConflict(shifted, 'mbo')` validation.

---

### Task 1: Part1 foundations — shift helper, line-row schedule, i18n key

**Files:**
- Create: `tools/test-gantt-drag.mjs`
- Modify: `Part1_Data.html` (helper after `stageMoveConflict` ~4309-4335; line rows 4657-4670; i18n after `'nav.timeline'` lines 11223 EN / 12316 TH / 13409 JP)

**Interfaces:**
- Produces: `shiftScheduleBuildSpan(schedule, deltaDays)` → new schedule object; `GANTT_BUILD_SPAN_FIELDS` = `['mboStart','mboEnd','mainStart','mainEnd','oqcStart','oqcEnd','ok2sEnd','etd','mih','pbr']`; line rows from `buildModelPhaseTaskPlan` gain `schedule` (= `item.schedule`); i18n key `timeline.dragConflict` in all three dictionaries.

- [ ] **Step 1: Write the failing guard test (Part1 assertions)**

Create `tools/test-gantt-drag.mjs`:

```js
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
```

- [ ] **Step 2: Run it and verify it fails**

Run: `node tools/test-gantt-drag.mjs`
Expected: FAIL with `shift helper missing`.

- [ ] **Step 3: Add `GANTT_BUILD_SPAN_FIELDS` + `shiftScheduleBuildSpan` in Part1**

Immediately after `stageMoveConflict` ends (after line ~4335, before the next function):

```js
// Fields a bar drag moves: the build span only. prepStart/bbr/brrEnd stay
// anchored so the prep window and BRR milestone never slide with the build.
const GANTT_BUILD_SPAN_FIELDS = [
  'mboStart', 'mboEnd', 'mainStart', 'mainEnd', 'oqcStart', 'oqcEnd', 'ok2sEnd', 'etd', 'mih', 'pbr'
];

function shiftScheduleBuildSpan(schedule, deltaDays) {
  const next = { ...(schedule || {}) };
  if (!deltaDays) return next;
  GANTT_BUILD_SPAN_FIELDS.forEach((field) => {
    if (next[field]) next[field] = addDaysIso(next[field], deltaDays);
  });
  return next;
}
```

- [ ] **Step 4: Line rows carry `schedule`**

In `buildModelPhaseTaskPlan` lineRows (Part1:4657-4670), add `schedule: item.schedule,` after the `rowKeys:` line.

- [ ] **Step 5: Add the `timeline.dragConflict` i18n key ×3**

Directly after each `'nav.timeline': ...` line (EN 11223, TH 12316, JP 13409):

```js
'timeline.dragConflict': "Can't move there — it would overlap the neighbouring stage.",
'timeline.dragConflict': 'ย้ายไปตรงนั้นไม่ได้ — จะทับกับช่วงข้างเคียง',
'timeline.dragConflict': 'そこには移動できません — 前後のステージと重なります',
```

- [ ] **Step 6: Run tests**

Run: `node tools/test-gantt-drag.mjs` → PASS (3 checks). Run: `node tools/test-model-phase-task-plan.mjs` → PASS (additive row field is safe).

---

### Task 2: Part2 savers — batch schedule moves + custom task move

**Files:**
- Modify: `Part2_App.html` (`handleSaveScheduleOverride` 2767-2829; parallel-task handlers ~2738-2765; `BuildTimelineGanttView` render ~5549-5557)
- Test: `tools/test-gantt-drag.mjs` (append)

**Interfaces:**
- Consumes: nothing new.
- Produces: `applyScheduleMoves(projectId, moves)` where moves = `[{ rowKeys, schedule }]`; `handleSaveScheduleOverride(projectId, rowKeys, scheduleForm)` = one-move wrapper (behavior/toasts unchanged); `handleDragReschedule(projectId, moves)`; `handleMoveParallelTask(projectId, taskId, startIso, endIso)`; props `onRescheduleMoves={handleDragReschedule}` and `onMoveParallelTask={handleMoveParallelTask}` at the `BuildTimelineGanttView` render.

- [ ] **Step 1: Append the failing Part2 checks**

Before the final summary line of `tools/test-gantt-drag.mjs`, add:

```js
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
```

- [ ] **Step 2: Run it and verify it fails**

Run: `node tools/test-gantt-drag.mjs`
Expected: FAIL with `batch saver missing`.

- [ ] **Step 3: Generalize `handleSaveScheduleOverride` into `applyScheduleMoves`**

Replace the function at Part2:2767-2829 with:

```js
const applyScheduleMoves = (projectId, moves) => {
  const project = projectMap[projectId];
  if (!project) return;
  const next = { ...scheduleOverrides };
  const movedKeys = [];
  const clearedKeys = [];
  const mihByKey = {}; // rowKey -> mih value from the move that moved it

  (Array.isArray(moves) ? moves : []).forEach((move) => {
    const scheduleForm = move.schedule || {};
    const keys = Array.isArray(move.rowKeys) ? move.rowKeys : [move.rowKeys];
    keys.forEach((k) => {
      const scopedKey = `${projectId}::${k}`;
      const current = lineGateSchedule(project, k, scheduleOverrides);
      if (scheduleMatchesTimeline(scheduleForm, current)) {
        if (next[scopedKey] && scheduleMatchesTimeline(scheduleForm, lineGateSchedule(project, k, {}))) {
          delete next[scopedKey];
          clearedKeys.push(k);
        }
        return;
      }
      next[scopedKey] = { ...scheduleForm };
      movedKeys.push(k);
      mihByKey[k] = scheduleForm.mih;
    });
  });

  // A row's own FATP MIH follows the line only when that line moved.
  const mihKeys = Object.keys(mihByKey).filter((k) =>
    mihByKey[k] &&
    project.buildMatrix.some(
      (r) => `${r.config}-${r.side || 'RHS'}` === k && r.fatpMih !== mihByKey[k]
    )
  );

  if (movedKeys.length > 0 || clearedKeys.length > 0) setScheduleOverrides(next);
  if (mihKeys.length > 0) {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        return {
          ...p,
          buildMatrix: p.buildMatrix.map((r) => {
            const rKey = `${r.config}-${r.side || 'RHS'}`;
            return mihKeys.includes(rKey) ? { ...r, fatpMih: mihByKey[rKey] } : r;
          })
        };
      })
    );
  }

  setEditingScheduleTarget(null);
  if (movedKeys.length === 0 && clearedKeys.length === 0) {
    showToast(`Timeline for ${project.model} already matched — nothing saved`);
    return;
  }
  const parts = [];
  if (movedKeys.length > 0) {
    parts.push(`${movedKeys.length} ${movedKeys.length === 1 ? 'line' : 'lines'} moved`);
  }
  if (clearedKeys.length > 0) {
    parts.push(`${clearedKeys.length} ${clearedKeys.length === 1 ? 'override' : 'overrides'} cleared`);
  }
  showToast(`Updated Gantt timeline for ${project.model} (${parts.join(', ')})`);
};

// The schedule-edit modal saves one schedule for one set of lines; a bar drag
// saves one shifted schedule per affected line. Same core, one move vs many.
const handleSaveScheduleOverride = (projectId, rowKeys, scheduleForm) =>
  applyScheduleMoves(projectId, [{ rowKeys, schedule: scheduleForm }]);

const handleDragReschedule = (projectId, moves) => applyScheduleMoves(projectId, moves);
```

Note: the `mihByKey[k] &&` guard reproduces the original `scheduleForm.mih &&` gate per key, so the modal path stays byte-equivalent.

- [ ] **Step 4: Add `handleMoveParallelTask`**

Beside `handleReorderParallelTask` (~Part2:2755), mirroring its setParallelTasks map shape:

```js
const handleMoveParallelTask = (projectId, taskId, startIso, endIso) =>
  setParallelTasks((prev) => ({
    ...prev,
    [projectId]: (prev[projectId] || []).map((t) =>
      t.id === taskId ? { ...t, startIso, endIso } : t
    )
  }));
```

(Adjust to the exact state setter name/shape used by the neighbouring reorder handler if it differs.)

- [ ] **Step 5: Wire the new props at the `BuildTimelineGanttView` render**

At the render site that already passes `onReschedule` (~Part2:5549) and `onReorderParallelTask` (~5557), add `onRescheduleMoves={handleDragReschedule}` and `onMoveParallelTask={handleMoveParallelTask}` alongside the neighbouring props (the view calls them with `(projectId, ...)`). Match the exact JSX prop style at that site.

- [ ] **Step 6: Run tests**

Run: `node tools/test-gantt-drag.mjs` → PASS (5 checks). Run: `node tools/test-preparation-milestones.mjs` and `node tools/test-model-phase-task-plan.mjs` → PASS (modal save path behavior preserved).

---

### Task 3: Part3 gesture — pointer drag on bars

**Files:**
- Modify: `Part3_ViewsA.html` (`BuildTimelineGanttView` props 2409-2426, state near `dragInfoRef` 2435, bar wrapper/button 3375-3426, plus the intermediate forward site that passes `onReschedule` into the view ~1881)
- Test: `tools/test-gantt-drag.mjs` (append)

**Interfaces:**
- Consumes: `shiftScheduleBuildSpan(schedule, deltaDays)` and `stageMoveConflict(schedule, stageId)` (Part1); `taskRow.schedule` on line rows (Task 1); `onRescheduleMoves(projectId, moves)` and `onMoveParallelTask(projectId, taskId, startIso, endIso)` props (Task 2); `showToast` — thread it into the view from App (it is not currently a view prop) through the same sites that forward `onReschedule`.
- Produces: draggable line/summary/custom bars; click preserved below 4px movement.

- [ ] **Step 1: Append the failing Part3 checks**

Before the final summary line of `tools/test-gantt-drag.mjs`, add:

```js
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
  assert.ok(part3.includes("stageMoveConflict("), 'view does not validate drops');
  assert.ok(part3.includes('timeline.dragConflict'), 'refusal toast key unused');
  assert.ok(part3.includes('onMoveParallelTask('), 'custom drag does not save');
});
```

- [ ] **Step 2: Run it and verify it fails**

Run: `node tools/test-gantt-drag.mjs`
Expected: FAIL with `bar pointer-down handler missing`.

- [ ] **Step 3: Props + drag state**

- Add `onRescheduleMoves`, `onMoveParallelTask`, `showToast` to the `BuildTimelineGanttView` destructured props (after `onReschedule`, line 2416), and forward them at every site that forwards `onReschedule`/`onReorderParallelTask` into the view (find with grep `onReschedule={onReschedule}` in Part3; App passes `showToast` from its own scope at the render site).
- Near `dragInfoRef` (line 2435) add:

```js
const barDragRef = useRef(null); // { rowId, pointerId, startX, moved }
const [barDragOffset, setBarDragOffset] = useState(null); // { rowId, offsetPx }
const suppressBarClickRef = useRef(false);
```

- [ ] **Step 4: Drag handlers + drop logic**

Inside the view (near the existing grip handlers ~3116), add:

```js
const isDraggableBar = (row) =>
  row.kind === 'line' || row.kind === 'summary' || row.kind === 'custom';

const handleBarPointerDown = (row) => (e) => {
  if (e.button !== 0 || !isDraggableBar(row)) return;
  barDragRef.current = { rowId: row.id, pointerId: e.pointerId, startX: e.clientX, moved: false };
  e.currentTarget.setPointerCapture(e.pointerId);
};

const handleBarPointerMove = (e) => {
  const drag = barDragRef.current;
  if (!drag || drag.pointerId !== e.pointerId) return;
  const dx = e.clientX - drag.startX;
  if (!drag.moved && Math.abs(dx) < 4) return;
  drag.moved = true;
  setBarDragOffset({ rowId: drag.rowId, offsetPx: dx });
};

const finishBarDrag = (row) => (e) => {
  const drag = barDragRef.current;
  barDragRef.current = null;
  setBarDragOffset(null);
  if (!drag || drag.pointerId !== e.pointerId) return;
  const dx = e.clientX - drag.startX;
  if (!drag.moved) return;
  suppressBarClickRef.current = true;
  const deltaDays = Math.round(dx / dayWidthPx);
  if (deltaDays === 0) return;
  if (row.kind === 'custom') {
    onMoveParallelTask?.(project.id, row.customId, addDaysIso(row.startIso, deltaDays), addDaysIso(row.endIso, deltaDays));
    return;
  }
  const items =
    row.kind === 'summary'
      ? row.buildItems.map((item) => ({ rowKeys: item.rowKeys || [item.primaryLineKey], schedule: item.schedule }))
      : [{ rowKeys: row.rowKeys, schedule: row.schedule }];
  const moves = items.map((item) => ({
    rowKeys: item.rowKeys,
    schedule: shiftScheduleBuildSpan(item.schedule, deltaDays)
  }));
  if (moves.some((m) => stageMoveConflict(m.schedule, 'mbo'))) {
    showToast?.(tr('timeline.dragConflict'), 'warning');
    return;
  }
  onRescheduleMoves?.(project.id, moves);
};
```

`project` must be the row's owning project in scope at the bar render (it already is — the bar's `onClick` uses `project.id`). `handleBarPointerCancel` = same finish function but never saves: pass a flag or a separate handler that clears refs/state when `moved` is false-or-true without saving:

```js
const handleBarPointerCancel = (e) => {
  if (barDragRef.current?.pointerId === e.pointerId) {
    if (barDragRef.current.moved) suppressBarClickRef.current = true;
    barDragRef.current = null;
    setBarDragOffset(null);
  }
};
```

- [ ] **Step 5: Attach handlers to the bar wrapper/button (Part3:3375-3381)**

- Wrapper div `style`: add the live offset when this row is being dragged:

```jsx
style={{
  left: `${leftPx}px`,
  ...(barDragOffset?.rowId === taskRow.id
    ? { transform: `translateX(${barDragOffset.offsetPx}px)`, zIndex: 30 }
    : {})
}}
```

- Button: add (only meaningful when `isDraggableBar(taskRow)`, harmless otherwise since handlers early-return):

```jsx
onPointerDown={handleBarPointerDown(taskRow)}
onPointerMove={handleBarPointerMove}
onPointerUp={finishBarDrag(taskRow)}
onPointerCancel={handleBarPointerCancel}
```

- Button `onClick`: prepend the suppression guard:

```jsx
onClick={() => {
  if (suppressBarClickRef.current) {
    suppressBarClickRef.current = false;
    return;
  }
  taskRow.gateId && onOpenGate(project.id, taskRow.gateId, driverLineKey);
}}
```

- Button `className`: append `${isDraggableBar(taskRow) ? 'cursor-grab active:cursor-grabbing' : ''}`.

- [ ] **Step 6: Run tests**

Run: `node tools/test-gantt-drag.mjs` → PASS (7 checks). Run: `node tools/test-timeline-msproject-style.mjs` and `node tools/test-gantt-working-days.mjs` → PASS.

---

### Task 4: Build, preview, browser verification, commit

**Files:**
- Generated: `Bundle.html`, `LocalPreview.html` (and `Styles.html` only if `npm run build` changes it)
- Test: existing suites (no new file)

**Interfaces:**
- Consumes: Tasks 1-3.
- Produces: committed feature on `task/gantt-drag`.

- [ ] **Step 1: Build → preview → test**

Run: `npm run build`, then `npm run preview`, then `npm test`.
Expected: all suites pass (69 test files; check count grows by the new file).

- [ ] **Step 2: Serve the worktree preview and verify in the browser**

Run (background, timeout ≥ 900000): `python -m http.server 8773 --bind 127.0.0.1` in the worktree. Open `http://127.0.0.1:8773/LocalPreview.html` → Build Timeline. Verify, in order:

1. Drag a line bar ~2 days right: tooltip dates and duration (duration unchanged), bar stays shifted after full reload.
2. Drag a line bar left into the BBR date: refused — bar unchanged, `timeline.dragConflict` toast appears (check in EN; spot-check TH or JP via language switch if cheap).
3. Drag a summary bar: every line in that build shifts by the same days.
4. Drag a custom parallel task: its dates shift and persist after reload.
5. Plain click (no drag) on a draggable bar still opens the gate dialog; a real drag does not open it.
6. At month zoom, a tiny 1-2px wiggle does not save anything (click still works, dates unchanged).

Stop the server and close the tab afterwards.

- [ ] **Step 3: Commit**

```bash
git add Part1_Data.html Part2_App.html Part3_ViewsA.html Bundle.html LocalPreview.html tools/test-gantt-drag.mjs docs/superpowers/specs/2026-12-12-gantt-drag-design.md docs/superpowers/plans/2026-12-12-gantt-drag.md
git commit -m "feat: drag Gantt stage bars to shift dates"
```

(Add `Styles.html` only if `git status` shows it modified. Precise adds only — never `git add -A`.)
