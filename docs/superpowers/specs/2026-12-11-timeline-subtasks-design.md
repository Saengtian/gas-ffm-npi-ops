# Timeline stage subtasks (checklists) — design

Date: 2026-12-11 · Status: approved approach ("proceed with the best"), building

## Intent

Main Gantt tasks (Preparation, MBO, Main, OQC) currently show only dates. The
team works through a standard set of subtasks inside each main task — e.g.
inside Preparation: "Release Build matrix" (Customer), "Release production
requirement and build schedule" (PL Factory), "Release DFM/DWG/BOM" (PM MTCE),
"Sample Request sheet" (PL), "Materials order and delivery for each part"
(PCMC). The Timeline should carry those subtasks as a tracked checklist so
progress inside a stage is visible without leaving the chart.

## Decisions (user-confirmed)

- **Scope: once per program.** One checklist per program per stage, ticked
  once, shown identically on every line row of that program. (Not per line —
  24 rows would mean 24× ticking the same items.)
- **Behaviour: tracked checklist.** Items are tickable done/not-yet, each
  carries an owner role, state persists in the workspace sheet store via the
  normal autosave, and "Add more" adds custom items per program.
- **Rendering: progress chip + panel (approach B).** Each stage bar shows a
  `✓ done/total` chip. Clicking the chip opens a checklist panel; clicking
  the bar itself still opens the gate sign-off, unchanged. Chosen over
  expandable sub-rows (breaks the fixed-height Gantt lane math) and over
  inline bands under program headers (distorts chart layout, misclick-prone).
- **Equipment preparation: panel section, not a dated stage (v1).** The
  equipment workstream (design concept → SAT/OK2Use) appears as its own
  checklist section inside the Preparation panel, shown only when the
  program's "has equipment preparation" toggle is on. No new Gantt stage, no
  schedule dates. A dated stage can be added later if needed.

## Data model

New persisted slice `stageSubtasks` (added to `PERSISTED_SLICES` in `Code.js`
and to the client payload/hydration/autosave in `Part2_App.html`):

- Flat map, key `${projectId}::${stageId}` (same shape as `scheduleOverrides`),
  value = array of items `{ id, title, owner, done }`.
- `stageId` is a Gantt stage id (`prep`, `mbo`, `main`, `oqc`) or `equipment`
  for the equipment section.
- Templates live in `Part1_Data.html` as `STAGE_SUBTASK_TEMPLATES`:
  - `prep`: the five items above, with the owners the user named.
  - `equipment`: Design concept and review · DFM review · Issue AOE until
    approval · Equipment making until delivery · Setup and debug ·
    SAT / OK2Use. Owners were not specified by the user; v1 leaves them blank
    (panel shows no owner) rather than inventing assignments.
  - `mbo` / `main` / `oqc`: no template yet (empty). "Add more" fills them;
    once a program stores items for a stage, the chip appears for it.
- Seeding: `stageSubtaskListFor(map, projectId, stageId)` returns the stored
  array, or a fresh copy of the template when nothing is stored. The panel
  displays that value; the first mutation (tick/add/remove) stores the whole
  array, so deletions of template items persist. New programs therefore get
  the standard lists automatically.
- Equipment toggle: the equipment entry's existence *is* the toggle. Turning
  it off removes the entry (ticks are lost; turning it back on reseeds the
  template). Turning it on seeds the equipment template.
- Custom item ids are client-generated (`custom-…`); template ids are stable
  strings (`prep-1`…, `equipment-1`…).

## UI

- **Chip** on stage bars (`Part3_ViewsA.html`): `✓ {done}/{total}` rendered at
  the bar's right end, shown when the stage has a stored entry or is `prep`
  (prep starts from its template). Clicking the chip stops propagation and
  opens the panel; the bar click and drag behaviour are unchanged. The chip
  is a span inside the bar button with its own click handler.
- **Panel** (`StageSubtasksPanel` in `Part4_ViewsB.html`, opened from
  `Part2_App.html` state): heading = stage label + program model + progress
  (`{done} of {total} done`). Sections: the clicked stage's checklist (tick
  box, title, owner role, remove ×), an "Add more" row (title + owner inputs
  + Add button). When the clicked stage is Preparation, a second section
  follows: the equipment-applies toggle, and when on, the equipment checklist
  with the same tick/add/remove controls.
- **i18n:** panel chrome uses `timeline.subtasks.*` keys in en/th/ja. Item
  titles and owners are data (supplied wording), shown as stored.
- Ticks are **standalone**: they drive the chip count only. They do not feed
  gate criteria or sign-off (dossiers are per line; checklists per program),
  and deleting a line/program does not strand signatures because of them.

## Touchpoints

| File | Change |
|---|---|
| `Part1_Data.html` | `STAGE_SUBTASK_TEMPLATES`, `stageSubtaskListFor`, `stageSubtaskProgress`, `timeline.subtasks.*` i18n keys (en/th/ja) |
| `Part2_App.html` | `stageSubtasks` state, hydration, payload, autosave dep; tick/add/remove/toggle handlers; panel open state; render panel; pass `stageSubtasks` + `onOpenSubtasks` to the Gantt view |
| `Part3_ViewsA.html` | chip on stage bars |
| `Part4_ViewsB.html` | `StageSubtasksPanel` modal |
| `Code.js` | `'stageSubtasks'` added to `PERSISTED_SLICES` |
| `tools/test-stage-subtasks.mjs` | template/helper/wiring checks (extraction style of the other tests) |

## Non-goals (v1)

- No dated Equipment preparation stage on the Gantt; no schedule fields, no
  realign rules for subtasks.
- No gate-dossier linkage and no blocking of sign-off by unticked items.
- No per-line variants, no due dates/reminders on items.
- Template/custom item text is not editable in place; remove and re-add.

## Builder calls (made here, correctable)

- Equipment template owners left blank (unspecified), instead of guessed roles.
- Equipment toggle-off discards that program's equipment ticks (entry removed).
- Chips render for `prep` always and for other stages once the program has
  stored items there, keeping bars quiet until a stage gets a checklist.
