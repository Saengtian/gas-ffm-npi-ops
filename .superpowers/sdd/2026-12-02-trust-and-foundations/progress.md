# SDD ledger — plan: docs/superpowers/plans/2026-12-02-trust-and-foundations.md

Pre-flight: Tasks 1–5 were already implemented and verified before this session (mirror single-cell banner, post-commit resilience, warning toast, Google-session identity, client identity removal).

- Task 6: complete — b7f33d0 `fix: make status colours state-only`
- Task 7: complete — ae37bfe `fix: keep categories and KPI targets neutral`
- Task 8: complete — 288415b `fix: raise functional text to the 11px floor`
- Task 9: complete — 2ec349c `feat: give KPI cards a complete accessible name`
- Task 10: complete — 58858d3 `fix: add visible focus and reduced-motion support`
- Task 11: complete — 93cd79a `chore: make deploy cleanup single-pass`

Delivery: branch `task/trust-and-foundations` merged with local `integration` (992335d) and pushed; pull request https://github.com/Saengtian/gas-ffm-npi-ops/pull/1 against `integration` (8 commits, 17 files, mergeable). Remote `integration` was 17 commits behind local and was pushed (95e00d1..607c350) so the PR shows only this branch's work. No deployment.

Task 11: verification — `node tools/test-deploy-script.mjs` RED (ROOT after trap) then GREEN; `npm test` 34 files / 283 checks passed; manual LocalPreview acceptance: 6 KPI cards each a single focus stop with full accessible name (e.g. "First Pass Yield (FPY): 96.8%, change -1.2%, target 98.0%, off target, trend flat. Open the KPI deep dive."), keyboard focus shows `outline: 2px solid #2563eb` plus ring, sidebar shows "Local preview — identity is simulated" with 22-member Simulate user select, Build Matrix group headers render slate-800/60 on slate-200 (no blue/amber/emerald), zero text nodes below 11px, reduced-motion media rule present. No deployment run.

Task 10: Ruling: the local-preview "Simulate user" picker was removed in db1e8bb as inert, but the approved spec (2026-12-01-trust-and-foundations-design.md line 103) requires keeping it. Restored the display-only picker (state `previewActorId`, key `ffm-preview-actor`, `aria-label="Simulate user"`), and replaced the identity test that forbade it with one asserting it exists and that no actor enters the save payload — because the spec outranks the earlier cleanup. Cost if wrong: a small display-only select returns to local preview.
Task 10: Ruling: tools/test-identity-authorization.mjs hard-coded ROOT to the shared integration checkout, so from a worktree it tested the wrong tree. Resolved ROOT from the test file's own location, matching the other tools tests — because the worktree is the unit under test. Cost if wrong: the test now always reads its own checkout (which is the intended isolation).

Final review (fresh reviewer, session ses_dc72dfb7effe2U7EX1g6WI8wVi): no Critical, no Important. Standards pass (generated bundles untouched, every utility compiled, graphite centralized, 11px floor matches DESIGN.md); Spec pass (Tasks 6–11 all delivered, Review Focus items 1–4 not threatened because the range changes no Code.js, item 5 closed and evidenced). Both Rulings concurred with. Reviewer verified `npm test` 34 files / 283 checks and both drift tests.

Final: minor (deferred): Signal Blue still paints two pre-existing state surfaces — `BRR Ready` tone `'blue'` (Part1_Data.html:3954 with Part3_ViewsA.html:2965 readiness chip) and the 50–99% build-progress bar (Part3_ViewsA.html:833). Outside the spec's enumerated four remaps.
Final: minor (deferred): the third Build Matrix group header has a border colour but no border width (Part3_ViewsA.html:1860), so it renders nothing; follows the plan's literal class list.
Final: minor (deferred): the superseded-banner assertion only matches `^> **Superseded`, which the old wording also satisfied, so the new 2026-12-02 wording is pinned only by the file, not by the test.
Final: minor (deferred): the assert-based tests (accessibility, design tokens, deploy script) report "0 checks" in the runner total; exit code is the real gate, so this is cosmetic.
Final: accepted reviewer "Declined to judge" items as-is (nested column headers explicitly out of scope, shared esbuild fallback path, bare-filename reads under the runner, inert-but-required preview picker, `deltaText: YTD 100%` accessible-name wording, sanctioned Styles.html edit, 0-check reporting).
