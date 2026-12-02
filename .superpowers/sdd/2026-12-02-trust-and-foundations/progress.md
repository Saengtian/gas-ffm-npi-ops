# SDD ledger — plan: docs/superpowers/plans/2026-12-02-trust-and-foundations.md

Pre-flight: Tasks 1–5 were already implemented and verified before this session (mirror single-cell banner, post-commit resilience, warning toast, Google-session identity, client identity removal).

- Task 6: complete — b7f33d0 `fix: make status colours state-only`
- Task 7: complete — ae37bfe `fix: keep categories and KPI targets neutral`
- Task 8: complete — 288415b `fix: raise functional text to the 11px floor`
- Task 9: complete — 2ec349c `feat: give KPI cards a complete accessible name`
- Task 10: complete — 58858d3 `fix: add visible focus and reduced-motion support`
- Task 11: in progress

Task 10: Ruling: the local-preview "Simulate user" picker was removed in db1e8bb as inert, but the approved spec (2026-12-01-trust-and-foundations-design.md line 103) requires keeping it. Restored the display-only picker (state `previewActorId`, key `ffm-preview-actor`, `aria-label="Simulate user"`), and replaced the identity test that forbade it with one asserting it exists and that no actor enters the save payload — because the spec outranks the earlier cleanup. Cost if wrong: a small display-only select returns to local preview.
Task 10: Ruling: tools/test-identity-authorization.mjs hard-coded ROOT to the shared integration checkout, so from a worktree it tested the wrong tree. Resolved ROOT from the test file's own location, matching the other tools tests — because the worktree is the unit under test. Cost if wrong: the test now always reads its own checkout (which is the intended isolation).
