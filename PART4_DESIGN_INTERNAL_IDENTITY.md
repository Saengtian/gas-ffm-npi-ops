> **Superseded — do not implement.** The mode described here was removed from the
> deployed app: it let the browser name the actor, so any domain user could sign a
> gate as any roster member. See `docs/superpowers/specs/2026-12-01-trust-and-foundations-design.md`
> (decision D2) and `PRODUCT.md`. This file is kept as history only.

Internal Identity Mode Design
==============================

Goal: Allow the app to operate without Google Workspace email identity by using
internal roster member IDs for save/sign authorization, and suppress the
"roster entries have no email" banner when in internal mode.

Key design decisions:

1. Setting `identityMode` ('google' | 'internal') — default 'google' so existing
   deployments are unaffected.

2. In `identityMode === 'internal'`:
   a. The roster banner "X of Y roster entries have no email — those people
      cannot save a program or sign a gate" is suppressed entirely (mode always
   'hidden'). No email addresses are needed.
   b. A "Signing as: <member name>" dropdown appears in the top header, allowing
      the user to select any roster member. The selection is persisted in
      `cloudSync.selectedActorId`.
   c. Save authorization (`authorizeWorkspaceSave_`) finds the actor member by
      `actorId` (matching `member.id` from the payload) instead of matching
      Google `Session.getActiveUser().getEmail()` against `member.email`.
   d. Sign-off authorization (`foreignSignOffEdits_`) matches by member id
      instead of by name + Google email.
   e. The spreadsheet owner (determined by `ownerMemberId` setting) still has
      full rights to change the roster and programs.

3. Non-goals (keep Google behavior unchanged):
   a. `identityMode === 'google'` behaves exactly as before — Google email lookup,
      roster banner as-is, saves/signs by email match.
   b. No actual re-export/sync of emails happens internally.
   c. Mirror tabs / derived reports still rebuild from the store; they are
      unaffected.

4. Files changed:
   a. `Part1_Data.html`: Add `identityMode` to `APP_SETTINGS_DEFAULTS`, modify
      `normalizeAppSettings` to read it, modify `rosterBanner` to suppress in
      internal mode.
   b. `Code.js`: Add `identityMode` logic in `normalizeAppSettings_` (or wherever
      settings defaults are merged), modify `authorizeWorkspaceSave_` to accept
      optional `actorId` and use `rosterMemberFor_(members, null)` when internal
      (roster member lookup by id fallback), modify `saveWorkspaceState` to
      forward `identityMode` and payload without requiring Google email.
   c. `Part2_App.html`: Add header "Signing as" dropdown for internal mode,
      persist selection in cloudSync state, pass `identityMode` and `actorId`
      through payload.

5. Flow: User selects "Signing as: TM-01" from header → payload carries
   `teamMemberId: 'TM-01'` → server `authorizeWorkspaceSave_` looks up the
   roster member by id → if found, `ok: true` → save proceeds → mirror tabs
   rebuild normally.

6. Edge cases:
   - No member selected (actorId null/undefined): falls back to rejecting with
     "your account is not on the team roster" error, same as current Google mode.
   - Member selection changed mid-save: the new id is used; old selection is
     not carried forward unless explicitly re-selected.
   - Shared drive / script-property owner detection still works in Google mode
     only; internal mode has its own owner mechanism via `ownerMemberId` setting.
