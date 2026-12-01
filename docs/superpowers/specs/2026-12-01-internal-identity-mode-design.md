# Design: Internal Identity Mode — roster member id replaces Google email

Date: 2026-12-01

## Intent

Allow the app to operate without Google Workspace email identity by using
internal roster member IDs for save/sign authorization, and suppress the
"roster entries have no email" banner when in internal mode.

The design goal: set `identityMode: 'internal'` so all 22 seeded roster
entries (TM-01..TM-22, all with `email:""`) work without a Google email
address. The roster banner goes away, and saves/gate-signs authorize by the
member selected from a header dropdown — everything stays inside the app.

## Decided behavior

### `identityMode` setting ('google' | 'internal')

- **Default** `'google'`: existing Google Workspace email flow unchanged.
  The roster banner shows when any roster entry lacks a non-empty `email`;
  save/sign authorization matches `member.email` via `Session.getActiveUser()`.

- **`'internal'`**: 
  - The roster email banner is **suppressed entirely** — the app has no
    email requirement, no Google sign-in dependency.
  - A **"Signing as"** dropdown appears in the top header, allowing the
    user to select any roster member by `id`. The selection is persisted
    to `cloudSync.selectedActorId` and localStorage (`ffm-selected-actor`).
  - Save authorization (`authorizeWorkspaceSave_`) finds the actor member
    by `actorId` (matching `member.id` from the payload) instead of
    matching Google `Session.getActiveUser().getEmail()` against
    `member.email`.
  - Sign-off authorization (`foreignSignOffEdits_`) matches by member id
    instead of by name + Google email.
  - Workspace owner rights are designated via `ownerMemberId` setting; the
    designated owner can change the roster, settings, and products.
  - In `'internal'` mode, `saveWorkspaceState` carries `teamMemberId` (the
    selected actor's `id`) instead of reading `getActiveUserEmail_()`.
  - `'internal'` mode builds and deploys without a Google Workspace
    account; the sheet still stores state but identity is by internal id.

### `ownerMemberId` setting

- In `'internal'` mode, the owner can change the roster and products.
- Empty `ownerMemberId` means no designated owner; anyone may seed an
  empty store.
- In `'google'` mode, `ownerMemberId` is ignored.

### Non-goals (Google behavior unchanged)

- `identityMode === 'google'` behaves exactly as before.
- No actual re-export/sync of emails happens internally.
- Mirror tabs / derived reports still rebuild from the store; unaffected.
- Shared drive / script-property owner detection still works in Google mode
  only; internal mode has its own owner mechanism via `ownerMemberId`.

## Files changed

| File | Change |
|------|--------|
| `Part1_Data.html` | Added `identityMode: 'google'` and `ownerMemberId: ''` to `APP_SETTINGS_DEFAULTS`; `normalizeAppSettings` reads both; `rosterBanner` suppresses `{ mode: 'hidden', missing: [] }` when `isInternalIdentity(settings)`. |
| `Code.js` | Added `rosterMemberForId_()` (lookup by `member.id`); `rosterMemberForActor_()` dispatches to id‑lookup in internal mode; `authorizeWorkspaceSave_()` accepts `actorId` + `identityMode` + `ownerMemberId` and authorizes by member.id in internal mode; `foreignSignOffEdits_()` accepts `actorMemberId`; `saveWorkspaceState()` allows internal mode without Google email; attribution uses `'team:' + actorId`. |
| `Part2_App.html` | `cloudSync` state adds `identityMode: 'google'` and `selectedActorId: ''`; header gains **"Signing as"** dropdown for internal mode; `buildWorkspacePayload` carries `teamMemberId` when internal; `selectedActorId` persisted to localStorage. |
| `Part5_Modules.html` | New **Identity Mode** section in `SettingsView`: toggle `google` / `internal`; if `internal`, show `ownerMemberId` dropdown. |
| `PART4_DESIGN_INTERNAL_IDENTITY.md` | Initial design reference (kept for audit). |

## Approaches considered (rejected)

1. **Auto‑seed internal emails** — give every roster entry a synthetic
   address like `TM-01@internal.local`. Rejected: the Google user's real
   email still wouldn't match, so saves/signs would stay broken; only
   fixed the cosmetic banner.

2. **Suppress banner only** — hide the roster‑banner when not in GAS
   mode. Rejected: leaves the actual save/sign restriction in place; a
   user in internal mode still can't save or sign without an identity
   mechanism.

3. **Internal identity mode (chosen)** — new `identityMode` setting,
   header dropdown, authorization by `member.id`, owner via `ownerMemberId`.
   Supports running completely without Google Workspace sign-in.

## Review focus

- The roster banner truly vanishes when `identityMode: 'internal'` is set.
- A roster member can be selected in the header and saves proceed.
- Gate signatures are accepted from the selected member, not the signed‑in user.
- The designated owner (`ownerMemberId`) can change the roster and settings.
- `identityMode: 'google'` produces behavior identical to the pre‑change state.