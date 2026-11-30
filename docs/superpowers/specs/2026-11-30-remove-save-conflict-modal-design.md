# Design: Remove the save-conflict modal (silent last-write-wins)

Date: 2026-11-30

## Intent

The deployed web app shows a blocking "Save conflict / Their save · Rev #16" modal when
another user saved to `_FFM_STATE_STORE` while this browser had unsaved edits. The user
does not want this dialog at all. The underlying revision check still exists, so one
side of the race must lose without asking.

## Decided behavior

- When the server replies `ok: false, conflict: true`, the client immediately retries
  the same payload as an unconditional save (`expectedRevision` omitted). The server
  already treats a missing revision as "write unconditionally", so no backend change
  is required.
- The browser's edits win, matching the current "Keep my version" button. No modal,
  no conflict toast, no paused autosave, no disabled restore.
- Normal (non-conflicting) saves keep the revision check, so accidental stale writes
  are still detected on the first attempt; only the retry bypasses it.
- Trade-off, accepted for this change: another user's save that landed between this
  browser's load and its save is overwritten with no prompt. A normal "Synced to
  Google Sheet (Rev #…)" toast still confirms the commit.

## Goals / non-goals

- Goals: no conflict modal in the deployed UI; unsaved browser edits always commit;
  autosave, restore, and manual Save continue to work.
- Non-goals: no merge algorithm, no cross-tab coordination, no change to the server's
  revision arithmetic, sign-off ledger, or mirror tabs.
- Anti-goals: never silently discard the current browser's edits and never leave a
  save permanently blocked waiting for a choice that can no longer be made.

## Approaches considered

1. **Silent force-retry on conflict (chosen).** One small client change: on conflict,
   resend the same payload without an expected revision. Keeps first-attempt stale
   detection and requires no backend change. Cost: the other user's intervening save
   is overwritten without a prompt.
2. **Delete the server revision check entirely.** Every save becomes unconditional.
   Simpler server code but removes stale-write detection from restore/history paths
   too, which is a wider change than asked for. Rejected.
3. **Auto-load the other version and discard local edits.** No data loss for the
   other user but silently throws away what the person in front of the screen typed.
   Rejected: the user's own work should survive.

## Files touched

- `Part2_App.html`: remove conflict state/ref/loader/handlers, replace the conflict
  branch in `pushToGoogleSheet` with a bounded unconditional retry, remove the
  modal render and the now-dead guards.
- `Part5_Modules.html`: remove the `SyncConflictModal` component (and the diff helper
  if it has no other caller).
- `USER_GUIDE.md` / `PRODUCT.md`: update the documented conflict behavior.
- Rebuild `Bundle.html` and `LocalPreview.html`, push to Apps Script, and update the
  existing production deployment in place so the published URL keeps serving the fix.

## Left to the builder

- Pin the no-modal behavior with a static/client test before editing.
- Keep the retry bounded so a broken server cannot cause an infinite loop.
