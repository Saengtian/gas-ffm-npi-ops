# Team & Product Assignment Master — Design (short)

## Intent / why

The Sheet has no human-readable table for the two master-data slices that decide who owns a model: `teamMembers` (the roster in **Team & Workload**) and `products` (the **Product Master** PL/PE registry). Everything else in the workspace has a mirror tab. The user asked for a "team and workload table backend" and clarified it is a **Master of team and Product assignment** — one place in the backend to read who is on the team and what they carry.

## Goals

- Add one derived Sheet tab that answers "who is on the team, and which models do they own?", combining the roster and the Product Master.
- Rebuild it on the existing mirror-refresh path, under the same script lock and freshness stamp as the other mirror tabs.

## Non-goals

- No two-way editing: the Sheet tab stays a derived report, not a source of truth.
- No workload numbers in the tab. In the app, workload is derived at render time (`computeTeamWorkload`) from tasks, gate records and schedule overrides; duplicating those rules in Apps Script would create a second definition that can drift. The app remains the only place workload is computed.
- No changes to the persisted slices, permission rules, save path, audit log or sign-off ledger.

## Anti-goals

- A Sheet tab someone edits expecting the app to follow it. That would need header mapping, validation and new ownership rules, and would contradict the existing owner-only rule for roster and Product Master changes.
- A second workload implementation in `Code.js`.

## Constraints

- `Code.js` cannot read the client files (`Part1_Data.html`); any labels repeated here need a comment saying why.
- Mirrors are rebuilt from `_FFM_STATE_STORE` only, never from a client payload (`refreshMirrorSheets` → `syncMirrorSheets_`).
- `syncMirrorSheets_` has a 5-minute budget and writes rows through `safeSheetRow_` (formula-injection guard).
- The web app runs as the accessing user (`executeAs USER_ACCESSING`); the tab is created on demand like the other mirrors.

## Approaches

1. **Derived master tab (chosen).** Add `TeamProductMaster` to `syncMirrorSheets_` and to `ensureAllTabs_`. Low risk, no new import or permission path, consistent with every other mirror. A reader cannot edit assignments here.
2. **Sheet as source of truth.** Maintain team and assignments in the Sheet, preview and import back into the workspace like the Cost sheet sync. Needs header aliases, validation, a rule for deleted rows, and an exception to the owner-only permission rule. Rejected for now: more moving parts, and the app already has working editors for both slices.
3. **App-only (no tab).** No backend change. Rejected: leaves the requested table absent.

## Decided how (my calls)

- One tab, `TeamProductMaster`, in **long format**: one row per (member, model) assignment, so a reader can filter by model to find its PL/PE or by member to see their portfolio.
- Columns: `MemberID`, `Name`, `Role`, `ReportsTo`, `Email`, `Model`, `AssignmentSource`, `AssignmentType`, `ProgramCount`.
  - `AssignmentSource`: `ProductMaster`, `TeamRoster`, `External`, or `None`.
  - `AssignmentType`: `PL`, `PE`, `Owned`, `External`, or blank.
  - `ReportsTo` shows the manager's name (fallback: id) so the row reads on its own.
  - `ProgramCount` counts programs whose model matches the row's model.
- A member with no assignments still gets one row (`AssignmentSource = None`) so the tab is a complete team list.
- Models come from: Product Master rows where `pl`/`pe` equal the member id, the roster's `products`, and `externalProducts`. Duplicates are dropped per (member, model, type, source); model keys are normalised the same way `identityKey_` already normalises them in `Code.js`.
- Tab header styling, frozen first row, batching and the injection guard are exactly the same as the other `writeTable` calls.
- The header comment in `Code.js` gains this tab in the mirror list.

## What's left to the builder

- A short implementation plan (writing-plans): exact edits in `Code.js`, a small Node test in `tools/` following the existing `test-*.mjs` pattern, and a manual Sheet verification of the rebuilt tab.
- No deployment or spreadsheet-permission changes are part of this change.
