# Gantt Outline Implementation Plan (@117)

**Goal:** Insert task/subtask between rows, drag-reorder custom rows, collapse branches, freeze only ID+Task, legend dots — in worktree `GAS_FFM_CLONE_gantt-outline`.

## Global Constraints
- Deploy only in place on pinned deployment; version @117.
- New tr() keys in en/th/ja. Precise git adds only.

### Task 1: Part1 helper merge (parentId/afterId) + tests
- [ ] Rewrite `pushCustom` in `buildModelPhaseTaskPlan` as anchor insertion; custom rows carry `parentId`, depth from parent.
- [ ] Extend `tools/test-model-phase-task-plan.mjs`: subtask under 1st Build lands after stations at depth 1; afterId=BBR row inserts between BBR/BRR; reorder via changed afterId changes position.

### Task 2: Part2 handlers + props; Icons.html GripVertical
- [ ] `handleAddParallelTask` passes parentId/afterId; add `handleReorderParallelTask(projectId, taskId, afterId)`; pass through ProjectsMatrixView.
- [ ] Add `GripVertical` icon const.

### Task 3: i18n keys
- [ ] `timeline.tasks.addBelow/addSubtask/move/collapse/expand` en/th/ja.

### Task 4: Part3 rendering
- [ ] Frozen/meta split (header, program header, rows, add form); `TIMELINE_FROZEN_GRID`/`TIMELINE_META_GRID`; board minWidth 480.
- [ ] Hover add buttons + inline insert editor; collapse triangles + filtering; grip drag (pointer capture) for custom rows; `data-task-row-id` on rows.
- [ ] Legend diamonds → dots (`w-2.5 h-2.5 rotate-45` → `w-2 h-2 rounded-full`).

### Task 5: Tests + release
- [ ] Update `test-timeline-msproject-style` (frozen grid/no 400px pane, dots, drag/collapse strings, i18n list).
- [ ] build → preview → suite (61 files) → browser verify → commit → merge → deploy @117 → deployment.md → push → session end.
