# Design: Ship `integration` — fix mirror banner, protect committed saves, deploy

Date: 2026-12-01
Status: Proposed — awaiting approval

## Intent and why

`integration` combines every finished feature branch and passes its 11 test
suites, but a review found it cannot be deployed as-is: the mirror-tab warning
banner writes a 1×1 values array into a 1×N range, which Apps Script rejects, so
every mirror refresh throws. Because the mirror refresh runs inside
`saveWorkspaceState` after the state commit and before the audit append, an
explicit save would report failure after committing and lose that revision's
audit row. Production (@7) does not contain the banner, so this is a pre-deploy
defect, not a live incident.

Shipping the combined unit is the goal; fixing the banner and hardening the
post-commit path is the price of shipping it safely.

## Goals

- A mirror refresh writes the banner, headers and data, and completes.
- A mirror-refresh failure can never turn a committed save into a reported
  failure and can never skip the audit row.
- The mirror layout test fails on a values/range dimension mismatch, so this
  class of bug cannot return green again.
- The existing web-app URL is redeployed in place (@7 → @8) with no new
  deployment and no URL change.

## Non-goals

- No changes to state-store losslessness, sign-off ledger, backups, permissions
  or conflict handling.
- No new product features, no UI redesign, no mirror data-format change.
- No new deployment, no change to the script or Sheet IDs.
- Do not resolve the OAuth consent screen or Sheet ACL — both stay human steps.

## Anti-goals

- Do not make mirror tabs editable or re-importable.
- Do not make mirror refresh failures silent *and* invisible: freshness must
  only be stamped when the refresh completed.
- Do not deploy from the dirty `team-product-assignment-master` working tree.

## Constraints

- `Bundle.html` / `LocalPreview.html` are generated; the build digest covers
  `Code.js`, so editing `Code.js` requires a rebuild before pushing.
- `syncMirrorSheets_` is the only writer of the mirror tabs; all seven call the
  same `writeTable`.
- The app runs as `USER_ACCESSING`; first-open verification may hit a Google
  sign-in or OAuth consent screen, which must be reported, not bypassed.
- Deployment uses the existing ID
  `AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA`.

## Approaches considered

1. **Fix the write and guard the refresh (chosen).** Write the banner to A1 with
   `setValue`, style the full first row, and wrap the refresh block in
   `try/catch` that logs and leaves freshness unstamped. Trade-off: a failed
   mirror refresh is visible only as stale freshness plus a server log, not as
   a toast.
2. **Write the warning text into every cell of row 1.** Values match the range,
   but the text repeats across columns and is clipped; rejected.
3. **Remove the banner from this ship.** Avoids the defect but strands the
   mirror-warning work and splits the tested unit; rejected.

## Decided details

- `Code.js` `writeTable`: `sh.getRange(1, 1).setValue(MIRROR_WARNING_TEXT)` for
  the text, keep `sh.getRange(1, 1, 1, headers.length)` for the amber/bold
  styling.
- `Code.js` `saveWorkspaceState`: wrap `syncMirrorSheets_(ss, payload)` and
  `markMirrorsRefreshed_(...)` in one `try/catch`; on failure
  `console.error('Mirror refresh failed: ' + errorMessage_(err))` and continue
  to the audit append and the success return. Freshness is not stamped.
- `tools/test-mirror-write-layout.mjs`: the fake sheet's `setValues` throws when
  the values grid does not match the range dimensions; add an assertion that the
  banner write is a single cell.
- Rebuild `node tools/build.mjs` and `python build_local_preview.py`; confirm the
  new digest appears in both generated clients.
- Commit the fix on `integration`, then `clasp push --force`,
  `clasp create-version "Ship integrated feature set"`, and
  `update-deployment` on the existing ID; verify the listing reports @8 with the
  same ID and description.

## Left to the builder

- Whether to surface the mirror-refresh failure in the save response (a
  `mirrorWarning` field) instead of only the log; default is log only, because
  the client's success contract should not change for a derived report.
- Exact version description wording.
- Whether to stamp the process-capability spec as approved in the same commit;
  default is no, since it changes no behaviour.
