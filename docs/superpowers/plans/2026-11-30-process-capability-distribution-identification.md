# Process Capability Distribution Identification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Process Capability charts read-only and computed from the raw measurements of the referenced record, identifying the distribution (normal or best-fit non-normal) before reporting capability.

**Architecture:** Add a pure `Part1_Data.html` helper that takes `record.rawValues` + spec, runs normality/fit selection, and returns capability with explicit no-result statuses. `Part3_ViewsA.html` and `Part4_ViewsB.html` render that result in the matrix, single-record chart, and compare modal; `Part2_App.html` stops exposing measurement editing from the chart. No persisted state, backend, or save-path changes.

**Tech Stack:** Google Apps Script V8 client JS, React 18 (JSX via esbuild in build/test harness), Node `node:assert/strict` tests using esbuild to load `Part1_Data.html`, `tools/build.mjs`, `python build_local_preview.py`.

**Spec:** `docs/superpowers/specs/2026-11-30-process-capability-distribution-design.md`

## Global Constraints

- The chart must be built only from the uploaded dataset that **that record** refers to; no cross-batch aggregation.
- Chart dialog is read-only: no mean/σ/n inputs, no measurement update button, no re-dating of a measurement from the chart.
- System identifies the distribution before reporting capability: normal → existing normal Cpk formula; non-normal → best-fitting candidate distribution and percentile-based capability index from that fitted distribution. The Cpk Matrix, share and family rollups, and the `CpkDistributionCompareModal` use the same identification result.
- When raw data is missing or too small, or no distribution fits, the UI shows an explicit reason and does not count a capability value. `needs_raw_data`, `insufficient_data`, `no_fit` are excluded from `green/yellow/orange/provisional` counts; the matrix reports how many rows were skipped and why, without adding a new rollup bucket.
- No Apps Script backend change, no new persisted slice, no state schema change, no save-path or permission change. Fit results are computed on demand and never saved.
- No statistical-process-control stability gate. Distribution identification is not process stability; the UI notes this limit rather than blocking.
- No new dependency, no external statistics service, no Python runtime. Runs in Apps Script V8 and browser preview.
- No editable statistics in the chart and no synthetic/jittered histogram replacing uploaded readings. Do not report a normal-formula Cpk for data that failed the normality check. Do not silently fall back to mean/σ-only capability for a summary upload.
- Existing Cpk rules stay in force: spec limits frozen at measurement time, provisional limits excluded from Cpk ≥ target share, one-sided specs supported, σ floor, PPM shown as estimate.
- `Bundle.html` and `LocalPreview.html` are generated; never hand-edit them.
- No commit unless the user asks. The working tree contains unrelated user changes; stage nothing else.

## Review Focus

- **Summary upload / missing raw** — must show explicit `needs_raw_data` (or equivalent reason) and must not count capability; a reasonable user would not trust a capability number fabricated from mean/σ only. Pinned by Task 1 and Task 5 tests.
- **Small raw sample (`n < 30`)** — must show `insufficient_data` and not count capability; 5-10 points cannot support a distribution decision. Pinned by Task 1 test.
- **Right-skewed non-normal data** — must not report normal-formula Cpk; must report the fitted family and percentile capability. Pinned by Task 1 test.
- **No acceptable fit** (e.g. values include non-positive for positive-support families, or AD rejects all candidates) — must show `no_fit` and not count capability. Pinned by Task 1 test.
- **Provisional limits** — capability remains neutral/excluded from pass-rate even when distribution is identified. Pinned by Task 1 and Task 3 tests.

---

### Task 1: Pure distribution identification helper

**Files:**
- Modify: `Part1_Data.html` (add helper near `computeCapabilityStats`/`cpkBoxSummary`, around lines 4505-4675)
- Test: `tools/test-cpk-distribution-identification.mjs` (new)

**Interfaces:**
- Consumes: `record.rawValues`, `record.mean/stdDev/sampleSize/date/specId`, and an effective spec object (or raw spec + record resolved by caller) with `specType`, `lsl`, `usl`, `cpkTarget`, `limitsProvisional`.
- Produces: `identifyCpkDistribution(record, spec) -> {
  status: 'ok'|'needs_raw_data'|'insufficient_data'|'no_fit',
  reason: string,
  method: 'normal'|'percentile'|null,
  distribution: 'Normal'|'Lognormal'|'Weibull'|'Gamma'|'Exponential'|null,
  normality: { test: 'Anderson-Darling', statistic: number|null, pValue: number|null, alpha: 0.05, isNormal: boolean|null },
  fit: { statistic: number|null, passed: boolean, candidates: Array<{family, statistic, passed}> },
  cpk: number|null, cp: number|null, ppm: number|null,
  mean: number|null, stdDev: number|null, sampleSize: number,
  values: number[],
  curve: { pdf: Function|null } | null
}`. `cpk/ppm` are `null` when status is not `ok` or provisional.

- [ ] **Step 1: Write the failing behavioral test**

Create `tools/test-cpk-distribution-identification.mjs` using the same esbuild harness as `tools/test-cpk-import-merge.mjs`. Expose `identifyCpkDistribution`, `computeCapabilityStats`, `summarizeCpkCapability`, and `buildCpkColumnModel` (or only the ones the test needs). Include:

```js
function normalish(seed, n) { /* deterministic pseudo-normal via Box-Muller or fixed array */ }
function lognormalish(seed, n) { /* deterministic right-skewed positive data */ }
test('normal raw data is identified as Normal and uses normal Cpk', () => { ... assert.equal(out.status,'ok'); assert.equal(out.distribution,'Normal'); assert.equal(out.method,'normal'); assert.ok(out.cpk > 1.33); });
test('right-skewed raw data is not reported as normal-formula capability', () => { ... assert.equal(out.status,'ok'); assert.notEqual(out.distribution,'Normal'); assert.equal(out.method,'percentile'); assert.notEqual(out.cpk, naiveNormalCpk); });
test('summary-only record needs raw data and reports no capability', () => { ... assert.equal(out.status,'needs_raw_data'); assert.equal(out.cpk, null); });
test('small raw sample is insufficient', () => { ... assert.equal(out.status,'insufficient_data'); assert.equal(out.cpk, null); });
test('no acceptable fit reports no_fit', () => { /* e.g. <=0 values force positive-support candidates out and normal rejected by a crafted sample, or a mocked impossible case; prefer realistic data */ });
test('provisional limits keep capability uncounted', () => { ... assert.equal(out.status,'ok'); assert.equal(out.counted, false); /* or verify via summarize/build path */ });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tools/test-cpk-distribution-identification.mjs`
Expected: FAIL because `identifyCpkDistribution` is missing/undefined.

- [ ] **Step 3: Implement the helper in `Part1_Data.html`**

Add deterministic, dependency-free math helpers (mean, variance, standard deviation, normal PDF/CDF/inverse approximation, erf/erfc approximation, gamma/log-gamma, Weibull/lognormal/gamma/exponential CDF/PDF/quantile as needed, Anderson-Darling A² for normal and fitted distributions, p-value/critical-value decision for α=0.05). Implement `identifyCpkDistribution(record, spec)`:

- Pull finite `rawValues`; if none but mean/sd present → `needs_raw_data`; if `values.length < 30` → `insufficient_data`.
- Resolve effective limits from `spec` argument; compute sample mean/sd from values.
- Run normal AD; if normal passes, return `status:'ok', method:'normal', distribution:'Normal'`, `cpk/cp/ppm` from `computeCapabilityStats({mean, stdDev, sampleSize}, spec)` (or equivalent) with provisional handling.
- If normal fails, fit candidates with positive-support guard; pick lowest A² among candidates whose AD passes 5% critical value. No passing candidate → `no_fit`.
- For percentile capability compute quantiles from fitted CDF/inverse: `M=Q(0.5)`, `Lq=Q(0.00135)`, `Uq=Q(0.99865)`; compute `Cpk_np/Cp_np/PPM` per spec type; null for bad denominators.
- Include `counted: status==='ok' && !hasProvisionalLimits(spec)` or an equivalent field the matrix/rollup can consume.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node tools/test-cpk-distribution-identification.mjs`
Expected: PASS for the new cases.

- [ ] **Step 5: Commit?**

Do not commit unless the user explicitly asked.

### Task 2: Wire matrix and rollup to identification

**Files:**
- Modify: `Part1_Data.html` (`summarizeCpkCapability`, keep `computeCapabilityStats` for normal path/internal use)
- Modify: `Part3_ViewsA.html` (`cpkCells`, `cpkSectionRollup`, `cpkRollup`, matrix cell render, compare modal data)
- Test: `tools/test-cpk-distribution-identification.mjs` (extend) or new assertions in existing Cpk tests

**Interfaces:**
- Consumes: `identifyCpkDistribution(record, effectiveSpec)` from Task 1.
- Produces: matrix cell object includes `identification`, `displayCpk`, `displayLabel`, `counted`, `skippedReason`; rollups count only `counted===true` and expose `skipped` count/reasons.

- [ ] **Step 1: Write failing tests for matrix/rollup behavior**

Add tests that build small records/specs and assert: a non-normal raw record contributes a counted percentile capability, a summary record contributes `skipped` and not green/yellow/orange, provisional stays provisional/excluded, and totals exclude skipped records.

- [ ] **Step 2: Run to verify failure**

Run the test file. Expected FAIL on missing skipped/count behavior.

- [ ] **Step 3: Implement minimal wiring**

Update `summarizeCpkCapability` to use `identifyCpkDistribution`. In `Part3_ViewsA.html`, compute `identification` inside `cpkCells`; set `tone` from counted cpk or provisional/neutral; render `cpk_np` vs `cpk` label and a small reason for skipped cells. Include `skipped` in rollup text (`N skipped: needs raw data / insufficient / no fit`) without adding a new color bucket.

- [ ] **Step 4: Run tests**

Run: `node tools/test-cpk-distribution-identification.mjs`
Expected: PASS.

- [ ] **Step 5: Commit?**

Do not commit unless the user explicitly asked.

### Task 3: Make ProcessCapabilityChartModal read-only and distribution-aware

**Files:**
- Modify: `Part4_ViewsB.html` (`ProcessCapabilityChartModal`)
- Modify: `Part2_App.html` (remove `onUpdateMeasurement` prop/wiring; keep opening/closing and `onEditMasterSpec`)
- Test: static/source assertion in `tools/test-cpk-distribution-identification.mjs` or a small UI-source test

**Interfaces:**
- Consumes: `record`, `spec`, `identifyCpkDistribution`.
- Produces: read-only modal. No `onUpdateMeasurement` prop; no editable mean/std/n inputs; histogram from `record.rawValues`; overlay curve from identified distribution.

- [ ] **Step 1: Write failing source/behavior checks**

Assert `ProcessCapabilityChartModal` no longer contains editable mean/std/sample inputs or `onUpdateMeasurement`, and contains read-only/identification labels. Assert `Part2_App.html` no longer passes `onUpdateMeasurement` for the chart modal.

- [ ] **Step 2: Run to verify failure**

Run the test. Expected FAIL.

- [ ] **Step 3: Implement read-only modal**

Remove state/inputs/save button. Call `identifyCpkDistribution(liveRec equivalent from record.rawValues, specInForce)`. Render identification strip, capability stats from result, neutral/no-result block when status is not ok. Draw histogram from actual values; draw fitted curve from result. Keep `onEditMasterSpec`.

- [ ] **Step 4: Run tests**

Run: `node tools/test-cpk-distribution-identification.mjs`
Expected: PASS.

- [ ] **Step 5: Commit?**

Do not commit unless the user explicitly asked.

### Task 4: Make CpkDistributionCompareModal use identification

**Files:**
- Modify: `Part4_ViewsB.html` (`CpkDistributionCompareModal`)
- Test: `tools/test-cpk-distribution-identification.mjs`

**Interfaces:**
- Consumes: per-row `identifyCpkDistribution`.
- Produces: compare rows show identified family and percentile/normal capability; rows without valid identification show explicit reason and no Cpk number.

- [ ] **Step 1: Write failing test/assertion**

Assert compare modal source no longer computes capability only via `computeCapabilityStats` mean/σ fallback for summary rows; it handles `needs_raw_data/insufficient_data/no_fit`.

- [ ] **Step 2: Run to verify failure**

Expected FAIL.

- [ ] **Step 3: Implement compare-modal identification**

For each group, compute identification from `record.rawValues` + effective limits. Replace normal-only ridge/PDF with identified curve; show box/points from raw values only when present. Render explicit reason for no-result rows. Keep provisional handling.

- [ ] **Step 4: Run tests**

Run: `node tools/test-cpk-distribution-identification.mjs`
Expected: PASS.

- [ ] **Step 5: Commit?**

Do not commit unless the user explicitly asked.

### Task 5: Docs, build, and regression sweep

**Files:**
- Modify: `USER_GUIDE.md` (§5.9)
- Modify generated: `Bundle.html`, `LocalPreview.html`
- Test: existing Node tests

- [ ] **Step 1: Update docs**

Add the read-only chart rule, distribution identification before capability, compare-modal consistency, and the no-result reasons (`needs raw data`, `insufficient data`, `no acceptable fit`).

- [ ] **Step 2: Run tests**

Run:
```bash
node tools/test-cpk-distribution-identification.mjs
node tools/test-cpk-import-merge.mjs
node tools/test-master-spec-import.mjs
node tools/test-master-spec-modal-fit.mjs
node tools/test-no-save-conflict-modal.mjs
node tools/test-production-backend-config.mjs
node tools/test-team-product-assignment-master.mjs
```
Expected: all PASS (known pre-existing `test-no-save-conflict-modal.mjs` LocalPreview persistent-conflict failure only if it reproduces as before; report it, do not hide it).

- [ ] **Step 3: Regenerate bundle and local preview**

Run:
```bash
node tools/build.mjs
python build_local_preview.py
```
Expected: `Bundle.html` digest updated; `LocalPreview.html` regenerated.

- [ ] **Step 4: Sanity-check generated output**

Confirm Bundle/LocalPreview contain read-only/identification strings and no chart measurement-update wiring.

- [ ] **Step 5: Commit?**

Do not commit unless the user explicitly asked.

## Self-Review

- **Spec coverage:** read-only chart (Tasks 3,5), record-only rawValues (Tasks 1,3,4), distribution identification normal/non-normal (Task 1), matrix/share/rollup/compare same result (Tasks 2,4), no-result explicit and uncounted (Tasks 1,2,3,4), no backend/state/save change (Global Constraints), docs+build (Task 5).
- **Placeholder scan:** “implement the helper” is intentional in Task 1 Step 3 because statistics routines are many but the contract is pinned by tests and interfaces; the plan names exact statuses, fields, families, thresholds, and formulas. No TBD.
- **Type consistency:** `identifyCpkDistribution(record, spec)` name used consistently; result fields named in Task 1 and consumed in Tasks 2-4.
- **Review Focus:** all five items have owning tasks/tests.
