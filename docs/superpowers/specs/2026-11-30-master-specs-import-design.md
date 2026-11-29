# Master Specifications — CSV / Excel Import Button

Date: 2026-11-30
Status: awaiting approval

## Intent

Add an **Import CSV / Excel** button to the Master Specifications toolbar in the FFM NPI Ops app. The user pointed at `FFM_Master_Specifications.csv` (61 X4152 rows, 11 columns) and confirmed it is **actual data**, then asked specifically for a button to import Master Specifications.

The reason to build a file-picker flow (rather than just fixing the seed data) is that the 61 codes are already present in `INITIAL_MASTER_SPECS`; the button is for bringing future spec files in without hand-editing code, while keeping Cpk history intact.

## Goals

- Button beside `Generate FFM Standard Specs` / `Export CSV` / `Add Spec` in the specs sub-tab.
- Accept `.csv`, `.tsv`, `.txt`, `.xlsx`, `.xls` through the existing `parseUploadedTabularFile`.
- Accept both the provided 11-column shape and the app's current 17-column `Export CSV` shape.
- Show a preview before anything is written: added / updated / unchanged / rejected / duplicate, plus an explicit delete count in replace mode.
- Offer **Merge (upsert)** and **Replace specs for the file's models**, defaulting to merge.
- Preserve canonical `id`, revision history, and frozen Cpk limits.

## Non-goals / anti-goals

- No backend endpoint and no MasterSpecs sheet read-back.
- No changes to the seed data, the Cpk-readings importer, or the spec correction flow.
- Never silently overwrite limits on an existing effective date; never rewrite frozen Cpk records.
- No push/deploy as part of this change — that stays a separate, explicitly confirmed step.

## Constraints

- `Index.html` serves `Bundle.html`; `Part*.html` are the sources. Build with `node tools/build.mjs`, then `python build_local_preview.py`. Never hand-edit `Bundle.html` / `LocalPreview.html`.
- Excel parsing needs the GAS bridge (`getSheetJsSource`), so `.xlsx` cannot be verified in the local preview. CSV can.
- `id` is canonical; `code` is the human/matching key and is not unique across models. Practical business key is `code + model` (blank model = all models).
- Limits live in revisions (`SPEC_LIMIT_FIELDS`, `specLimitSnapshot`, `getSpecRevisions`). `applySpecLimitEdit` rejects a limit change on an already-used effective date.
- Existing single-spec delete also deletes that spec's Cpk records; bulk replace must not do that (see calls below).
- Known trap: the cost and feedback merge commits duplicate updated rows (`Part2_App.html:2837`, `:3267`). The spec commit must map by id and return each spec exactly once.

## Approaches considered

1. **Preview + upsert/replace (chosen).** File picker → parse/validate → preview → merge by `Code + Model` or replace for the file's models, with explicit delete count. Fits the existing cost/feedback import pattern and protects frozen limits. The user picked this.
2. **Direct import.** Commit on file selection with a toast. Much less code, but all 61 codes already exist and Cpk records freeze limits, so a silent overwrite is unsafe. Dropped.
3. **MasterSpecs sheet-tab sync.** Needs a new backend function and the sheet mirror lacks `ctq`, `specType`, `cpkTarget`, provisional status and revision detail. Dropped.

## Design

### Parsing and validation (new pure helper in `Part1_Data.html`, next to `exportMasterSpecsCsv`)

`parseMasterSpecImportRows(headers, rows)` returns `{ records, rejected }`:

- Column aliases cover both shapes: `Code`/`ParamCode`, `CTQ`, `ParameterName`/`Parameter`, `Model`, `Station`, `SpecType`, `LSL`, `Nominal`, `USL`, `Unit`, `TargetCpk`, plus optional `Metrology`, `ControlPlanDoc`/`docRef`, `SamplingPlan`, `LimitsEffectiveFrom`, `LimitRevisionCount`, `LimitsStatus`.
- Required per row: `Code` and `ParameterName`. Numeric limits and `TargetCpk` are parsed; blank limits become `null`. Non-numeric values, a two-sided row missing LSL or USL, and LSL ≥ USL are rejected with a row number and reason.
- Only fields actually stated in the file are included in `provided`; unspecified metadata (gage, doc, sampling plan, owner) is never blanked out on an update.
- Imported text is sanitized with the same formula-prefix rule used by `csvText` (no quotes stored).
- `LimitsEffectiveFrom` defaults to the baseline `2000-01-01` for the 11-column file so importing it does not create a new revision dated today.

### Draft and preview (`Part2_App.html`, `Part5_Modules.html`)

- New `masterSpecImportDraft` state alongside `costImportDraft`/`feedbackImportDraft`.
- `handleImportMasterSpecsCsv(file)` parses, then plans:
  - match by normalized `code + model` first, then by canonical `id` when the 17-column export supplies one;
  - skip duplicate file rows;
  - **unchanged** when limits/effective date match and metadata matches;
  - **update** for metadata-only differences, applying them without touching revisions;
  - **limit change on an existing effective date** → rejected with a reason pointing to the spec correction flow;
  - **new effective date with different limits** → staged as an appended revision;
  - **add** for unmatched codes.
- `removed` = specs for the file's models that the file does not contain.
- Reuse `ImportMergePreviewModal` with a new `kind: 'spec'` branch (entity labels, title) and an optional rejected-rows panel showing the first few reasons. No new modal component.
- Render the modal next to the cost/feedback preview modals.

### Commit (`Part2_App.html`)

- `applyMasterSpecDraft(draft, mode)` builds a Map of updates by id and returns `prev.map(...)` plus adds — each spec appears exactly once in both modes.
- Merge: update matched specs, add new ones, touch nothing else.
- Replace: keep matched specs (including unchanged), add new ones, drop only unmatched specs for the file's models.
- Add IDs use the existing `nextId('SPEC-', pool)`-style monotonic scheme; new limit revisions get `id: '<specId>-R<n>'`.
- `setMasterSpecs` triggers the existing debounced autosave; no extra save call.
- Toast reports added / updated / removed / rejected.

### UI (`Part3_ViewsA.html`, `Part2_App.html`)

- `CpkMasterSpecsView` gains an `onImportMasterSpecs` prop and an `Import CSV / Excel` button with a hidden file input in the specs toolbar, styled like `Export CSV`.
- `App` passes `handleImportMasterSpecsCsv` at the `CpkMasterSpecsView` call site.

### Verification

1. `node tools/build.mjs` and `python build_local_preview.py`.
2. Local preview → Cpk & Master Specs → Master Specifications tab → import `FFM_Master_Specifications.csv`. Expect 61 rows considered, no duplicates, metadata updates applied, no console errors, no revision added for unchanged limits, and the specs table still shows 61 X4152 rows plus the pre-existing library.
3. Confirm the app's own `Export CSV` file round-trips through the same importer.
4. Excel path is GAS-only; note that it is untested locally.
5. Deployment is a separate step after the user's go-ahead.

## Files to touch

1. `Part1_Data.html` — import row parser/normalizer beside `exportMasterSpecsCsv` (~6187).
2. `Part2_App.html` — draft state (~380), handler/commit beside the cost import (~2636–2856), prop (~4330), modal render (~4716–4786).
3. `Part3_ViewsA.html` — view prop (~4463) and specs toolbar (~4935–4950).
4. `Part5_Modules.html` — extend `ImportMergePreviewModal` (~2055–2218).
5. `USER_GUIDE.md` — one line documenting the button.
6. `Bundle.html` / `LocalPreview.html` — generated only.

## Calls made here (builder may treat as decided)

- Baseline effective date `2000-01-01` for files without one, matching the seeded specs.
- `one-sided` with only USL → `upper`; only LSL → `lower`; both present → `two-sided`. This matches how `computeCapabilityStats` and `specLimitText` already evaluate limits.
- Replace deletes specs only for models present in the file, and **does not delete Cpk records**; orphaned readings surface in Data Quality instead of being lost.
- A limit change at an existing effective date is rejected in the preview rather than auto-corrected.
- `LimitRevisionCount` is treated as informational; revisions are derived from effective date + limit snapshot.
- The shared preview modal is extended rather than cloned.

## What is left to the builder

- Exact JSX and Tailwind classes, the ordering of preview counts, and the specific rejected-row copy are implementation details.
- Keep the change inside the files listed above; do not hand-edit generated bundles.
