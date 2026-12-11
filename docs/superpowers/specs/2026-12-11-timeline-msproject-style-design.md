# Build Timeline: Microsoft Project-style reskin — design

Date: 2026-12-11 · Status: awaiting approval · Builds on @110 (Timeline tab in Projects & Matrix)

## Intent

Restyle the Build Timeline (Gantt) to read like Microsoft Project: thin flat bars,
black milestone diamonds, dependency arrows, a `% complete` fill inside each bar,
a shaded today column, and an outline table (ID · Task · Duration · Start · Finish · %)
on the left. Pure presentation — no schedule data, drag behaviour, gate navigation,
or subtask behaviour changes.

Chosen depth: **reskin + outline** (not a full MS Project clone: no WBS numbers,
summary bars, predecessors column, or critical path).
Chosen colours: **bar colour keeps meaning gate sign-off tone** (Approved green,
In review yellow, Not signed off grey, Blocked/Rejected red), as today.

## What exists today (Part3_ViewsA `BuildTimelineGanttView`)

- Rows `h-12`, bars `top-2.5 h-7` rounded pills labelled inside the bar; bar fill
  is the stage gate's tone via `ganttStageGateDriver(rowGateLines, row.rowKeys, st.gateId)`
  (~3234). Drag to move, edge-drag to resize, click opens the gate dossier.
- Milestones: BBR/BRR sky diamonds, ETD cyan diamond, MIH emerald diamond, PBR dot;
  the ETD→MIH transit is a cyan→emerald gradient bar.
- Today is a dashed rose vertical line. Week gridlines are faint; weekends shaded
  in day zoom.
- Left sticky pane is `w-[310px]`: seq circle, side badge, label, HOLD/readiness
  chip, MIH date, edit pencil. Header cell (~2946) labels it `SEQ · SIDE · CONFIG | MIH · EDIT`.
- Subtask progress chip (`✓ n/m`, @109) sits inside the Preparation bar.

## Design

### Row geometry

- Row height `h-12` → `h-9` (36px). Bars become thin flat MS-style bars:
  `h-4` (16px), vertically centred, `rounded-sm`, 1px darker border of the tone.
- Stage label prints inside the bar only when the bar is at least ~56px wide;
  otherwise it is omitted (the bar's tooltip already names the stage and dates).

### Progress fill (new, pure helper)

- `stageGateProgressPct(dossier)` in Part1_Data (next to
  `decidedSignaturesByOthers`): decided approver decisions
  (Approved/Conditional/Rejected) ÷ all approver decisions in the dossier,
  rounded %; no approvers → 0.
- Each bar gets a darker fill (same tone at reduced brightness, e.g. black/25%
  overlay) from its left edge to that %, and MS-style `%` text immediately right
  of the bar end. The subtask chip (`✓ n/m`) moves to right after the `%` text,
  keeping its click (stopPropagation, no drag) to open the panel.
- Compact Config rows use the same driver line whose tone the bar already shows.

### Dependencies

- One SVG overlay per row canvas (pointer-events none, below bars): step arrows
  Preparation → MBO → Main → OQC → ETD transits, slate with arrowheads.
- An arrow draws only when the successor starts at or after the predecessor ends
  (minus a 4px tolerance); overlapping dragged bars draw none. BBR/BRR diamonds
  sit on the Preparation→MBO leg; no extra arrows for them in v1.

### Milestones and transit

- All milestones become uniform black diamonds (`bg-slate-900`, 12px, centred in
  the 36px lane): BBR, BRR, ETD, MIH. PBR's dot becomes a smaller black diamond.
  Clicks/titles unchanged (each still opens its gate). MIH keeps its white ring
  so the current target still stands out.
- The ETD→MIH transit loses the gradient: flat `h-4` bar in the ship gate's tone
  with the same `% complete` fill treatment; label `ETD → MIH` when it fits.
  Black diamonds sit on both ends.

### Today and grid

- Today becomes a shaded column one day wide (`bg-rose-500/10` with a solid rose
  left border) instead of the dashed line.
- Week gridlines strengthen to `slate-200`/`slate-700`; weekend shading in day
  zoom stays. Timescale header tiers (month/week/day) keep their data, flattened
  colours.

### Left outline pane

- Widen the sticky pane `w-[310px]` → `w-[400px]` everywhere it appears in the
  Timeline (header ~2946, group header ~3023, conversion rows ~3074, line rows
  ~3134) so columns align.
- Columns: **ID** (sequence number, plain) · **Task** (side badge + config label +
  HOLD/readiness chip) · **Duration** (prepStart→MIH span in days, e.g. `63d`) ·
  **Start** (prepStart) · **Finish** (MIH) · **%** (overall decided-approver %
  across the row's gate dossiers, same counting as the fill helper). The schedule
  edit pencil stays at the pane's right edge.
- Header cell becomes the column labels. Column titles reuse existing i18n keys
  where present; any new text gets `timeline.*` keys in en/th/ja (no hardcoded
  English — the @108 lesson).

### Legend and footer

- Milestone legend swatches become black diamonds; the `Shipment → MIH` gradient
  swatch becomes a flat bar swatch. Gate-tone and stage entries unchanged.
- Footer helper text updated: shaded column = Today; `%` = gate sign-off
  progress; drag/click instructions unchanged.

## Non-goals

- No schedule/date/data changes; `scheduleOverrides`, realign, subtasks (@109),
  and gate dossiers untouched.
- No WBS numbers, summary bars, predecessors editing, critical path, or
  dependency editing (arrows are drawn from the fixed stage sequence only).
- No new persistent fields and no Code.js change.

## Tests

- New pure helper `stageGateProgressPct` beside `decidedSignaturesByOthers`,
  covered in a new `tools/test-timeline-msproject-style.mjs` (extraction style):
  counts, empty dossier, rounding; statics for `h-9` rows, `h-4` bars, black
  diamonds, dependency SVG, shaded today, outline headers, widened pane.
- Adapt any existing assertions that pinned the old bar/today classes (builder
  greps the suite for `h-7`, `top-2.5`, gradient transit, `w-[310px]`,
  dashed today line before editing).
- Full ritual + preview verification (bars, arrows, diamonds, chips still open
  the panel, drag still commits) before deploy.

## Builder calls (mine, correct in review)

- Dependency arrows only between consecutive stages and into ETD; none drawn on
  overlap.
- MIH diamond keeps a white ring; every other milestone is plain black.
- `%`/chip text sits right of the bar end (MS Project convention); in week zoom
  it may run past a short bar's end into the grid — acceptable, canvas scrolls.
- 400px outline pane on small screens: the board already scrolls horizontally
  (`boardScrollRef`), so the pane stays sticky and columns scroll under it.

## Open

- Approval. The Products/model-details design (@b16) is a separate, still
  unapproved doc with its builder check running; this reskin does not depend on it.
