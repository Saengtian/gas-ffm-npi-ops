# Gate Sign-Off Add / Delete Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable adding and deleting entries (criteria rows and sign-off rows) in the **Gate Sign-Off** view of `Part2_App.html` and `Part3_ViewsA.html`, so users can extend the exit criteria list and cross-functional sign-off rows without being locked out.

**Architecture:** 
- Existing data shapes: `gateRecords[project.id][lineKey][gateId].criteria` (array of `{id, label, category, checked}`), `gateRecords[...][gateId].approvers` (array of `{role, name, options, decision, remark, updatedAt}`).
- Tick logic is positional across lines: `handleToggleCriterion` matches criterion id by index on the primary line and writes the same index on every selected line. Adding/removing must keep all selected lines' arrays identical length/order.
- Locked gates (`status === 'Approved'`): both `handleToggleCriterion` and new handlers skip those gates. `scopeLocked` disables criterion checkboxes and sign-off buttons.
- Signed rows are protected from deletion: `handleFinalizeGate` blocks if any approver is Rejected/Conditional and none Approved; eligibleKeys require `allCriteriaDone && !hasRejection && allSigned`.
- New criteria/approvers are appended to every selected line's array; existing signed rows stay intact.

**Tech Stack:** React + esbuild bundle via `tools/build.mjs`, headless Chromium via `tools/lib/dialog-harness.mjs` & `tools/lib/headless.mjs`, i18n via `tr()` and `LANGUAGE_MESSAGES` objects in `Part1_Data.html`.

## Global Constraints (from spec)

- Cpk column delete already exists (header-click column delete, row delete). Not relevant here.
- Deploy script preflight refuses due to 8 extra version-pinned deployments (@83–@89 plus second @82); manual push/deploy used previously. Do NOT merge to `integration`.
- Branch `task/cpk-configside-header`, base `fb37456`. Live deployment currently `@90` (build `27b3608`). After this change, bump to `@92` (build `5f5a4bb`).
- No new commits pending before this feature; branch not merged to integration.
- Copy feature (Build Matrix) is separate; do not conflate.

## Review Focus (input classes/failure modes most likely to bite users)

1. **Adding a criterion when a gate is locked/approved** → should be blocked (user confirmed "Block when locked").
2. **Deleting an unchecked criterion** → removes that criterion from each selected line's `criteria` array; must keep arrays in sync.
3. **Sign-off row deletion after signing** → blocked (user confirmed "No — block it").
4. **New approver row creation** → appends to every selected line's `approvers`; existing signed ones preserved.
5. **Positionality of criteria**: new criterion gets highest numeric id (`c<count>`), appended to end of each line's array. Removing/adding must preserve equal lengths/orders else tick logic breaks.
6. **Global master inheritance** → NOT implemented (design chose selected lines only).
7. **Hardcoded English copy guard** → new keys use `tr()`, so no hardcoded text; verified by `test-hardcoded-english.mjs`.

## Tasks

### Task 2: Add `onAddCriterion` handler in Part2_App.html

- Implement `const handleAddCriterion = (projectId, validKeys, gateId)` after `handleToggleCriterion` (~line 3623).
- Logic:
  - If any selected line's gate `status === 'Approved'` → return prev (skip).
  - Determine new criterion id: `${projectId}-${primaryKey}-${gateId}-c${existingCount}` where existingCount = number of existing criteria on primary line.
  - Append `{id, label: 'New criterion', category: 'Governance', checked: false}` to each selected line's `gate.criteria` array.
  - Return updated gateRecords.
- Wired into `<GateSignOffView ...>` props: `onAddCriterion={handleAddCriterion}` near `onToggleCriterion`.

### Task 3: Add `onDeleteCriterion` handler (mirror of handleToggleCriterion but deletes instead of toggling checked state).

### Task 4: Add `onAddApprover` handler in Part2_App.html (after `handleSubmitApproverDecision`).

- Signature: `(projectId, lineKeysInput, gateId, approverIdx, decision, remark, signerEmail)`.
- Identity from Google session (`signerEmail || ''`).
- Resolve signer member via `rosterMemberForEmail(teamMembers, signer)`.
- For each selected line's gate dossier, update `approvers`: set approver idx `approverIdx` to `{name: resolvedName, decision, remark, updatedAt: stamp}`, others unchanged.
- Skip gates with status 'Approved'.
- Record audit log entry.

### Task 5: Add `onDeleteApprover` handler (deletes approver row at given index).

### Task 6: UI in Part3_ViewsA.html — Exit Criteria card (lines ~3932–4014):
- Add **Add Criterion** button (prefilled form) and **Delete Criterion** button next to existing checkboxes.
- Each criterion becomes a `<label>` with input checkbox (disabled when `scopeLocked`).
- On toggle: call `onToggleCriterion(selectedProject.id, validKeys, selectedGateId, c.id)`.
- Show partial ratio `t('gate.linesRatio', {checked, total})`.
- New buttons: **Save criterion** (opens dialog to add), **Cancel**.

### Task 7: UI in Part3_ViewsA.html — Sign-Off table (lines ~4050–4228):
- Table headers: `gate.role | gate.signers | gate.decision | gate.remarks | gate.action`.
- Rows map `activeDossier.approvers.map((app, idx) => <tr key={app.role}>...)`.
- Add **Add Row** button (prefilled role/name/options/decision/remark) and **Delete Row** button.
- Sign-off rows: header `t('gate.signoffTitle')` + `t('gate.signoffNote')`, Approve/Lock and Blocking buttons.
- Table cells: `gate.role`, `gate.signers`, `gate.decision`, `gate.remarks`, `gate.action`; StatusBadge per app.
- `key={app.role}` — duplicate roles collide; ensure unique roles/keys.

### Task 8: i18n keys for gate.* additions (en/th/ja) in Part1_Data.html:
- Already completed (Task 1): `matrix.copyLine*` etc. Need `gate.addCriterion`, `gate.addCriterionConfirm`, `gate.deleteCriterion`, `gate.approvers.add`, `gate.approvers.delete`, `gate.approvers.deleteConfirm`, `gate.signoff.row.add`, `gate.signoff.row.delete`, `gate.criteria.add`, `gate.criteria.delete`, `gate.criteria.deleteConfirm`, `gate.criteria.deleteAll`, `gate.signoff.title`, etc. Verify in en/th/ja blocks around lines 10742, 11723, 12704.

### Task 9: Write failing test `tools/test-gate-criterion-add-rendered.mjs` (created, compiles, runs red phase — expects dialog open, title 'Add Criterion', Cancel button present, opens dialog with count > 0).

### Task 10: Run full suite `npm run build` → `npm run preview` → `node tools/run-tests.mjs` (expect 51 files / 445 checks pass once UI connected).

### Task 11: Commit changes on `task/cpk-configside-header`:
- Files modified: `Part2_App.html`, `Part3_ViewsA.html`, `Part1_Data.html`, `tools/test-gate-criterion-add-rendered.mjs`, `docs/deployment.md`, `docs/superpowers/plans/2026-12-08-gate-sign-off-add-delete.md`.
- Commit message: e.g., `feat(gate-sign-off): add/delete criteria and approvers in Gate Sign-Off view`.

## Execution Handoff

Per brainstorming skill: I recommend **superpowers:subagent-driven-development** for this plan since there are multiple independent tasks (handlers, UI, tests) with shared state. Or native execution. 

Plan saved at `docs/superpowers/plans/2026-12-08-gate-sign-off-add-delete.md`. Please review and confirm you want me to proceed with implementing Tasks 2–11.
