# Gantt outline: insert tasks, drag reorder, collapse, frozen ID+Task — Design

Date: 2026-12-12 · Build: @117 (worktree `gantt-outline`, branch `task/gantt-outline`)

User requests (verbatim): "Gantt, Can add main task or subtasks between row and
collapsibility"; "Tasks row can move up/down or change sequence by mouse
action"; legend diamond "change to small dot or other symbol"; outline "Task"
header: "Freeze only ID and task column".

## Intent
Make the Model × phase task plan (@115) editable like a real outline: insert
tasks between rows, nest subtasks, fold branches, and drag custom rows to a new
sequence — while the standard derived rows keep their computed order/dates.

## Decisions (assistant calls, correctable)
- Add task below / Add subtask appear on row hover (right side of the task
  cell). Subtask = true child (depth = parent + 1) under any row, inserted
  after the parent's last existing child.
- Drag reorder: grip handle in the frozen gutter, **custom rows only**;
  standard rows are derived from line schedules and keep fixed sequence.
  Position persists as `afterId` (anchor row id; `''` = top) in the existing
  `parallelTasks` slice; `parentId` kept on reorder.
- Collapse: triangle on any row with children folds its subtree (view state,
  not persisted). Program fold unchanged.
- Freeze: only drag+ID+Task stay sticky (`w-[280px]`); Duration/Start/Finish/
  %/Edit (`w-[200px]`) scroll with the canvas.
- Legend: diamonds become small round dots; canvas milestone diamonds stay.

## Persistence
`parallelTasks[projectId]` items gain optional `parentId` / `afterId`
(undefined = appended at end, @115 behaviour). No Code.js change (slice exists).

## Tests
Extend `test-model-phase-task-plan` (parent/after placement, depth, reorder),
`test-timeline-msproject-style` (frozen grid, dots, drag/collapse/add strings,
new i18n keys ×3 langs). Release ritual: build → preview → suite → browser
verify → merge → deploy @117 in place → deployment.md → session end.
