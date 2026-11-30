# Design: Derived-warning banner on Google Sheet mirror tabs

Date: 2026-11-30
Status: Approved

## Intent and why

Users saw `Sheet Synced · Rev #27` but edited `Projects` / `Tasks` in the Google Sheet and expected those edits to reach the web app, and expected web edits to appear in those tabs immediately. Neither happens by design: the web app reads and writes only `_FFM_STATE_STORE`; `Projects`, `Tasks`, `ProductionRecords`, `MasterSpecs`, `CpkRecords`, `CostProjects` and `CustomerFeedback` are derived reports rebuilt from that store. The warning must appear where the mistake happens — when a mirror tab is opened.

## Goals

- Every derived mirror tab shows a visible, permanent warning above its headers.
- The warning survives every rebuild performed by `syncMirrorSheets_()`.
- The warning states the source of truth and the refresh path.

## Non-goals

- No import of edits from mirror tabs back into the web app state.
- No change to `_FFM_STATE_STORE`, sign-off logic, autosave, conflict handling or the cloud-status indicator.
- No change to the web app UI or compiled bundle.

## Anti-goals

- Do not hide or alter the data rows.
- Do not break the daily state backup or the external cost-sheet import.

## Constraints

- `syncMirrorSheets_()` is the only writer of the seven mirror tabs; `writeTable()` currently writes headers at row 1 and data from row 2.
- `previewCostSheetSync()` expects row 1 to be headers on whatever sheet/tab the user selects. A user could point it at the internal `CostProjects` tab, so the row shift is a known, documented trade-off.
- Only `Code.js` needs to change; the web bundle does not.

## Approaches considered

1. **Visible banner row (chosen).** Row 1 becomes a highlighted warning; headers move to row 2, data starts at row 3, two frozen rows. Impossible to miss when the tab opens. Trade-off: external readers that assume row-1 headers on an internal mirror tab must be adjusted.
2. **Tab colour + A1 cell note.** No row shift, but subtle: a user can still edit the wrong cell without hovering.
3. **Rename tabs with a `· derived` marker.** Visible in the tab bar but breaks exact tab-name lookups and familiar names. Rejected.

## Decided details

- Add a `MIRROR_WARNING_TEXT` constant, with meaning: "DERIVED VIEW — edits here are not saved back to the web app. Source of truth: `_FFM_STATE_STORE`. Refresh with the web app **Sync** button, or the Sheet menu **FFM NPI Ops → Refresh Mirror Tabs…**."
- In `writeTable()` inside `syncMirrorSheets_()`: after `clearContents()`, write the warning to row 1 with amber background and dark-amber bold text, write the real headers to row 2, write data from row 3, and freeze the first two rows.
- Apply uniformly to all seven mirror tabs; no per-tab special cases.
- Update the `Code.js` persistence-architecture comment to mention the banner row.
- After implementation: `clasp push --force`, then redeploy the existing web-app deployment ID so the URL is preserved (expected `@9`), then verify one mirror tab visually.

## Left to the builder

- Exact warning wording, as long as it keeps the stated meaning.
- Whether to also set an amber tab colour; default is no, since the banner already makes the state visible.
- Verification steps: confirm row 1 warning, row 2 headers, row 3 data, frozen rows, and that a second refresh does not duplicate or leave stale rows.
