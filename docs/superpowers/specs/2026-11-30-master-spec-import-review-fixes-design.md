# Master Spec Import — Post-Review Fixes Design

**Date:** 2026-11-30
**Status:** Proposed — awaiting approval
**Related spec:** `docs/superpowers/specs/2026-11-30-master-specs-import-design.md`
**Related plan:** `docs/superpowers/plans/2026-11-30-master-specs-import.md`

## Context

The Master Specifications CSV/Excel importer was implemented, verified, and deployed to the public Apps Script web app as version 6. A two-axis code review then found no blockers, but did find several should-fix issues:

- The implementation matches by canonical `ID` before business key, while the approved design says business key first. The implementation plan currently contradicts the design.
- `provided.specType` is always set, even when neither a `SpecType` column nor a value was supplied.
- The confirm handler computes the commit from a captured `masterSpecs` value instead of the latest state.
- `SpecCorrectionModal` calls `useModalA11y(onCancel)` twice.
- There is no explicit test proving a spec import commit carries no Cpk records.

The user chose the approved design's **business-key-first** rule and asked to fix **all should-fix** items.

## Goals

1. Make implementation, plan, and approved spec agree on spec identity.
2. Restore the `provided` contract: only fields stated by the file are marked as provided.
3. Make the import commit resilient to intervening master-spec state changes.
4. Remove the duplicate accessibility hook call.
5. Add a direct regression test for the no-Cpk-mutation guarantee.
6. Re-verify and redeploy to the same public `@5` deployment.

## Non-goals

- No behavior changes to Merge/Upsert vs Replace semantics, delete scope, effective-date rules, revision preservation, or rejected-row handling.
- No changes to the shared import modal's cost/feedback behavior.
- No fixes for the review NITs: accept-list inconsistency, error-toast wording, preview sample cap, or the environment-specific esbuild fallback path.
- No new commit or baseline creation.

## Decisions

### 1. Spec identity: business key first, ID fallback

In `planMasterSpecImport`, match each row in this order:

1. Normalized `code + model`, including the existing blank-model fallback to a code whose model is blank.
2. Canonical `ID` only when no business-key match exists.
3. Otherwise, treat the row as an add.

Normalization stays as today: trim/uppercase model, case-insensitive code comparison, and blank model meaning "all models".

Duplicate detection follows the resolved match: two rows resolving to the same spec are duplicates; two unmatched rows with the same normalized business key are duplicates.

The implementation plan will be corrected to state this order so it agrees with the approved design.

**Why:** The design doc is the approved source of truth. A canonical ID in an export should not redirect a row away from the spec identified by its business key if the two disagree; that would silently update the wrong spec after edits or renames.

### 2. `provided.specType` only when stated

`parseMasterSpecImportRows` will still derive an effective `specType` from `SpecType` or from present `LSL`/`USL` values, because limit comparison needs it. It will only add `specType` to `record.provided` when the file actually supplies a non-empty `SpecType` column value.

This keeps the file-derived value for limit snapshots while honoring the contract that `provided` contains only stated fields.

### 3. Functional commit against latest state

`handleConfirmMasterSpecImport` will call:

```js
setMasterSpecs((prev) => applyMasterSpecImportDraft(prev, draft, mode, stamp).specs);
```

The toast counts will be derived from the preview draft (`adds.length`, `updates.length`, and `removed.length` for replace), matching the cost-import pattern and avoiding a stale `masterSpecs` closure.

**Trade-off:** If another edit lands while the preview is open, the commit applies to the latest specs but the toast still reports the previewed counts. This matches the existing cost importer and is preferable to overwriting concurrent edits.

### 4. Remove duplicate hook call

Delete the second `useModalA11y(onCancel)` in `SpecCorrectionModal`.

### 5. Add no-Cpk-mutation test

Add a test asserting that `applyMasterSpecImportDraft` returns only `specs`, `added`, `updated`, and `removed`, with no Cpk record payload or Cpk-related keys, and that it does not mutate the input spec array entries.

This directly hardens the approved anti-goal that spec import never deletes or rewrites Cpk records.

## Files to change

- `Part1_Data.html` — match priority and `provided.specType`.
- `Part2_App.html` — functional `setMasterSpecs` commit and draft-derived toast counts.
- `Part5_Modules.html` — remove duplicate `useModalA11y` call.
- `tools/test-master-spec-import.mjs` — identity-priority test, `provided.specType` test, no-Cpk-mutation test.
- `docs/superpowers/plans/2026-11-30-master-specs-import.md` — align identity rule with the approved design.

`USER_GUIDE.md` needs no change: user-visible behavior is unchanged.

## Verification

1. `node tools/test-master-spec-import.mjs` — all tests pass, including the three new tests.
2. `node tools/build.mjs` — rebuild `Bundle.html`.
3. `python build_local_preview.py` — rebuild `LocalPreview.html`.
4. Local browser check of `LocalPreview.html`:
   - Provided CSV still previews as 61 considered / 0 added / 53 updated / 8 unchanged / 0 rejected.
   - A crafted 17-column row with conflicting `ID` and `Code`/`Model` previews as an update to the business-key match.
   - Merge still commits without console errors.
5. If all checks pass: `npx clasp push --force`, `npx clasp create-version <message>`, then update the existing `@5` public deployment to the new version and open the web app URL.

## Risks

- Changing match priority could alter behavior for 17-column exports where `ID` and business key disagree. That is the intended correction, and the new targeted test will pin it.
- The functional state updater means the toast counts come from the preview draft, not a recomputation against concurrent edits. Accepted for consistency with the existing cost importer.
- A further redeploy is required; the currently deployed version 6 remains live until then.
