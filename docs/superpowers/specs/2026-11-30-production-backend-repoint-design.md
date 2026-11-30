# Production Backend Repoint — Design

Date: 2026-11-30

## Intent

Point FFM NPI Ops at a fresh production instance for **FFM Engineering Center**: a new Apps Script project, a new Google Sheet, and the web-app URL already assigned to that project. The local codebase is the source of truth and must become the code served at that URL.

Target values:

- Apps Script ID: `1P6bU0XMzVJUglNiq5CmfUgiIQ7qQizjYlDhmiFcKH41jAreRiB1dYMME`
- Google Sheet ID: `1EEna6prUDWOnF0CbAGNRZG7vdfItY_fyl4b5mt6_jso`
- Web app URL: `https://script.google.com/a/macros/minebea.co.th/s/AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA/exec`
- Deployment: existing `@1` (`AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA`, currently described “FMEC”), updated in place and relabelled `FFM Engineering Center`.

## Goals

- All future `clasp` commands target the new script project.
- Backend reads/writes use the new Sheet.
- Emails and “Reload FFM NPI Ops” links use the new web-app URL.
- The given URL serves this codebase after deploy.

## Non-goals

- No data migration from the old Sheet; the new Sheet is intentionally fresh.
- No client/React code changes, no new deployment, no changes to the old script project.
- No git commits (repo has no HEAD commit and none was requested).

## Constraints

- `appsscript.json` uses `executeAs: USER_ACCESSING`, so each signed-in user needs access to the new Sheet or reads/saves fail. This is a sharing/permissions step outside the code.
- A fresh Sheet has no `_FFM_STATE_STORE`, so first load seeds default fixtures rather than showing current data.
- `npx clasp push --force` overwrites files in the target script project. The user confirmed this fresh instance should receive this codebase.
- Deployment versions are immutable per script; `create-version` will produce the next number in the new project (verified with `npx clasp deployments <scriptId>` before editing: `@1` exists, described “FMEC”).

## Approaches

1. **Repoint clasp and update @1 in place (chosen).** Edit `.clasp.json` and `Code.js`, push, create a version, then `update-deployment` on the given deployment ID. Keeps the published URL unchanged and makes future deploys go to the right project. Trade-off: overwrites the new project’s current files.
2. **Create a new deployment (rejected).** Would produce a different URL, contradicting the request; the given URL would keep old code.
3. **Change only the Sheet ID (rejected).** Would leave the old script serving the app and old URL in generated links.
4. **Edit client/bundle files (rejected).** No IDs are embedded in the React bundle, so no rebuild is needed.

## How it will be done

- `.clasp.json`: replace `scriptId` with the new Apps Script ID.
- `Code.js`: replace the header comment lines 5–7 and `CONFIG.GAS_SCRIPT_ID`, `CONFIG.SPREADSHEET_ID`, `CONFIG.WEB_APP_URL` with the new values.
- Run `npx clasp push --force`.
- Run `npx clasp create-version "FFM Engineering Center production backend"` on the new project; capture the returned version number.
- Run `npx clasp update-deployment --versionNumber <new> --description "FFM Engineering Center" AKfycbzTp5…`.
- Verify with `npx clasp deployments <scriptId>` and by opening the URL (Google sign-in may block a visual check).

## Left to the builder

Write the implementation plan, execute it in this order, and record the actual version number from clasp output rather than assuming a number.
