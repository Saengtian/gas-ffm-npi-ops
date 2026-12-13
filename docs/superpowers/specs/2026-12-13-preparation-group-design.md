# Preparation group in the Build Timeline

Date: 2026-12-13

## Intent

The Build Timeline currently lists the six preparation releases, then BBR, then
BRR, all as top-level rows. On a program with several lines the reader has to
reconstruct which rows belong to preparation, and the six preparation bars run
over the same dates (each is a percentage slice of the preparation window, and
the slices are deliberately staggered: 0–20%, 10–40%, 20–60%, 30–70%, 40–100%,
50–100%).

Two changes were requested from the live app:

1. BBR and BRR belong to preparation — they should read as children of a
   **Preparation** parent, not as top-level milestones.
2. The preparation tasks must not overlap: each one gets its own consecutive
   slice of the preparation window.

## Goals

- One `Preparation` parent row at the top of each program group, drawn like the
  `1st Build` summary bar (slate bar, collapse chevron).
- The six preparation releases, BBR and BRR become child rows one level deep
  under it.
- No two preparation bars share a day: the six slices tile the preparation
  window (prepStart … BBR) end to end.
- BBR and BRR keep their dates and remain milestones; only their depth changes.

## Non-goals

- No change to the schedule model, `scheduleOverrides`, or any saved schedule.
- No change to the gate sign-off logic or the checklist data.
- No new drag or edit affordance on the parent row.
- The `Preparation` bar in other views (stage strip, overview) is untouched.

## Decisions

- **Parent row is a summary-style bar** (option A): kind `phase`, slate bar
  spanning prepStart … brrEnd, collapse chevron, children indented 14px per
  level (existing renderer).
- **The parent is not draggable and has no edit-schedule pencil.** Summary drag
  shifts a build span; the preparation phase is an aggregate of eight rows of
  three different kinds, so a bar drag there would be a false affordance. The
  drag guard already keys off `kind`, so `phase` is excluded by construction.
- **Clicking the parent opens the Preparation gate sign-off**, the same target
  the preparation rows open today (`gateId: 'prep'`).
- **Parent progress is the Preparation checklist percentage** — the parent row
  carries `subtaskStage: 'prep'` with `subtaskIndex: null`, which is exactly the
  aggregate branch the renderer already uses. It also means the row's hover
  cluster offers the Preparation checklist.
- **Sequential slices scale the existing relative lengths** to the window rather
  than splitting it evenly: the current bar lengths (20, 30, 40, 40, 60, 50
  percent-units, sum 240) keep their ratio, and each task starts the day after
  the previous one ends. Relative effort is preserved, the window is unchanged,
  and the result is a clean staircase.

  For X4026 (window 31 Oct – 15 Dec 2026, 46 days):

  | Task | Dates | Days |
  | --- | --- | --- |
  | Release Build matrix | 31 Oct – 2 Nov | 3 |
  | Release production requirement and build schedule | 3 Nov – 8 Nov | 6 |
  | Release DFM/DWG/BOM | 9 Nov – 16 Nov | 8 |
  | Sample Request sheet | 17 Nov – 23 Nov | 7 |
  | Materials order and delivery for each parts | 24 Nov – 4 Dec | 11 |
  | Equipment preparation and line setup plan | 5 Dec – 15 Dec | 11 |

- **Label** is a new translation key `timeline.phasePreparation` with
  `Preparation` / `การเตรียมการ` / `準備` so the row follows the app language.

## What the builder still decides

- Whether the parent row also shows config chips or a HOLD badge (proposal: no;
  the phase owns neither).
- Exact slate tint for the phase bar (proposal: reuse the summary bar class so
  the two read as the same family).

## Acceptance

- Build Timeline on a program shows `Preparation` as row 1, with the six
  releases, BBR and BRR indented beneath it and a working collapse chevron.
- The six preparation bars are contiguous and never overlap; the first starts at
  prepStart and the last ends at BBR.
- Dragging a preparation bar does nothing; dragging a line or build bar still
  shifts dates exactly as before.
- Existing tests updated: row order now includes `Preparation`, and the slice
  helper is covered for non-overlap and full coverage.
