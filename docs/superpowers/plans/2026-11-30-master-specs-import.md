# Master Specifications Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an `Import CSV / Excel` button to the Master Specifications toolbar that previews a parsed spec file, then merges or replaces specs without breaking Cpk limit history.

**Architecture:** Three pure helpers in `Part1_Data.html` do parsing, planning, and committing; the React app in `Part2_App.html` only reads the file, holds the draft, and calls those helpers. The existing `ImportMergePreviewModal` shows counts and the replace warning, and `CpkMasterSpecsView` gets a new prop and hidden file input. `Bundle.html` and `LocalPreview.html` are regenerated, never hand-edited.

**Tech Stack:** Google Apps Script HTML/JS service, React 18 JSX compiled by `tools/build.mjs` with esbuild, Tailwind classes already in the repo, Node's built-in test runner style via `node:assert/strict` (no new dependency).

**Spec:** `docs/superpowers/specs/2026-11-30-master-specs-import-design.md`

## Global Constraints

- Baseline effective date is `2000-01-01` (`SPEC_BASELINE_EFFECTIVE`) when a file does not state one.
- `one-sided` with only USL maps to `upper`; with only LSL maps to `lower`; with both present maps to `two-sided`.
- For comparison, an existing spec's legacy `one-sided` is normalized the same way, so the 17 seeded one-sided specs are not rejected as limit changes.
- Replace deletes only specs for models present in the file, and **does not delete Cpk records**.
- A limit change on an existing effective date is rejected in preview, never auto-corrected.
- `LimitRevisionCount` is informational; revisions are derived from effective date + limit snapshot.
- The shared `ImportMergePreviewModal` is extended, not cloned.
- No backend endpoint, no seed-data edits, no push/deploy in this change.
- Build with `node tools/build.mjs`, then `python build_local_preview.py`.
- Excel parsing is GAS-only; only CSV can be verified in local preview.
- This repo currently has no commits and all files are untracked. Commit steps below are checkpoints to run only if the user asks for commits.

## Review Focus

| Input / condition | Expected behavior | Test that pins it | Task |
|---|---|---|---|
| The provided `FFM_Master_Specifications.csv` (61 X4152 rows, all codes already seeded) | 61 rows considered, 0 rejected, 0 added; station metadata updates; no new revision | `parses the provided 11-column master spec CSV` | 1 |
| Same code + model, different limit, same effective date | Row rejected with a reason pointing to the correction flow; no silent overwrite | `rejects a limit change on an existing effective date` | 1 |
| Malformed rows (missing Code, non-numeric LSL, LSL >= USL) | Rejected with row number and reason, valid rows still planned | `rejects malformed rows with row numbers` | 1 |
| Merge commit containing both an update and an add | Every spec appears exactly once; no duplicated updated row | `merge commit updates and adds without duplicating rows` | 2 |
| Replace file covering only one model | Only that model's unmatched specs are removed; other models survive; Cpk records are not touched by the helper | `replace commit only removes unmatched specs for file models` | 2 |

---

### Task 1: Parse and plan a spec import

**Files:**
- Modify: `Part1_Data.html` after `exportMasterSpecsCsv` (~6213)
- Test: `tools/test-master-spec-import.mjs` (new)

**Interfaces:**
- Consumes: `parseCsvText`, `createColumnFinder`, `specLimitSnapshot`, `getSpecRevisions`, `applySpecLimitEdit`, `specLimitsDiffer`, `SPEC_BASELINE_EFFECTIVE`, `INITIAL_MASTER_SPECS` (all already in `Part1_Data.html`).
- Produces:
  - `parseMasterSpecImportRows(headers, rows) -> { records: Array<SpecImportRecord>, rejected: Array<{row:number, reason:string}> }`
  - `planMasterSpecImport(headers, rows, masterSpecs, fileName) -> MasterSpecImportDraft`
  - `SpecImportRecord` fields: `id`, `code`, `name`, `model`, `station`, `unit`, `specType`, `lsl`, `nominal`, `usl`, `cpkTarget`, `ctq`, `limitsProvisional`, `effectiveFrom`, `metrology`, `docRef`, `samplingPlan`, `limitsOwner`, `limitsDueDate`, `provided`, `sourceRow`. `limitsProvisional` is `undefined` when `LimitsStatus` is absent. `provided` contains only fields the file actually states with a non-empty value (limits included when their column exists).
  - `MasterSpecImportDraft` fields: `kind: 'spec'`, `fileName`, `adds: SpecImportRecord[]` (no `id`), `updates: Array<{id, label, provided, revisions?, limitFields?, changed:string[]}>`, `keptIds: string[]`, `removed: object[]`, `unchangedCount: number`, `duplicateCount: number`, `rejected: Array<{row, reason}>`, `models: string[]`.

- [ ] **Step 1: Write the failing test harness and parser/planner tests**

Create `tools/test-master-spec-import.mjs`. It must:
1. Load esbuild the same way `tools/build.mjs` does (local `node_modules`, else `D:/@DEV Projects/GAS_FFMEC_FB/node_modules/esbuild/lib/main.js`).
2. Read `Part1_Data.html`, extract its `<script>` body, `esbuild.transformSync(body, {loader:'jsx', format:'cjs', target:'es2019'})`, then evaluate with `new Function('module','exports', ...)` and export `parseCsvText`, `parseMasterSpecImportRows`, `planMasterSpecImport`, `applyMasterSpecImportDraft`, `INITIAL_MASTER_SPECS`, `getSpecRevisions`, `describeSpecLimits`.
3. Use `node:assert/strict` and print one PASS line per test.

Write these named tests:
```js
test('parses the provided 11-column master spec CSV', () => {
  const { headers, rows } = parseCsvText(readFileSync('FFM_Master_Specifications.csv', 'utf8'));
  const { records, rejected } = parseMasterSpecImportRows(headers, rows);
  assert.equal(records.length, 61);
  assert.equal(rejected.length, 0);
  assert.equal(records[0].effectiveFrom, '2000-01-01');
  assert.equal(records[0].specType, 'two-sided');
  assert.equal(records.find((r) => r.code === 'MAG_PAR').specType, 'upper');
  assert.equal(records[0].station, 'Rotor assembly');
});

test('plans the provided file as metadata updates with no adds', () => {
  const { headers, rows } = parseCsvText(readFileSync('FFM_Master_Specifications.csv', 'utf8'));
  const draft = planMasterSpecImport(headers, rows, INITIAL_MASTER_SPECS, 'FFM_Master_Specifications.csv');
  assert.equal(draft.kind, 'spec');
  assert.equal(draft.adds.length, 0);
  assert.equal(draft.duplicateCount, 0);
  assert.equal(draft.rejected.length, 0);
  assert.equal(new Set(draft.updates.map((u) => u.id)).size, draft.updates.length);
  assert.deepEqual(draft.models, ['X4152']);
});

test('rejects a limit change on an existing effective date', () => {
  const headers = ['Code','ParameterName','Model','LSL','Nominal','USL','Unit','SpecType'];
  const rows = [{ Code:'ZAVG', ParameterName:'Zavg', Model:'X4152', LSL:'9.00', Nominal:'9.75', USL:'10.05', Unit:'mm', SpecType:'two-sided' }];
  const spec = INITIAL_MASTER_SPECS.find((s) => s.code === 'ZAVG');
  const draft = planMasterSpecImport(headers, rows, [spec], 'limits.csv');
  assert.equal(draft.updates.length, 0);
  assert.equal(draft.rejected.length, 1);
  assert.match(draft.rejected[0].reason, /effective date|correction/i);
});

test('rejects malformed rows with row numbers', () => {
  const headers = ['Code','ParameterName','Model','LSL','Nominal','USL','SpecType'];
  const rows = [
    { Code:'', ParameterName:'No code', Model:'X4152', LSL:'1', Nominal:'2', USL:'3', SpecType:'two-sided' },
    { Code:'BAD_NUM', ParameterName:'Bad number', Model:'X4152', LSL:'oops', Nominal:'2', USL:'3', SpecType:'two-sided' },
    { Code:'REVERSED', ParameterName:'Reversed', Model:'X4152', LSL:'5', Nominal:'2', USL:'3', SpecType:'two-sided' }
  ];
  const { records, rejected } = parseMasterSpecImportRows(headers, rows);
  assert.equal(records.length, 0);
  assert.deepEqual(rejected.map((r) => r.row), [2, 3, 4]);
});

test('reads the 17-column export shape including provisional status', () => {
  const headers = ['Code','CTQ','ParameterName','Model','Station','SpecType','LSL','Nominal','USL','Unit','TargetCpk','Metrology','ControlPlanDoc','SamplingPlan','LimitsEffectiveFrom','LimitRevisionCount','LimitsStatus'];
  const rows = [{ Code:'ZAVG', CTQ:'Yes', ParameterName:'Zavg', Model:'X4152', Station:'Fan Test & Accessory', SpecType:'two-sided', LSL:'9.45', Nominal:'9.75', USL:'10.05', Unit:'mm', TargetCpk:'1.33', Metrology:'', ControlPlanDoc:'', SamplingPlan:'', LimitsEffectiveFrom:'2026-01-01', LimitRevisionCount:'2', LimitsStatus:'Provisional' }];
  const { records } = parseMasterSpecImportRows(headers, rows);
  assert.equal(records[0].effectiveFrom, '2026-01-01');
  assert.equal(records[0].limitsProvisional, true);
});

test('matches a legacy spec with no model and accepts its one-sided limit', () => {
  const legacy = { id:'SPEC-MAG_PAR', code:'MAG_PAR', model:'', specType:'one-sided', lsl:null, nominal:0, usl:0.06, effectiveFrom:'2000-01-01' };
  const headers = ['Code','ParameterName','Model','SpecType','LSL','Nominal','USL','Unit'];
  const rows = [{ Code:'MAG_PAR', ParameterName:'Magnet parallelism', Model:'X4152', SpecType:'one-sided', LSL:'', Nominal:'0', USL:'0.06', Unit:'mm' }];
  const draft = planMasterSpecImport(headers, rows, [legacy], 'legacy.csv');
  assert.equal(draft.adds.length, 0);
  assert.equal(draft.rejected.length, 0);
  assert.deepEqual(draft.keptIds, ['SPEC-MAG_PAR']);
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `node tools/test-master-spec-import.mjs`
Expected: FAIL — `parseMasterSpecImportRows is not defined` (or the export assignment throws `ReferenceError`).

- [ ] **Step 3: Implement `parseMasterSpecImportRows` and `planMasterSpecImport`**

In `Part1_Data.html`, add a clearly commented Master Spec Import block directly after `exportMasterSpecsCsv`.

`parseMasterSpecImportRows(headers, rows)`:
- Use `createColumnFinder(headers)` with aliases: `['Code','ID','ParamCode','ParameterCode']`, `['CTQ']`, `['ParameterName','Parameter','Name']`, `['Model']`, `['Station','Process']`, `['SpecType','LimitType']`, `['LSL','Lower']`, `['Nominal','Target']`, `['USL','Upper']`, `['Unit']`, `['TargetCpk','CpkTarget']`, `['Metrology','Gage']`, `['ControlPlanDoc','docRef']`, `['SamplingPlan']`, `['LimitsEffectiveFrom','EffectiveFrom']`, `['LimitRevisionCount']`, `['LimitsStatus']`, `['LimitsOwner']`, `['LimitsDueDate']`.
- Reject with `{row: i+2, reason}` when Code or ParameterName is blank, when a stated limit is non-numeric, when both LSL and USL are blank, or when LSL >= USL. Keep `sourceRow = i+2`.
- Uppercase/trim `code` and `model`; blank model stays `''`. Parse `ctq` from `Yes/No/true/false/1/0`, default `true`. Parse `TargetCpk` as a number, default `1.33`. Normalize `specType` per Global Constraints. Sanitize stated text values by prefixing a leading `=+-@` with `'`.
- `limitsProvisional` is `true`/`false` when `LimitsStatus` exists, otherwise `undefined`. `effectiveFrom` is the stated ISO date or `SPEC_BASELINE_EFFECTIVE`.

`planMasterSpecImport(headers, rows, masterSpecs, fileName)`:
- Parse first; carry `rejected` into the draft unchanged.
- Match by normalized `code|model` first, then by canonical `id` as a fallback, then add when neither matches; a row with blank `model` also tries the all-models spec for its code. Index existing specs once by both keys; do not match two different file rows to the same id. The approved design doc is authoritative where this plan and it disagree.
- Skip a row when its match key was already seen (increment `duplicateCount`). Build `models` from non-blank file models.
- For a match, merge `limitsProvisional` from the existing spec when the file did not state it, build a limit snapshot from stated fields, and normalize `specType` on both sides (`one-sided` → `upper`/`lower`/`two-sided` by which limits are present) before comparison. Call `applySpecLimitEdit(spec, limits, effectiveFrom, new Date().toISOString(), 'import')`. When it returns `rejected: true`, add to `draft.rejected` with a reason naming the effective date and the spec correction flow. When `outcome === 'revision'`, store `revisions` (the returned history) and `limitFields` (the last revision's limit fields) on the update.
- Compare only stated metadata fields (`name`, `station`, `unit`, `ctq`, `metrology`, `docRef`, `samplingPlan`, `limitsOwner`, `limitsDueDate`); add `changed` labels and the `provided` fields to the update when something differs, or increment `unchangedCount` when nothing differs and there is no revision.
- Unmatched rows go to `adds`; `keptIds` collects matched ids; `removed` is specs whose model is in `models`, whose id is not in `keptIds`, and whose model is non-blank. When `models` is empty, `removed` is empty.

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `node tools/test-master-spec-import.mjs`
Expected: PASS on all six tests.

- [ ] **Step 5: Checkpoint**

Only if the user asked for commits: `git add Part1_Data.html tools/test-master-spec-import.mjs && git commit -m "feat: parse and plan master spec CSV/Excel imports"`. Otherwise leave the files staged-free.

---

### Task 2: Apply the import draft without duplicating specs

**Files:**
- Modify: `Part1_Data.html` (same import block as Task 1)
- Test: `tools/test-master-spec-import.mjs`

**Interfaces:**
- Consumes: `parseMasterSpecImportRows`, `planMasterSpecImport`, `nextId`, `specLimitSnapshot` (Task 1 and existing helpers).
- Produces: `applyMasterSpecImportDraft(masterSpecs, draft, mode, stamp) -> { specs: object[], added: number, updated: number, removed: number }`, where `mode` is `'merge' | 'replace'`. `specs` is a new array; Cpk records are not an argument and are never modified.

- [ ] **Step 1: Write the failing commit tests**

Append to `tools/test-master-spec-import.mjs`:
```js
test('merge commit updates and adds without duplicating rows', () => {
  const base = [{ id:'SPEC-ZAVG', code:'ZAVG', model:'X4152', station:'Old', lsl:9.45, nominal:9.75, usl:10.05 }];
  const draft = {
    adds: [{ code:'NEW', name:'New', model:'X4152', effectiveFrom:'2000-01-01', provided:{} }],
    updates: [{ id:'SPEC-ZAVG', provided:{ station:'New' }, changed:['station'] }],
    keptIds:['SPEC-ZAVG'], removed:[], unchangedCount:0, duplicateCount:0, rejected:[]
  };
  const result = applyMasterSpecImportDraft(base, draft, 'merge', '2026-11-30T00:00:00.000Z');
  assert.equal(result.specs.length, 2);
  assert.equal(result.specs.filter((s) => s.id === 'SPEC-ZAVG').length, 1);
  assert.equal(result.specs.find((s) => s.id === 'SPEC-ZAVG').station, 'New');
  assert.equal(result.specs.filter((s) => s.code === 'NEW').length, 1);
  assert.match(result.specs.find((s) => s.code === 'NEW').id, /^SPEC-\d+$/);
});

test('replace commit only removes unmatched specs for file models', () => {
  const base = [
    { id:'SPEC-A', code:'A', model:'X4152' },
    { id:'SPEC-B', code:'B', model:'X4152' },
    { id:'SPEC-C', code:'C', model:'X3784' }
  ];
  const draft = {
    adds:[], updates:[], keptIds:['SPEC-A'], removed:[base[1]], unchangedCount:1, duplicateCount:0, rejected:[], models:['X4152']
  };
  const result = applyMasterSpecImportDraft(base, draft, 'replace', '2026-11-30T00:00:00.000Z');
  assert.deepEqual(result.specs.map((s) => s.id), ['SPEC-A', 'SPEC-C']);
  assert.equal(result.removed, 1);
});

test('replace commit deletes nothing when the file has no model', () => {
  const base = [{ id:'SPEC-A', code:'A', model:'X4152' }];
  const draft = { adds:[], updates:[], keptIds:[], removed:[], unchangedCount:0, duplicateCount:0, rejected:[], models:[] };
  const result = applyMasterSpecImportDraft(base, draft, 'replace', '2026-11-30T00:00:00.000Z');
  assert.deepEqual(result.specs.map((s) => s.id), ['SPEC-A']);
  assert.equal(result.removed, 0);
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `node tools/test-master-spec-import.mjs`
Expected: FAIL — `applyMasterSpecImportDraft is not defined`.

- [ ] **Step 3: Implement `applyMasterSpecImportDraft`**

In the import block of `Part1_Data.html`:
- Build a `Map` from `draft.updates` by `id`; `map(spec => ...)` over the current specs, returning each spec exactly once. For an update, spread `provided`, and when `revisions` is present also spread `limitFields` and set `revisions: update.revisions`.
- Assign ids to `adds` with `nextId('SPEC-', pool)` using a pool seeded with all current spec ids and extended as each add is created. Strip `provided`, `sourceRow` and `id` from the stored record. Give each add one revision: `{ id: '<newId>-R1', effectiveFrom: record.effectiveFrom, ...specLimitSnapshot(record), updatedAt: stamp, updatedBy: 'import' }`.
- Merge: return `[...adds, ...updated]`. Replace: when `draft.models` is non-empty return `[...adds, ...updated.filter(s => (draft.keptIds || []).includes(s.id))]` with `removed: draft.removed.length`; when `draft.models` is empty return `[...adds, ...updated]` with `removed: 0` (no model column means no deletion scope). Merge always reports `removed: 0`.
- Never read or write `cpkRecords`.

- [ ] **Step 4: Run all tests and confirm they pass**

Run: `node tools/test-master-spec-import.mjs`
Expected: PASS on all nine tests.

- [ ] **Step 5: Checkpoint**

Only if the user asked for commits: `git add Part1_Data.html tools/test-master-spec-import.mjs && git commit -m "feat: apply master spec imports without duplicating rows"`.

---

### Task 3: Add the toolbar button and extend the preview modal

**Files:**
- Modify: `Part5_Modules.html` at `ImportMergePreviewModal` (~2055–2218)
- Modify: `Part3_ViewsA.html` at the `CpkMasterSpecsView` signature (~4463) and specs toolbar (~4935–4950)

**Interfaces:**
- Consumes: nothing from Tasks 1–2 at this stage.
- Produces: `CpkMasterSpecsView` accepts `onImportMasterSpecs: (file: File) => void`. `ImportMergePreviewModal` additionally accepts `kind: 'cost' | 'feedback' | 'spec'` and optional `rejected: Array<{row:number, reason:string}>`.

- [ ] **Step 1: Extend `ImportMergePreviewModal` for specs**

In `Part5_Modules.html`, change the label expressions to cover `kind === 'spec'` with entity `master spec` / `master specs` and title `Master Specifications`. Add an optional rejected-rows panel after the samples list: when `rejected?.length` is non-zero, show `N row(s) rejected` and the first three `row — reason` strings. Keep the existing merge/replace cards, counts, delete warning and disabled-confirm behavior unchanged for cost and feedback.

- [ ] **Step 2: Add the button to the specs toolbar**

In `Part3_ViewsA.html`, add `onImportMasterSpecs` to the destructured props of `CpkMasterSpecsView`. In the non-matrix toolbar branch, insert between `Generate FFM Standard Specs` and `Export CSV` a `<label>` styled like the cost import label at `Part5_Modules.html:221–234`, with `Upload` icon, text `Import CSV / Excel`, `accept=".csv,.tsv,.txt,.xlsx,.xls"`, hidden input, and an `onChange` that passes the picked file to `onImportMasterSpecs` and resets `e.target.value`.

- [ ] **Step 3: Verify the sources still compile**

Run: `node tools/build.mjs`
Expected: `Bundle.html  ... KB compiled JS (build ...)` with no esbuild errors.

- [ ] **Step 4: Checkpoint**

Only if the user asked for commits: `git add Part5_Modules.html Part3_ViewsA.html && git commit -m "feat: add master spec import button and preview support"`.

---

### Task 4: Wire file reading, draft state, commit, and verify

**Files:**
- Modify: `Part2_App.html` (state ~381, handlers near `handleImportCostCsv` ~2636, call site ~4330, modal render ~4716–4786)
- Modify: `USER_GUIDE.md` section 5.9 (~127)
- Modify (generated): `Bundle.html`, `LocalPreview.html`

**Interfaces:**
- Consumes: `parseUploadedTabularFile` (existing), `planMasterSpecImport`, `applyMasterSpecImportDraft` (Tasks 1–2), the new `CpkMasterSpecsView` prop and modal `kind: 'spec'` (Task 3).
- Produces: `handleImportMasterSpecsCsv(file: File) -> Promise<void>`, `handleConfirmMasterSpecImport(mode: 'merge'|'replace') -> void`.

- [ ] **Step 1: Add draft state and file handler**

In `Part2_App.html`, add `const [masterSpecImportDraft, setMasterSpecImportDraft] = useState(null);` beside `feedbackImportDraft` (~381). Add `handleImportMasterSpecsCsv` beside `handleImportCostCsv`: call `parseUploadedTabularFile(file)` inside `try/catch`, reject an empty file with the toast used by the cost importer, call `planMasterSpecImport(headers, rows, masterSpecs, file.name)`, `setMasterSpecImportDraft(draft)`, and toast the rejection count when `draft.rejected.length > 0`.

- [ ] **Step 2: Add the confirm handler**

Add `handleConfirmMasterSpecImport(mode)`:
- Read the draft; return if null.
- Compute `const result = applyMasterSpecImportDraft(masterSpecs, draft, mode, new Date().toISOString());`, then `setMasterSpecs(result.specs)`. Use `result` for the toast counts so the numbers always match what was applied.
- Clear the draft and toast `Imported {fileName}: N added, N updated, N removed, N rejected` with a warning tone when any row was rejected.

- [ ] **Step 3: Pass the prop and render the modal**

At the `CpkMasterSpecsView` call site (~4330), pass `onImportMasterSpecs={handleImportMasterSpecsCsv}`. Beside the cost preview modal render (~4716–4786), render `<ImportMergePreviewModal kind="spec" fileName={masterSpecImportDraft.fileName} summary={{added, updated, removed, unchanged, duplicates}} samples={...} removedSamples={...} rejected={masterSpecImportDraft.rejected} onClose={() => setMasterSpecImportDraft(null)} onConfirm={handleConfirmMasterSpecImport} />` when the draft is non-null, with samples from the first three `adds`/`updates` labelled `Add`/`Update`.

- [ ] **Step 4: Document the button**

Add one sentence to `USER_GUIDE.md` section 5.9 after the Master Spec paragraph: the specs tab has `Import CSV / Excel` accepting CSV/Excel, shows a preview with merge/replace, and never deletes Cpk readings.

- [ ] **Step 5: Rebuild both outputs**

Run: `node tools/build.mjs` then `python build_local_preview.py`
Expected: both commands finish with no errors and both output files have a newer modification time.

- [ ] **Step 6: Verify in the browser**

Serve the repo root (for example `python -m http.server 8080`), open `LocalPreview.html`, go to Cpk & Master Specs → Master Specifications, click `Import CSV / Excel`, choose `FFM_Master_Specifications.csv`, and confirm:
- preview shows 61 row(s) considered, 0 added, 0 rejected, updates for metadata such as station, and no delete warning in merge mode;
- after `Merge`, the specs table still lists the X4152 specs exactly once and no console errors appear;
- switching to Replace in a fresh preview shows the explicit delete count before commit.

- [ ] **Step 7: Report the deployment boundary**

Tell the user the change is built and locally verified, and that `npx clasp push` / redeploy is deliberately not done. Ask before running it.

- [ ] **Step 8: Checkpoint**

Only if the user asked for commits: `git add Part2_App.html USER_GUIDE.md Bundle.html LocalPreview.html && git commit -m "feat: wire master spec CSV/Excel import"`.
