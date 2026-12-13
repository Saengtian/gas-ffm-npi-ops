# Subtasks chip becomes a hover icon

## Intent

The Gantt row label carries a grey **Subtasks** chip on every Preparation-derived
row (Release Build matrix, Sample Request sheet, ...) and on the Equipment row.
The user asked for it to be removed: it repeats on many rows and crowds the label
next to the config chips.

The chip is the only entry point to the per-stage checklist (`StageSubtasksPanel`),
and those checklists drive the progress fill of those same bars - deleting the
chip outright would strand the panel and freeze the bars at 0%. The user chose to
keep the feature reachable, so the chip moves into the row's hover cluster as an
icon.

## Goals

- No **Subtasks** chip in the row label.
- Hovering a row with a checklist shows a checklist icon beside the existing
  add-task (`+`) and add-subtask icons; clicking it opens the same panel.
- Progress fill, templates, storage, i18n and the panel itself are unchanged.

## Non-goals

- No change to `StageSubtasksPanel`, the `stageSubtasks` slice, or the templates.
- No new translation keys: the icon reuses `timeline.subtasks` for its tooltip
  and accessible name.
- The footer help sentence gains a short clause naming the checklist icon,
  because the visible affordance is gone (EN/TH/JA together).

## Approach

Rendered icon button inside the existing hover cluster (the same `group-hover`
span that holds the `+` and add-subtask buttons), using the existing
`ClipboardCheck` icon at `w-3 h-3` to match its neighbours.

The cluster previously rendered only when `onAddParallelTask` was supplied; it
now also renders when the row has a checklist, so the icon is never lost.

## Acceptance

- Row label shows no **Subtasks** text; bar progress percentages unchanged.
- Hover reveals the icon on Preparation rows and on the Equipment row; click
  opens the panel with the same stage.
- The icon is labelled for screen readers and keyboard reachable.
- `npm test` green, including a rewritten `test-stage-subtasks` check and a new
  guard that the chip does not return.
