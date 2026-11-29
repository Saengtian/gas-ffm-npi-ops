# P0 Authorization & Ownership Fix — Design

Date: 2026-11-29
Status: implemented (2026-11-29)

## Intent

Close a permission bypass in `authorizeWorkspaceSave_` and related helpers where a
non-owner can wipe owner-protected slices (products, settings, gate signatures)
by omitting them from a save payload, because the change-detection helpers treat
a missing slice as "no changes". Also make spreadsheet-owner detection work on
shared drives and gate the first seed.

## Goals

- A non-owner save that omits `products`, `settings`, or `gateRecords` is refused
  when that omission would remove or alter owner-protected data.
- Removing an entire gate (or the whole `gateRecords` slice) is detected as
  signature removals, so a colleague's signature cannot be erased silently.
- Spreadsheet-owner detection works when `ss.getOwner()` is unavailable (shared
  drives), via a configured fallback email.
- The first seed of an empty store is gated to the owner (or to anyone only when
  no owner can be determined at all).
- Read paths (`loadWorkspaceState`, `listStateRevisions`, `loadStateRevision`)
  never throw raw exceptions to the client.

## Non-goals

- No change to the happy-path save flow, conflict detection, or ledger logic.
- No new UI; refusal messages already exist.
- No change to roster permission model (roster already detects omissions).
- No migration of existing data.

## Constraints (from PRODUCT.md)

- Runs as accessing user; identity fail-closed already in place.
- Owner-gated changes for program/product/roster; approvers own their sign-offs.
- Append-only audit and sign-off records must not be weakened.
- GAS 6-minute execution limit; keep changes O(n) over slices.

## Approaches considered

1. **Treat omitted slices as empty in every change detector** (chosen). Make
   `changedProductEntries_` and `changedSettings_` mirror `changedProjects_` and
   `changedRosterEntries_`, which already coerce missing input to `[]`/`{}`.
   Smallest, consistent change; matches existing pattern.

2. **Reject any save whose payload omits a persisted slice.** Rejected: too
   strict — older clients and partial restores legitimately send subsets, and
   `PERSISTED_SLICES` already tolerates missing slices on read. Authorization
   should judge the *effect*, not the shape.

3. **Detect removals by diffing against the previous slice only at the top
   level.** Rejected: misses per-gate and per-signature removals; the existing
   `signOffSignatureEdits_` already walks the nested structure and just needs
   to also walk gates present in `previous` but absent in `next`.

## Design

### A. Change detectors (Code.js)

- `changedProductEntries_(previousProducts, nextProducts)`:
  - keep `if (!Array.isArray(previousProducts)) return [];` (nothing to protect)
  - replace `if (!Array.isArray(nextProducts)) return [];` with
    `const safeNext = Array.isArray(nextProducts) ? nextProducts : [];` and build
    `after` from `safeNext`. Result: an omitted `products` slice reports every
    previous product as deleted.

- `changedSettings_(previousSettings, nextSettings)`:
  - keep `if (!previousSettings || typeof previousSettings !== 'object') return [];`
  - replace `if (!nextSettings || typeof nextSettings !== 'object') return [];`
    with `const safeNext = (nextSettings && typeof nextSettings === 'object') ? nextSettings : {};`
    and use `safeNext` for keys/diff. Result: omitted settings reports all
    previous keys as changed.

- `changedRosterEntries_` already coerces both sides — no change.

### B. Signature removal detection (Code.js)

Rewrite `signOffSignatureEdits_` to iterate the **union** of project ids, line
keys, and gate ids from `previousGateRecords` and `nextGateRecords` (normalized
to `{}` when missing). For a gate present in `previous` but absent in `next`,
every approver in `before.approvers` with a decision in `DECISIONS` becomes a
`removal` edit. For a gate present in both, keep the existing decision-change
and per-approver removal logic. Short-circuit only when `previousGateRecords`
is falsy (nothing to remove).

`foreignSignOffEdits_` needs no change: it filters `signOffSignatureEdits_`
output by the actor's identity, so newly detected removals of colleagues are
refused automatically.

The call site in `saveWorkspaceState` passes `payload.gateRecords` (possibly
undefined); with the new normalization this is handled.

### C. Owner detection (Code.js)

- Add `CONFIG.OWNER_EMAIL` (default `''`).
- `spreadsheetOwnerEmail_(ss)`: try `ss.getOwner()`; on null/throw/empty, fall
  back to `String(CONFIG.OWNER_EMAIL || '')`, then to script property
  `FFM_OWNER_EMAIL` if present.
- `isSpreadsheetOwner_` unchanged (compares identity keys).

### D. First-seed gating (Code.js)

In `authorizeWorkspaceSave_`, replace `if (!previous) return allowed;` with:

- if `previous` is falsy:
  - compute `ownerKnown = !!spreadsheetOwnerEmail_(...)` (or CONFIG/script prop)
  - if `ownerKnown`: allow only when `isOwner` is true; otherwise return
    `{ ok: false, error: '...' }` explaining the store must be seeded by the
    spreadsheet owner.
  - if `!ownerKnown`: keep original behavior (allow), so deployments where the
    owner cannot be determined still bootstrap.

### E. Read-path safety (Code.js)

Wrap the bodies of `loadWorkspaceState`, `listStateRevisions`, and
`loadStateRevision` in `try/catch`. On catch, return a failure shape the client
already understands:
- `loadWorkspaceState` → `{ initialized: false, corrupted: false, userEmail,
  isOwner, sheetUrl, revision: 0, lastSavedAt: null, lastSavedBy: null,
  data: null, error: msg }`.
- `listStateRevisions` → `{ ok: false, error: msg, limit, current: null,
  revisions: [] }`.
- `loadStateRevision` → `{ ok: false, error: msg }`.

## What's left to the builder

- Exact refusal message wording for first-seed (minor).
- Whether to log refused seeds to AuditLog (recommend: yes, as `save_refused`).
- Whether `CONFIG.OWNER_EMAIL` should also be readable from a sheet tab
  (recommend: no — keep in config/properties to avoid tampering).

## Verification

- Manual: non-owner save omitting `products`/`settings`/`gateRecords` is refused.
- Manual: owner save with same omissions succeeds (owner bypass).
- Manual: shared-drive deployment with `CONFIG.OWNER_EMAIL` set recognizes owner.
- Manual: read paths return `{ ok:false, error }` instead of throwing when
  spreadsheet access fails.
- No change to existing save/restore/conflict flows.

## Approval

Awaiting human approval before implementation.