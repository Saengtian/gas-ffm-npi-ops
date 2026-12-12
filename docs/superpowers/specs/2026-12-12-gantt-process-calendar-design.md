# Gantt process segments, dependency lines, master calendar, Add Project entry — Design

Date: 2026-12-12 · Release: @121 · Branch: `task/gantt-segments`

## Intent

The Build Timeline line rows today show one undifferentiated bar per line from
main-build start to data-summary finish, with the old fixed spacing
(main build 6 days, OQC 3 days, OK2S the day after OQC). The user asked for the
build process to read as its real steps on one dedicated row per
config × side, for the steps to carry real dependency direction lines, for a
master calendar so process durations count working days (weekends/holidays
stretch the chain), and for a visible way to add a project.

## Approved decisions (user, via question tool)

- **Re-space the dates** (not visual-only segmentation): the default schedule
  chain is rebuilt from the user's durations.
- **Both** dependency visuals: segment-flow chevrons inside line bars **and**
  finish→start arrows between rows.
- **Working days move dates**: the master calendar is authoritative for the
  process chain, not just display shading.
- **Visible Add Project entry**: a button opening the existing project form as
  a modal (the feature already exists on the Program Setup page).

## The process chain

Six segments per line, counted back from ETD in **working days**
(Mon–Fri default, exceptions from the master calendar):

| Segment | Duration |
|---|---|
| MBO | 1 working day |
| Main Build | 1 working day |
| 200% Inspection | 1 working day |
| OQC | 2 working days |
| Data summary | 1 working day |
| OK2S review & approval | 2 working days |

Under the old all-weekday spacing this is: OK2S review `etd−2..etd−1`,
Data summary `etd−3`, OQC `etd−5..etd−4`, 200% `etd−6`, Main `etd−7`,
MBO `etd−8` (inclusive walk-back, skipping non-working days).

New schedule fields on the line schedule object: `pct200Start/pct200End`,
`dataStart/dataEnd`, `ok2sStart/ok2sEnd` (plus the existing `mboStart/End`,
`mainStart/End`, `oqcStart/End`, `etd`, `mih`, `bbr`, `brrEnd/brrStart?`,
`prepStart`, `pbr`). The BBR/BRR offsets (−7d each from MBO start) and the
45-day prep lead and `pbr = etd+7` stay **calendar** days.

Saved per-line schedule overrides keep their dates; segments are derived
best-effort from them (200% carved from the main-build tail when the saved
main window is ≥2 days; OK2S-review segment only when it fits before ETD).

## Dependency lines

Pure helper `taskDependencyLinks(rows)` returns finish→start pairs for the
fixed chain: BBR→BRR→1st Build parent; each line row→its build's OK2S
milestone→that build's Shipment start; last build's Shipment end→PBR.
Part3 draws an SVG overlay per program lane: elbow path + arrowhead, drawn
only when the successor starts at or after the predecessor ends (−4px
tolerance, per the 2026-12-11 timeline spec), hidden when either row is
collapsed away. No editing, no predecessors column, no critical path.

## Master calendar

- New slice `holidays`: `[{id, date, name, type}]`, type `'holiday'|'working'`,
  persisted in the workspace payload (`holidays` key) and mirrored to a
  `Holidays` sheet tab (cols `[ID, Date, Name, Type]`), mirroring MasterSpecs.
- Edited in a new **Master Calendar** section on the Program Setup page
  (add date + name + type, delete rows). Seeded empty — weekends already off.
- `isWorkingDayIso(iso, holidays)`: calendar exception wins; else Mon–Fri.
- Gantt day columns shade on non-working days (weekend shading today becomes
  calendar-aware; a marked-working weekend day is unshaded).

## Add Project entry

`+ Add Project` buttons in the Projects view header and the Build Timeline
header open the existing `NewProjectForm` in a modal; submit reuses
`handleCreateProject`. The Program Setup page keeps its inline form.

## Non-goals

No drag-editing of dependencies, no predecessors column, no critical-path
computation, no change to gate sign-off flows, no migration of saved
schedule overrides.

## Approaches considered

- *Visual-only segmentation* (split the existing bar without moving dates) —
  rejected by user: durations must be real.
- *Calendar-day chain with holiday shading only* — rejected by user.
- *Row arrows only / chevrons only* — user chose both.
