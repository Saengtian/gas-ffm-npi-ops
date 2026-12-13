# Plan - Subtasks chip becomes a hover icon

1. `Part3_ViewsA.html`, Gantt row map: replace the inline chip condition with
   `const stageSubtaskTarget = ...` (stage id when the row has a checklist, else
   `null`); delete the chip button.
2. Render the cluster when `onAddParallelTask || stageSubtaskTarget`; inside it a
   `ClipboardCheck` icon button (title/aria `tr('timeline.subtasks')`) calling
   `onOpenSubtasks(project.id, stageSubtaskTarget)`, then the existing two
   buttons wrapped in a fragment under `onAddParallelTask`.
3. `Part1_Data.html`: append the checklist clause to `timeline.footer.help` in
   EN, TH and JA.
4. `tools/test-stage-subtasks.mjs`: replace the chip check with (a) the hover
   icon source check, (b) a guard that no `timeline.subtasks` chip text renders
   in the row label; keep every other check.
5. `npm run build`, `npm run preview`, `npm test`; browser check in EN and one
   translated language: no chip, hover icon present, panel opens, progress fill
   unchanged.
6. Commit source + rebuilt Bundle/LocalPreview + docs together.
