# SDD ledger — plan: docs/superpowers/plans/2026-11-30-mirror-tab-warning.md

Environment ruling: the skill's bash helpers (sdd-workspace, task-start, task-done, review-package) cannot run because no `bash` executable is installed; workspace, briefs, and ledger are maintained manually with equivalent content — cost: no automated completion gating, so all checks are recorded here explicitly.

Pre-flight Task 1 → Task 2: Task 1 produces `MIRROR_WARNING_TEXT` beginning `DERIVED VIEW` and a row-2 header layout; Task 2 consumes that prefix to skip the banner and read row 2 as headers. Ruling: use the literal `DERIVED VIEW` prefix in `buildCostSheetPreview_` rather than importing the constant, because the prefix is the stable contract named in the spec and the static test pins it — cost: changing the banner prefix later requires updating both places.

Baseline: `node tools/test-master-spec-import.mjs` → 20 PASS lines, 0 failures, before any change.

Ruling: Static source assertions are the test seam here — `Code.js` is Apps Script backend code with no local GAS harness in this repo, and the approved plan explicitly requires `tools/test-mirror-warning.mjs` to pin range positions, helper use, and all seven tab writers — cost: a formatting-only refactor of `writeTable()` can false-positive, so future changes must update the test deliberately.

Ruling: The GREEN run failed once because the assertion `writeTable\\('ProductionRecords'` did not allow the newline in the real call; the code was correct and the test regex was widened to `writeTable\\(\\s*'...'` — cost: a looser whitespace match, still pinned to the exact tab name.

Task 1: complete (commits dcd75df..87cc37f, tests: `node tools/test-mirror-warning.mjs` → PASS mirror warning source invariants; `node tools/test-master-spec-import.mjs` → 20 PASS lines, 0 failures).

Ruling: Task 2 uses the literal `DERIVED VIEW` prefix rather than importing `MIRROR_WARNING_TEXT` because the spec names that prefix as the contract and the static test pins it — cost: changing the banner prefix later requires updating both places.

Task 2: complete (commits 87cc37f..3111d3b, tests: RED `node tools/test-mirror-warning.mjs` failed on `indexOf('DERIVED VIEW')` as expected; GREEN → PASS mirror warning source invariants; `node tools/test-master-spec-import.mjs` → 20 PASS lines, 0 failures).

Ruling: Task 3 preserves the published URL by redeploying the approved deployment ID instead of creating a new web app — cost: a rejected ID would fail the command; `clasp deploy` returned `@9` on that ID.

Task 3: deployed (no product changes; `node tools/test-master-spec-import.mjs` → 20 PASS lines, 0 failures; `clasp push --force` → 16 files; `clasp deploy --deploymentId ...` → `@9`; `clasp deployments` → same ID `@9` - Mirror tabs: derived-warning banner). Live Sheet verification is BLOCKED in this environment: `gws sheets +read` → 401 no credentials; clasp-token Sheets API → 403 SERVICE_DISABLED on the clasp GCP project; in-app browser → Workspace remediation "Your organization isn't allowing access"; paired real browser → offline. User must run FFM NPI Ops → Refresh Mirror Tabs… twice and inspect `Projects` and `CostProjects`; no Task 3 completion claim until that evidence exists.
