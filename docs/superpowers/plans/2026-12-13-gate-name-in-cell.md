# Plan: gate name above the Build Matrix status badge

Spec: `docs/superpowers/specs/2026-12-13-gate-name-in-cell-design.md`

1. `Part3_ViewsA.html` (Build Matrix body rows): keep one `NPI_GATES.find` as
   `currentGate`; derive `gateLabel` (full, for title/aria — unchanged) and
   `gateShortLabel` (`${code} ${short}`, fallback = `gateLabel`).
2. Render `gateShortLabel` as a block span above `<StatusBadge status={gateStatus} />`
   inside the existing gate button. No handler, class or column changes beyond
   the label line itself.
3. Extend `tools/test-build-matrix-parts.mjs`: source-check the short-label
   derivation + render order + unchanged title/aria.
4. `npm run build`, `npm run preview`, `npm test`; browser-verify in the local
   preview that a gate cell shows e.g. "G4 MBO & OK2B" above "In Review" and still
   opens the gate sign-off.
5. Commit sources with rebuilt `Bundle.html` / `LocalPreview.html`. No deploy
   unless the user asks.
