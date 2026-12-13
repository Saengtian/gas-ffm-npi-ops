# Gantt bar drag — move stage bars by dragging

**Date:** 2026-12-12 · **Status:** approved (short design, user picked options below)
**Worktree/branch:** `task/gantt-drag`

## Intent

Gantt bars in Build Timeline are click-only today. Let users **drag a bar
left/right to shift its dates** (start and end together, duration unchanged),
saved on drop — the gesture the user asked for on the "Sample Request sheet"
bar. The derived prep-subtask bars have no stored dates, so they stay
click-only; the draggable bars are the ones backed by real schedule data.

## Decisions (user-approved)

- **Draggable rows:** `line` and `summary` stage bars (backed by per-line
  schedules in `scheduleOverrides`) and `custom` parallel tasks (stored
  `startIso`/`endIso`). NOT `task` rows (derived prep-window slices), NOT
  `milestone` diamonds, NOT `shipment` rows.
- **Summary drag moves ALL lines together** (user's pick): every build item in
  the summary shifts by the same delta; each is validated; the whole drop is
  refused if any line conflicts. (The pencil-edit button's first-item-only
  precedent does not apply here.)
- **No edge-resize, no row reassignment.** Horizontal move only.

## How it works

### Shift rule

Dragging shifts the **build-span fields** of each affected line's schedule by
`deltaDays`: `mboStart, mboEnd, mainStart, mainEnd, oqcStart, oqcEnd, ok2sEnd,
etd, mih, pbr` (only fields present/non-empty). `prepStart`, `bbr`, `brrEnd`
stay anchored, so the prep window and BBR/BRR milestones don't move.

New pure helper in `Part1_Data.html` next to `stageMoveConflict`:
`shiftScheduleBuildSpan(schedule, deltaDays)` → new schedule object.

`buildModelPhaseTaskPlan` line rows gain `schedule: item.schedule` (Part1,
additive) so the view has the line's dates to shift. Summary rows already
carry `buildItems` (each with `schedule` + `rowKeys`).

### Validation

On drop, each shifted schedule is checked with the existing
`stageMoveConflict(shifted, 'mbo')` (Part1:4309 — currently defined but
uncalled). Because prep dates don't shift, this has teeth: dragging left so
`mboStart` lands on/before `bbr` conflicts (`before-previous`) and is refused.
Any conflict → bar snaps back, toast `timeline.dragConflict` (new key,
EN/TH/JP). No save happens in that case.

### Save path

Existing `onReschedule` prop already wires view → `handleSaveScheduleOverride`
(Part2:5549) but was never invoked by the view. Summary drag needs several
(rowKeys, schedule) moves saved atomically with one toast, so:

- Generalize `handleSaveScheduleOverride`'s body into
  `applyScheduleMoves(projectId, moves)` (moves = `[{ rowKeys, schedule }]`),
  preserving exact behavior and messages: per-key override write/drop,
  `fatpMih` follow when `mih` changed, "already matched" no-op toast,
  moved/cleared summary toast.
- `handleSaveScheduleOverride(projectId, rowKeys, scheduleForm)` becomes a
  one-move wrapper — the schedule-edit modal path is unchanged.
- New handler `handleDragReschedule = applyScheduleMoves`, passed to the view
  as `onRescheduleMoves(moves)` alongside the existing `onReschedule`.

Custom tasks: new `handleMoveParallelTask(projectId, taskId, startIso, endIso)`
beside add/remove/reorder (Part2 ~2738-2765), passed as `onMoveParallelTask`.
No conflict validation for customs (free-floating by design).

### Gesture (Part3 `BuildTimelineGanttView`)

Mirror the existing custom-row grip drag pattern (pointer capture,
`dragInfoRef` at ~2434):

- `onPointerDown` on draggable bar buttons: record `{ rowId, startX }`,
  `setPointerCapture`. Movement < 4px = click (gate opens as today).
- `onPointerMove`: once past threshold, set drag state `{ rowId, offsetPx }`;
  the bar wrapper `div` (Part3:3375) gets `transform: translateX(offsetPx)`
  and a raised z-index while dragging.
- `onPointerUp`/`onPointerCancel`: `deltaDays = Math.round(dx / dayWidthPx)`
  (zoom-aware: 5/14/28px). If `deltaDays !== 0`, build moves, validate, save.
  A `suppressClickRef` stops the trailing click from opening the gate after a
  real drag.
- Draggable bars get `cursor-grab active:cursor-grabbing`.

## Constraints

- Every new user-visible string via `tr()`/`t()` in EN/TH/JP (Part1 dicts).
  Exactly one new key: `timeline.dragConflict`.
- No new persisted shape, no `Code.js` change; `scheduleOverrides` slice
  unchanged. Refactor of `handleSaveScheduleOverride` must keep its current
  behavior byte-equivalent for the modal path (guarded by existing suites).
- Precise git adds in this worktree only; build → preview → test after source
  changes; generated artifacts (`Bundle.html`, `LocalPreview.html`,
  `Styles.html` if changed) committed with sources.
- Deploy only if the user asks (would be @124 or later, on the pinned
  deployment per `docs/deployment.md`).

## Verification

- New guard test `tools/test-gantt-drag.mjs` (string-presence style of the
  neighbouring timeline tests): shift helper + build-span fields,
  `stageMoveConflict` called on drop, batch saver + wrapper, pointer
  handlers/threshold/transform, custom move handler, `timeline.dragConflict`
  present in all three dictionaries, line rows carry `schedule`.
- `npm run build`, `npm run preview`, `npm test` all pass.
- Browser (worktree LocalPreview): drag a line bar +2 days → tooltip dates and
  left-column dates shift, duration unchanged, still shifted after reload;
  drag left into BBR → refused with toast, bar unchanged; summary drag shifts
  every line; custom task drag shifts its dates; plain click still opens the
  gate dialog.
