# Build Matrix gate cell: show the gate name above the status — Design

Date: 2026-12-13 · Worktree `gate-name`, branch `task/gate-name`

User request (verbatim, truncated in the UI): 'show Gate name such as "MBO & Main build'
— commented on a Build Matrix gate cell showing only the status badge ("In Review",
accessible name "MBO & OK2B Pilot Release for ME11-LHS: In Review").

## Intent
A gate cell read on its own (screenshot, shared view) says only "In Review" — which
gate is in review is invisible. The name exists today only in the button's `title`
tooltip and `aria-label`.

## Approaches considered
- **In the cell, above the status (picked by the user).** A small gate-name line
  above the badge in every row. Self-contained even when a screenshot is cropped;
  repeats the same name per row.
- In the column header only — replace the generic "Gate" header with the current
  gate's name. Compact, but a cropped cell still shows no gate.
- Header and cell — clearest, but redundant and widest.

All rows of one program's matrix share the program's current gate
(`p.currentGateId`), so the name is the same on every row.

## Design
- Visible line: `${gate.code} ${gate.short}` (e.g. "G4 MBO & OK2B", "G5 Main Build"),
  the same short form the Overview and the gate roll-up strip already show
  (`{code} {short}`). Full label stays in `title`/`aria-label` unchanged.
- Renders as a block `<span>` above the existing `StatusBadge` inside the same
  button (span, not div — button content), muted 11px semibold. Click behaviour
  unchanged: still opens that line's gate sign-off for the current gate.
- Unknown gate id falls back to the existing "Current gate" label, as today.
- No new translatable string: gate codes/shorts are the established proper names
  already shown across the app in every language. No Code.js / persistence change.
- Footer "approved/total" count cell unchanged (not a status cell).

## Tests
Extend `tools/test-build-matrix-parts.mjs` with a source check: the gate cell
derives `gateShortLabel` from code+short and renders it above the badge inside the
button, with title/aria keeping the full label. Release ritual: build → preview →
suite → browser verify.
