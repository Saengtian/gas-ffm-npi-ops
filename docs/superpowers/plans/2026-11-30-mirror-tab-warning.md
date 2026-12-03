# Mirror Tab Warning Banner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put a permanent, visible warning row on the seven derived Google Sheet mirror tabs so users stop editing them as if they were the web app's source of truth.

**Architecture:** `Code.js` is the only product file that changes. `syncMirrorSheets_()`'s local `writeTable()` writes a highlighted banner to row 1, real headers to row 2, data from row 3, and freezes two rows. The built-in cost-sheet preview detects the banner and treats row 2 as headers so the chosen row shift does not break that importer. Then the script is pushed and the existing web-app deployment is redeployed in place.

**Tech Stack:** Google Apps Script (V8), Node static assertions, `clasp`, Google Sheets UI.

**Spec:** `docs/superpowers/specs/2026-11-30-mirror-tab-warning-design.md`

## Global Constraints

- Only `Code.js` changes for product behavior. Do **not** edit `Part*.html`, `Bundle.html`, `LocalPreview.html`, or `PRODUCT.md`; no bundle rebuild is required.
- Mirror tabs, exactly: `Projects`, `Tasks`, `ProductionRecords`, `MasterSpecs`, `CpkRecords`, `CostProjects`, `CustomerFeedback`.
- Banner text must begin `DERIVED VIEW`, say edits are not saved back to the web app, name `_FFM_STATE_STORE` as source of truth, and give both refresh paths (web app **Sync** button; Sheet menu **FFM NPI Ops → Refresh Mirror Tabs…**).
- Row layout on every rebuilt mirror tab: row 1 banner, row 2 headers, row 3+ data, `setFrozenRows(2)`.
- Data rows must still be passed through `safeSheetRow_()`; formula-injection protection must not be lost.
- Reuse web-app deployment ID `AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA` (now `@45`); the URL must not change. Expected next deployment is `@9`. See `docs/deployment.md`.
- Do not set an amber tab colour; the banner row is sufficient.
- Keep `PRODUCT.md` untouched.

## Review Focus

- A non-empty mirror tab rebuilt twice — no duplicate or stale rows; pinned by Task 1 static row-layout assertions and Task 3 live double-refresh check.
- An empty mirror tab — banner and headers remain, data area empty; pinned by Task 1 static assertion that the empty-data return occurs after the row-2 header write.
- The built-in cost-sheet importer pointed at the internal `CostProjects` tab — banner row skipped, row 2 used as headers, data row numbers still match the Sheet; pinned by Task 2 static detection assertions and Task 3 manual preview check.
- Formula-injection payloads in mirror data — still sanitized; pinned by Task 1 assertion that `safeSheetRow_` remains in the data path.
- Deployment identity — same URL, new deployment version; pinned by Task 3 `clasp deployments` verification.

---

### Task 1: Banner writer in `syncMirrorSheets_`

**Files:**
- Modify: `Code.js` (top constants near `STATE_STORE_HEADERS`; `writeTable()` inside `syncMirrorSheets_`, currently lines 2464–2479; architecture comment lines 9–18)
- Test: `tools/test-mirror-warning.mjs`

**Interfaces:**
- Consumes: existing local `writeTable(tabName, headers, dataRows)`, `getOrCreateSheet_`, `safeSheetRow_`, `checkBudget`.
- Produces: constant `MIRROR_WARNING_TEXT`; `writeTable` writes the banner/header/data layout.

- [ ] **Step 1: Write the failing static test**

Create `tools/test-mirror-warning.mjs` with `node:assert/strict` and `node:fs` reading `Code.js`. Assertions:
```js
assert.match(src, /MIRROR_WARNING_TEXT\s*=\s*'DERIVED VIEW/);
assert.match(src, /edits here are not saved back to the web app/i);
assert.match(src, /_FFM_STATE_STORE/);
assert.match(src, /Refresh Mirror Tabs/);
assert.match(src, /getRange\(1, 1, 1, headers\.length\)/);
assert.match(src, /getRange\(2, 1, 1, headers\.length\)/);
assert.match(src, /offset \+ 3/);
assert.match(src, /setFrozenRows\(2\)/);
assert.ok(src.indexOf('if (dataRows.length === 0) return;') > src.indexOf('getRange(2, 1, 1, headers.length)'));
assert.match(src, /dataRows\.map\(safeSheetRow_\)/);
for (const tab of ['Projects','Tasks','ProductionRecords','MasterSpecs','CpkRecords','CostProjects','CustomerFeedback']) {
  assert.match(src, new RegExp("writeTable\\('" + tab + "'"));
}
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tools/test-mirror-warning.mjs`
Expected: FAIL on the first `MIRROR_WARNING_TEXT` assertion.

- [ ] **Step 3: Implement the banner**

In `Code.js`, add `const MIRROR_WARNING_TEXT = 'DERIVED VIEW — edits here are not saved back to the web app. Source of truth: _FFM_STATE_STORE. Refresh with the web app Sync button, or FFM NPI Ops → Refresh Mirror Tabs…';` near `STATE_STORE_HEADERS`.

Change `writeTable()` so that after `clearContents()` it writes `MIRROR_WARNING_TEXT` to `getRange(1, 1, 1, headers.length)` with amber background (`#fef3c7`), dark-amber bold text (`#92400e`), writes `headers` to row 2 with the existing dark header styling, writes data rows starting at `offset + 3`, and calls `setFrozenRows(2)`. Keep the `dataRows.length === 0` early return after the row-2 header write and keep `safeSheetRow_` on the data path. Update the architecture comment to mention the banner row.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node tools/test-mirror-warning.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Code.js tools/test-mirror-warning.mjs
git commit -m "feat: warn that mirror tabs are derived"
```

### Task 2: Cost-sheet importer skips the banner row

**Files:**
- Modify: `Code.js` (`buildCostSheetPreview_`, lines 2781–2846)
- Test: `tools/test-mirror-warning.mjs`

**Interfaces:**
- Consumes: `MIRROR_WARNING_TEXT` from Task 1; existing `mapCostSheetHeaders_`, `mapCostSheetRow_`.
- Produces: `buildCostSheetPreview_` returns the same object shape, with headers read from row 2 and data rows numbered by their real Sheet row numbers when a banner is present.

- [ ] **Step 1: Add failing assertions for banner detection**

Append to `tools/test-mirror-warning.mjs`:
```js
assert.match(src, /indexOf\(['"]DERIVED VIEW['"]\)/);
assert.match(src, /const startIndex/);
assert.match(src, /rows\[startIndex\]/);
assert.match(src, /for \(let i = startIndex \+ 1/);
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tools/test-mirror-warning.mjs`
Expected: FAIL on the new `indexOf('DERIVED VIEW')` assertion.

- [ ] **Step 3: Implement banner-aware header detection**

In `buildCostSheetPreview_`, set `const startIndex = rows.length && String(rows[0][0] || '').indexOf('DERIVED VIEW') === 0 ? 1 : 0;`. Read headers from `rows[startIndex]` and loop data from `startIndex + 1`. Leave `const rowNumber = i + 1` unchanged so reported row numbers still match the Sheet. Return `headers` from the detected row.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node tools/test-mirror-warning.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Code.js tools/test-mirror-warning.mjs
git commit -m "fix: keep cost-sheet preview working with banner row"
```

### Task 3: Push, redeploy, and verify live

**Files:**
- Modify: `docs/superpowers/specs/2026-11-30-mirror-tab-warning-design.md` (status `Approved`), this plan file if needed
- No product source changes in this task.

**Interfaces:**
- Consumes: Tasks 1–2 committed `Code.js`.
- Produces: deployed web app `@9` at the unchanged URL; verified mirror tabs.

- [ ] **Step 1: Run the existing regression suite**

Run: `node tools/test-master-spec-import.mjs`
Expected: `20/20 PASS`.

- [ ] **Step 2: Push the script**

Run: `clasp push --force`
Expected: upload succeeds (16 files).

- [ ] **Step 3: Redeploy the same web app**

Run:
```bash
# Live deployment ID (now @45); see docs/deployment.md.
clasp update-deployment --versionNumber <NEW_VERSION> AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA --description "Mirror tabs: derived-warning banner"
```
Expected: new version `@9`; `clasp deployments` still shows the same deployment ID and no new URL.

- [ ] **Step 4: Verify a mirror tab in the Sheet**

In the Sheet, run **FFM NPI Ops → Refresh Mirror Tabs…** twice, then open `Projects`. Expected: row 1 shows the amber `DERIVED VIEW` banner, row 2 shows `ID, Family, …`, row 3 contains the first project, no duplicate rows appear after the second refresh, and two header rows are frozen. Repeat once on `CostProjects` and confirm the web app's cost-sheet preview still lists its rows.

- [ ] **Step 5: Commit docs**

```bash
git add docs/superpowers/specs/2026-11-30-mirror-tab-warning-design.md docs/superpowers/plans/2026-11-30-mirror-tab-warning.md
git commit -m "docs: approve mirror-tab warning design and plan"
```
