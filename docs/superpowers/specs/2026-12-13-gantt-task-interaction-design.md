# Gantt task interaction design

**Date:** 2026-12-13 · **Branch:** `task/gantt-weekday-header` · **Status:** awaiting approval

## Intent

Make the Build Timeline Gantt a working surface for schedule upkeep instead of a
display with hidden doors: task bars and milestones can be dragged to move in
time, clicking a bar or milestone opens one task modal for schedule, assignee,
status, progress and predecessor setup, and stored predecessors are drawn as
connection lines. The Days-scale column header also gains weekday letters and
working-day/holiday markers, and the column header row freezes while the chart
scrolls vertically.

## Goals

- Days header cell: day number on top; below it the weekday letter (`M T W T F S S`)
  plus a marker — `w` for a working day, `h` for a Master-Calendar holiday.
  Plain weekend days show the weekday letter only. Tooltip gives the full date
  (and holiday name when one exists).
- The Gantt board scrolls vertically inside a bounded pane so the column header
  row (and the frozen outline column) stay put, at every zoom level.
- Bars keep their existing drag-to-move; milestones become draggable the same way.
- Clicking a bar or milestone opens a single task modal covering every row kind
  (line, summary, custom, milestone): schedule dates, assignee (defaults to the
  project PL), status, progress %, and predecessor ("predecessor task") setup.
  The modal replaces the current bar-click behaviour (opening gate sign-off);
  gate sign-off stays reachable from the Gates view as today.
- A stored predecessor draws a connection line from the predecessor bar's finish
  to the successor bar's start. Overlapping schedules only warn (toast + row
  badge); nothing is blocked.

## Non-goals

- No schedule enforcement: dependencies never block a save or a drag.
- No lag types or multiple predecessors per row — one finish-to-start predecessor.
- Gate sign-off modal, subtasks editor, and parallel-task reorder flows unchanged
  apart from routing (see below).
- No deployment as part of this work; merge/deploy need separate approval.

## Current state (recon)

- Part3 `BuildTimelineGanttView`: zooms `month|week|day` (`dayWidthPx` 5/14/28);
  `calendarTicks.days` built in a `useMemo` (`[timelineBounds]`) with
  `{iso, idx, dayNum, isWeekend}`; Days header cell (~2913) renders only the day
  number at `h-6`; `holidayMap = holidayTypeMap(holidays)` (~2477) already drives
  non-working shading via `isWorkingDayIso` (Part1:4166 — calendar exception wins,
  else Mon–Fri).
- The header block is already `sticky top-0` with a `sticky left-0` outline corner,
  but the scroll container is `overflow-x-auto` with unbounded height, so the page
  scrolls and sticky never engages.
- Bars for `line`/`summary`/`custom` rows already drag (`isDraggableBar` ~2998,
  pointer handlers, 4px threshold, `finishBarDrag` shifts by rounded days) into
  `onMoveParallelTask` (custom) or `shiftScheduleBuildSpan` + stage-move guard →
  `onRescheduleMoves`. Non-drag bar click opens gate sign-off
  (`onOpenGate(project.id, taskRow.gateId, driverLineKey)` ~3483); milestones are
  click-only buttons doing the same, with no drag.
- `EditScheduleModal` (Part4:3872) already edits one row's dates
  (`prepStart`, `bbr`, `brrEnd`, `mboStart/End`, `mainStart/End`, `oqcStart/End`, …),
  opened by the row pencil button, saved via `handleSaveScheduleOverride`
  (Part2:2857) → `applyScheduleMoves` → `scheduleOverrides` state (Part2:861),
  keyed `${projectId}::${lineKey}`, pruned on project delete
  (`pruneProjectFromWorkspace`, Part1:10703).
- Progress on bars is derived today (Part3 ~3137–3160): custom rows from subtask
  done flags, line rows via `ganttLineProgressPct`, stage rows via
  `stageGateProgressPct`. Dependency arrows in the overlay are derived from the
  stage chain (`taskDependencyLinks`, Part1); no per-row predecessor is stored.
- PL owner candidates on a project: `leader`, then `owner`, then `pm`
  (fallback chain seen at Part1:3616); `PRODUCT_FAMILY_OWNERS` carries `{pl, pe}`.

## Approaches considered

1. **One task modal + one meta map (chosen).** Extend the existing schedule
   modal into a task modal for all row kinds; store assignee/status/progress/
   predecessor in a new `ganttTaskMeta` workspace map beside `scheduleOverrides`.
   Reuses the proven save path, drag core, and prune pattern. Cost: new
   persistence surface (client + Code.js mirror) and derived-vs-manual progress
   precedence to pin down.
2. **Separate small popovers per concern** (dates popover, assignee menu,
   dependency picker). Less code per piece, but four disconnected editors and
   inconsistent save behaviour; rejected.
3. **Fold everything into subtasks.** Subtasks already carry owner/status, but
   they belong to custom rows only; line/summary/milestone rows have no subtasks.
   Rejected.

## Design

### 1. Days column header (Part3, `calendarTicks` + header cell)

- Each day tick gains `weekday` (0–6 from `parseIsoDate(iso).getUTCDay()`),
  `isWorking` and `isHoliday`, computed once in the existing `useMemo` (it must
  also depend on `holidays` now) using the existing `isWorkingDayIso` +
  `holidayTypeMap` helpers. Marker rule: holiday entry → `h`; otherwise working
  day → `w`; plain weekend → no marker. (A marked-working Saturday shows `S w`.)
- Days header cell becomes two lines: day number (existing style) over
  `{letter}{marker}` (marker omitted when none), letters `M T W T F S S` in
  English in every UI language. Header row height grows from `h-6` to fit two
  lines; month/week zooms unchanged. Cell `title` tooltip: full ISO date, plus
  holiday name when the calendar entry has one (lookup by iso in the holidays
  list; name may be absent → date only).

### 2. Frozen header row (Part3 board container)

- The board scroll container becomes a bounded dual-scroll pane:
  `overflow-auto` + `max-h-[70vh]` (precedent at Part3 ~2114). The existing
  `sticky top-0` header and `sticky left-0` outline corner then engage at all
  zooms. Raise header stacking above row cells (rows use `z-10`); day-row
  background becomes solid so bars don't show through the frozen header while
  scrolling. Trade-off accepted: wheel over the Gantt scrolls the pane, not the
  page.

### 3. Task meta storage (Part1 helpers + Part2 state + Code.js mirror)

- New workspace map `ganttTaskMeta`, keyed `${projectId}::${rowKey}` — the same
  key shape as `scheduleOverrides` — holding per-row fields, each optional:
  `{ assignee, status, progressPct, predecessorKey }`.
  - `assignee` + `assigneeId`: both stored, mirroring task rows; resolved via
    existing `teamMemberForOwner` (Part1:1572). Default when first opened =
    project PL via the existing chain `owner` → `leader` → `pm` (Part1:3617),
    then the product family's PL (`PRODUCT_FAMILY_OWNERS.pl`) if none resolves.
    An unresolvable default is shown as a raw-text option; clearing the select
    unsets the assignee.
  - `status`: exactly `TASK_STATUS_OPTIONS` (`To Do`, `In Progress`, `Blocked`,
    `Done`; Part1). Independent of progress — `Done` does not force 100%.
  - `progressPct`: 0–100. When set, it **overrides** derived gate progress on the
    bar fill and outline % (user decision); unset → derived value as today.
  - `predecessorKey`: rowKey of a sibling row in the same project, or absent.
- Helpers (Part1, beside the schedule helpers): normalize/validate meta like
  `normalizeHolidays`; a getter returning `{}` for missing rows; prune entry in
  `pruneProjectFromWorkspace` next to the `scheduleOverrides` prune; a
  `metaPredecessorViolation(meta, rows)`-style check returning the offending
  pair for the warn toast/badge (successor start < predecessor finish).
- Part2 mirrors the `scheduleOverrides` lifecycle exactly: load from workspace
  payload, save through the same save path, Code.js server-side normalize/validate
  mirror (following the existing mirror pattern), cleared with its project.

### 4. Task modal (extends `EditScheduleModal`, Part4; wired in Part2)

- One modal for line, summary, custom and milestone rows. Opening it replaces
  the pencil button's dates-only modal for line/summary rows and the gate
  sign-off link for bar/milestone clicks. Gate sign-off remains available from
  the Gates view (unchanged).
- Sections: **Schedule** (existing date fields, unchanged semantics and save
  path); **Assignee** (roster select, prefilled with the PL default);
  **Status & progress** (status select + progress % input; saving progress sets
  the override, clearing the input removes it and restores derived progress);
  **Predecessor** (select listing sibling rows of the same project by label,
  plus "None"; self-selection prevented); for custom rows the existing
  **Subtasks** open button and **Remove** action move into the modal footer.
- Save writes dates via `applyScheduleMoves` exactly as today and meta via the
  new map in the same user action; if the saved predecessor now overlaps, the
  warn toast fires ("starts before its predecessor finishes") but the save stands.
- New UI strings go through `tr()` with keys added to every language dictionary
  in Part1 (English labels are not acceptable for the new sections).

### 5. Dragging (Part3)

- Bars: unchanged drag behaviour (line/summary/custom), except that a completed
  drag also re-checks the moved row's predecessor overlap and warns (user
  decision: warn-only). Click-vs-drag suppression (`suppressBarClickRef`) stays.
- Milestones: gain the same pointer handlers. Dropping a milestone moves **its
  driving schedule date** (the field its `milestoneIso` derives from, e.g.
  `bbr`) by the dragged whole days through the same `onRescheduleMoves` path;
  other dates in the span are untouched. A non-drag click opens the task modal.

### 6. Connection lines (Part3 arrows overlay)

- For each row with a stored `predecessorKey` whose predecessor row is visible,
  draw an elbow connector in the existing dependency overlay: from the
  predecessor bar's finish edge to the successor bar's start edge (horizontal —
  down/up lane — horizontal), in a distinct neutral colour, behind bars.
- The existing derived stage-chain arrows (`taskDependencyLinks`) remain as-is;
  stored-predecessor lines use a different colour so the two are distinguishable
  at a glance. Violating links (successor starts before predecessor finishes)
  render in the warning colour and the successor row shows the warn badge.

## Builder-check resolutions (2026-12-13)

A fresh-eyes builder pass raised eight questions; resolved as follows (items
marked "call" are the builder's calls for approval, the rest follow existing
code behaviour):

1. **Row identity = `row.id`.** Meta key is `${project.id}::${row.id}` — the
   identity the connector overlay already indexes by. (The "same shape" note
   referred to the `project::key` string shape, not line keys.) Build-matrix
   edits that renumber `row.id` orphan their meta; orphaned keys are skipped at
   render. *Call.*
2. **Modal/drag scope = line, summary, custom, milestone** — the kinds that
   today have a pencil edit or a gate click. `phase`/`task`/`shipment` rows
   keep current behaviour (shipment's inner gate buttons still open gates with
   stopPropagation). Summary rows keep editing `buildItems[0]`'s schedule,
   exactly as today's pencil does. *Call.*
3. **Milestone drag shifts the driving field on every contributing line** by
   the dragged Δ (BBR/BRR: `bbr`/`brrEnd`; OK2S: `ok2sEnd`, falling back to
   `oqcEnd` when the date is derived as `oqcEnd + 1`), so the aggregate moves
   by exactly Δ. Applied through the same `onRescheduleMoves` path and the
   existing stage-move guard can still refuse with its toast, as with bars.
   *Call.*
4. **Predecessor eligibility:** any other row in the same project except the
   row itself and its ancestors/descendants; milestones may be predecessors
   (finish = milestone date). Start/finish per row = its rendered
   `startIso`/`endIso`. Violation is strict overlap:
   `successorStart < predecessorFinish`. Warn scope: saving/moving a row
   checks its incoming link and links of rows depending on it (one toast);
   row badges are computed at render from each row's incoming link. *Call.*
5. **Manual progress overrides every derived source for that row only**
   (subtask- or gate-derived); parent/summary rollups are unaffected. An
   entered `0` is a stored 0%; clearing the input removes the override. *Call.*
6. **Assignee** stores both id and name; defaults per §3. Off-roster text is
   kept and shown raw rather than rejected. *Call.*
7. **Status** is exactly `TASK_STATUS_OPTIONS`; no Done↔100% coupling.
   (Corrects §3's earlier wording; follows existing code.)
8. **Cycles are kept** (lines draw; overlap warnings may fire). Deleting a
   custom row also deletes its meta and clears successors' `predecessorKey`
   in the same handler; other dangling keys are skipped at render. Normalize
   drops self-references. *Call.*

## Testing

- TDD throughout (red first), existing guard-test style (`tools/*.mjs` source
  assertions + extracted-helper unit checks):
  - `test-gantt-working-days.mjs`: day ticks carry weekday/marker data; header
    cell renders letter + `w`/`h`; holiday name tooltip wiring.
  - `test-gantt-drag.mjs`: milestone drag moves only the driving date; bar drag
    still routes through `onRescheduleMoves`; click (no drag) opens the task
    modal target, not `onOpenGate`.
  - New `test-gantt-task-meta.mjs`: meta normalize (bad status/% clamp/predecessor
    self-reference dropped), manual-progress-over-derived precedence, prune on
    project delete, violation detection, Code.js mirror presence; header freeze
    wiring (`overflow-auto` bounded pane + sticky classes).
- `npm run build` → `npm run preview` → `npm test` all green before commit;
  commit on `task/gantt-weekday-header` with explicitly staged files.

## Open (builder's calls, flagged for approval)

- Milestone drag moves the driving date only, not the whole span.
- Connector colour distinct from stage-chain arrows; warning colour on violations.
- Assignee shown as small label at the bar's right end when set; status shown in
  the outline cell when set manually.

## Follow-up note (2026-12-14)

Custom rows carry no `subtaskStage` of their own, so a modal Subtasks button
could only open a parent task's stage checklist — the wrong checklist, removed
during implementation. Decision: the task modal has **no Subtasks button for
custom rows**; the footer stays Remove-only. The guard test (no
`onOpenSubtasks` in the modal) stands. See
`2026-12-14-gantt-review-followups-design.md` §5.
