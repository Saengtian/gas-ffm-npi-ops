# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: the NPI engineer driving programs through the nine gates. They open the app to move programs forward, update tasks and build matrices, and keep gate evidence current.

The current implementation also serves functional approvers recording gate sign-offs, production/quality staff logging runs and Cpk data, and managers reading period reports. Those audiences are observed in the code but were not separately confirmed as primary users.

## Product Purpose

A single live command center for FDB fan-assembly NPI programs: programs, tasks, production records, gate status, cost-saving items, and customer feedback are kept in sync in one place instead of being split across a spreadsheet and email. Success, in the user's terms, is that those areas stay in sync in one place.

## Positioning

One live command center for NPI programs across all nine gates. Competing workflow tools could not claim that the same shared state drives the gate board, production records, Cpk view, and period reports. Other capabilities exist, but this is the chosen differentiator.

## Operating Context

- Deployed as a Google Apps Script web app for NMB-Minebea Thai Ltd.; access is restricted to the deploying Workspace domain and the app requires a Google identity to load.
- Backed by a Google Sheet with an authoritative state store, derived human-readable mirror tabs, an audit log, and an append-only gate sign-off ledger.
- Users can also work from the Sheet via the custom "FFM NPI Ops" menu: open the web app, refresh mirror tabs, verify/setup tabs, protect managed tabs, and manage the daily state backup.
- Nine gates: G1 Preparing, G2 BBR, G3 BRR, G4 MBO & OK2B, G5 Main Build, G6 Final Insp., G7 Shipment, G8 FATP MIH, G9 PBR.
- Time zone: Asia/Bangkok.

## Capabilities and Constraints

Binding constraints for all future work, confirmed by the user:

- Domain-only access (`@minebea.co.th`) and a signed-in Google identity; no anonymous fallback for attribution.
- Gate sign-offs stamped with the real Google session identity, and append-only audit and sign-off records.
- Model-owner permissions governing program, product, and roster changes.
- Daily state backups.

Current implementation facts that future work must respect:

- State is persisted losslessly in `_FFM_STATE_STORE`, auto-chunked at 40,000 characters per cell to stay under the Sheets cell limit.
- Human-readable mirror tabs are derived reports, rebuilt on demand or explicit save — never on the debounced autosave path. Mirror revision and refresh time are displayed so staleness is visible.
- Saves are serialized with `LockService`, use revision-based detection on the first attempt, silently retry a stale save once with the browser's payload (last write wins, no dialog), and write sign-off ledger rows before committing the state store.
- Sign-off ledger reconciliation can detect and report gaps left by older revisions or hand edits.
- State history keeps a bounded number of prior revisions; backups keep a bounded number of dated files plus pre-restore snapshots.
- The web app runs as the accessing user, so managed tabs use warning-only protection rather than a hard block.

## Brand Commitments

- Product name: FFM NPI Ops.
- Organization: NMB-Minebea Thai Ltd.
- Planning vocabulary already in use: "program", "gate", "build matrix", "sign-off", "mirror tab", "state store", "Cpk dashboard".

## Evidence on Hand

- `Code.js` — backend entry points, persistence, permissions, ledger, backup, and restore logic; its header records the sheet ID, script ID, and web app URL.
- `Index.html`, `Part1_Data.html`, `Part2_App.html`, `Part3_ViewsA.html`, `Part4_ViewsB.html`, `Part5_Modules.html`, `Part6_Reports.html`, `Styles.html`, `Bundle.html`, `Icons.html`, `SheetJs.html` — the current client implementation.
- `appsscript.json` and `.clasp.json` — deployment configuration and script binding.
- Absent: any issue tracker, spec/PRD document, documented coding standards, or git history in this workspace. Do not fabricate a spec, issue reference, or commit history for future work.

## Product Principles

1. One source of truth: programs, tasks, production, gates, cost, and feedback stay in sync in one place.
2. Identity is evidence: saves and gate decisions are attributed to the signed-in account, never to a deployer fallback.
3. History is append-only: audit and sign-off records are evidence, not editable summaries.
4. Ownership gates change: model owners control program and roster changes; approvers control their own sign-offs.
5. Recovery is planned: bounded state history and daily backups exist, and derived mirrors show when they are stale.
