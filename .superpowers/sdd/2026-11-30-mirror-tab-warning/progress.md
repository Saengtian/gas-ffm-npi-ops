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

Final review: dispatched `general` reviewer (no model override permitted by harness) over `dcd75df..cc7f4a0`; findings: Critical 0, Important 3, Minor 2 plus local artifacts. Re-graded by effect: Important #1 (banner-only preview crash) stands; Important #2 (change-detector-only test) stands; Important #3 (deployment/live evidence) stands as process evidence, not a code defect.

Final: fixed Important #1 — `buildCostSheetPreview_([['DERIVED VIEW — note']])` threw on `headers.map`; `tools/test-mirror-preview.mjs` RED with that TypeError, then GREEN after guarding `rows[startIndex]`; full suite 23 PASS lines, 0 failures.

Final: fixed Important #2 — added executable `tools/test-mirror-write-layout.mjs` and `tools/test-mirror-preview.mjs`; mutation check swapping the row-1/row-2 `setValues` calls made the layout test RED ("row 1 holds the warning, not the headers"), restored code made it GREEN. Static regexes retained as cheap guards; full suite 23 PASS lines, 0 failures.

Ruling: post-review fixes required a final push/redeploy, so the live deployment is `@10` rather than the plan's expected `@9`; the same deployment ID and URL are preserved — cost: one extra version, no user-visible URL change.

Final: Important #3 evidence captured after the final fix. `clasp push --force` → 16 files; `clasp deploy --deploymentId <retired, deleted 2026-12-02> --description "Mirror tabs: banner preview edge-case fix"` → `@10`; raw `clasp deployments` output:
```
Found 2 deployments.
- AKfycbxXSEVoC4Q0KTMZmIXptF_AzAY7K8hfw8QxgwHQ5WKy @HEAD 
- <retired deployment, deleted 2026-12-02> @10 - Mirror tabs: banner preview edge-case fix
```
Note (2026-12-02): the deployment in the two lines above has since been deleted, so the command and the listing are historical evidence only — do not reuse that ID. The live deployment is recorded in `docs/deployment.md`.

Live Sheet verification remains BLOCKED and user-owned; Task 3 is not claimed fully verified.

Final: minor (deferred): duplicated literal `DERIVED VIEW` in writer and preview reader — a future prefix change needs two edits; left because the spec names the prefix as the contract and the ledger already records the cost.

Final: minor (deferred): prefix-only detection in `buildCostSheetPreview_` — an external sheet whose A1 begins `DERIVED VIEW` would shift rows; low-likelihood, full-text detection is outside the approved plan.

Final: Ruling: importing edits from mirror tabs back into web app state — explicit spec non-goal; a reasonable user gets a derived report, not an input — cost: users who expect two-way sync still need the web app.

Final: Ruling: changes to `_FFM_STATE_STORE`, sign-off, autosave, conflict handling, cloud status — explicit non-goals; a reasonable user gets unchanged persistence semantics — cost: none for this banner change.

Final: Ruling: web app UI / compiled bundle changes — explicit non-goal; a reasonable user gets the same web interface with only Sheet-side warnings added — cost: web UI itself still does not explain mirror-tab Derived status.

Final: Ruling: amber tab colour — spec default is no; a reasonable user sees the row-1 warning instead of a subtle tab tint — cost: colour-blind/quick-glance users rely on the banner text.

Final: Ruling: external out-of-repo readers that assume row-1 headers on mirror tabs — known documented trade-off; no such reader exists in this repo — cost: an external integration could need adjustment.

Final: Ruling: `USER_GUIDE.md` / `SLIDES.html` mirror-tab descriptions — outside the design/plan approval scope; a reasonable user sees accurate code behavior but stale prose — cost: documentation drift until a separate docs change.

Final: Ruling: live Sheet verification itself — environment-blocked (401/403/Workspace remediation/offline browser); a reasonable user must do the two-refresh check — cost: no agent-owned evidence for row layout.

Final: Ruling: `safeSheetRow_()` sanitization semantics — unchanged and pinned by test; a reasonable user gets the same formula-injection protection — cost: none.

Final: Ruling: user manually editing/removing the banner cell — user-caused change to a derived tab, outside the "survives every rebuild" guarantee; a rebuild restores it — cost: a stale manual edit can confuse until refresh.

Final: Ruling: `.clasp.json` stat-only modification and untracked `.superpowers/sdd/.gitignore` — local artifacts outside the branch range; `.clasp.json` restored and workspace cleanup will remove the scratch ignore — cost: none to product code.
