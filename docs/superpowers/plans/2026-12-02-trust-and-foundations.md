# Trust and Foundations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every save trustworthy, attribute every write to the Google session, and bring the four reviewed screens back to the repo's documented design and accessibility standards.

**Architecture:** Fix the two deploy blockers first, server-side: write the mirror banner into one cell, and make post-commit side effects degrade to warnings. Then remove client-chosen identity and legacy identity settings, apply the existing status palette and 11px floor, and close the KPI/focus/reduced-motion gaps. Every source change is followed by a rebuild of `Bundle.html` and `LocalPreview.html`.

**Tech Stack:** Google Apps Script V8 (`Code.js`), React JSX split across `Part*.html`, precompiled Tailwind in `Styles.html`, esbuild via `tools/build.mjs`, Python `build_local_preview.py`, Node regression scripts in `tools/`.

**Spec:** `docs/superpowers/specs/2026-12-01-trust-and-foundations-design.md`

## Global Constraints

- **Baseline:** the uncommitted EN/TH/JA language work, the `.githooks` pre-commit hook, `tools/check-staged-bundle.mjs`, and the `tools/build.mjs` staged-build support must be committed (or stashed) before Task 1. Delete the one-off `tools/tmp-language-patch.py`, and commit this design doc and plan. The plan assumes a clean tree whose `Bundle.html` was built from the committed sources; the active pre-commit hook refuses a bundle that does not match the staged sources.
- The deployed app is Google-identity only. `Session.getActiveUser().getEmail()` is the only actor source; an empty email is refused.
- The spreadsheet owner is exempt from roster matching, but still needs a readable Google email. Owner rights come only from the spreadsheet owner or configured owner email; `ownerMemberId` never grants them.
- A non-owner email that is not on the roster is refused with: `your account is not on the team roster; ask the spreadsheet owner to add it`.
- `identityMode` and `teamMemberId` never enter the save payload. `settings.identityMode` and `settings.ownerMemberId` are stripped from both sides before comparison and before storage. The state-store shape otherwise does not change.
- A committed save returns `ok: true`. A mirror-refresh failure is logged and leaves freshness unstamped. An AuditLog failure is returned in `warnings`; the client shows it as a warning, never as an error or failed save.
- The manual `refreshMirrorSheets` path still throws to its own UI. Only the save path swallows mirror errors.
- Signal colours report state only. Build Matrix category headers are graphite. `Partial` and `In Progress` use `graphite`; `Completed` and `OK2S Complete` use `emerald`.
- Functional text is 11px minimum. No `text-[10px]`, `text-[9px]`, or `text-[8px]` remains in `Part2_App.html`, `Part3_ViewsA.html`, or `Part4_ViewsB.html`.
- `Bundle.html` and `LocalPreview.html` are generated. Rebuild with `npm run build` and `npm run preview`; never hand-edit them.
- `Styles.html` is precompiled Tailwind source. Do not introduce an arbitrary utility class unless it already exists in `Styles.html`; the build does not run Tailwind. Use existing utilities or the custom CSS block the plan adds.
- Tests are discovered by `node tools/run-tests.mjs`; no new dependencies.
- Do not deploy as part of this plan. Deployment waits for a clean tree, a green suite, and the owner's roster-email backfill.

## Review Focus

1. **A mirror rebuild throws after the state store commits.** The save must still return `ok: true`, append the AuditLog row, and leave mirror freshness unstamped. Pinned by Task 2.
2. **An AuditLog append throws after the state store commits.** The save must still return `ok: true` with a warning, and the client must show a warning toast without setting `errorMsg`. Pinned by Tasks 2 and 3.
3. **A stale client sends `identityMode`, `teamMemberId`, or legacy settings keys.** The server must ignore the actor fields and must not mistake removed settings for an owner-only settings change. Pinned by Tasks 4 and 5.
4. **The actor is anonymous, unmapped, mapped only by different casing, or the owner without a roster row.** The first two are refused, the third accepted, the fourth accepted. Pinned by Task 4.
5. **A KPI card is reached twice, has no value in its accessible name, or small text and motion ignore the design floor.** Pinned by Tasks 8, 9, and 10.

---

### Task 1: Write the mirror banner into one cell

**Files:**
- Modify: `Code.js` (`syncMirrorSheets_` → `writeTable`)
- Modify: `tools/test-mirror-write-layout.mjs`

**Interfaces:**
- Consumes: `MIRROR_WARNING_TEXT`, `getOrCreateSheet_`, `safeSheetRow_`, `ROW_BATCH`
- Produces: row 1 written with `sh.getRange(1, 1).setValue(MIRROR_WARNING_TEXT)`; the `1 x headers.length` range is used only for styling

- [ ] **Step 1: Make the fake sheet enforce range dimensions**

In `tools/test-mirror-write-layout.mjs`, make `getRange(row, column, numRows, numCols)` return a chain whose `setValues(values)` throws unless `values.length === numRows` and `values[0].length === numCols`. Add `setValue(value)` that throws unless the range is exactly `1 x 1`, then records `[[value]]`. Keep the existing style calls.

Add an assertion that the banner range is exactly one row and one column:

```javascript
assert.equal(banner.numRows, 1, 'the warning is written as a single cell');
assert.equal(banner.numCols, 1, 'the warning is written as a single cell');
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tools/test-mirror-write-layout.mjs`

Expected: FAIL because `setValues([[warning]])` is called against a `1 x headers.length` range.

- [ ] **Step 3: Change the banner write**

In `Code.js`, replace the row-1 values write with:

```javascript
sh.getRange(1, 1).setValue(MIRROR_WARNING_TEXT);
```

Keep the row-1 bold/amber style write on `sh.getRange(1, 1, 1, headers.length)`. Do not change the row-2 headers or data batchers.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node tools/test-mirror-write-layout.mjs`

Expected: PASS, including the new dimension assertions.

- [ ] **Step 5: Rebuild generated clients and check drift**

Run:

```bash
npm run build
npm run preview
node tools/test-bundle-drift.mjs
node tools/test-local-preview-drift.mjs
```

Expected: build and preview succeed; both drift tests PASS.

- [ ] **Step 6: Commit**

```bash
git add Code.js tools/test-mirror-write-layout.mjs Bundle.html LocalPreview.html
git commit -m "fix: write the mirror banner into one cell"
```

---

### Task 2: Keep a committed save successful when post-commit side effects fail

**Files:**
- Modify: `Code.js` (`saveWorkspaceState`)
- Create: `tools/test-mirror-refresh-resilience.mjs`

**Interfaces:**
- Consumes: Task 1's single-cell banner write; existing `warnings` return field
- Produces: `saveWorkspaceState` returns `{ ok: true, warnings: string[], ... }` even when the mirror or AuditLog step throws

- [ ] **Step 1: Write the failing resilience test**

Create `tools/test-mirror-refresh-resilience.mjs`. Read `Code.js`, extract `saveWorkspaceState` from `function saveWorkspaceState(` to the first `\n}\n`, and evaluate it with `new Function(...)`. Pass every identifier the function reads as a parameter: `getActiveUserEmail_`, `requireSaveActorEmail_`, `stripLegacyIdentitySettings_`, `LockService`, `ensureAllTabs_`, `getSpreadsheet_`, `getOrCreateSheet_`, `getExecutorEmail_`, `previousSlice_`, `authorizeWorkspaceSave_`, `isSpreadsheetOwner_`, `spreadsheetOwnerEmail_`, `foreignSignOffEdits_`, `signOffLedgerRows`, `ledgerRowCount_`, `readLedgerExpectation_`, `appendSignOffLedgerOnce_`, `archiveStateRevision_`, `markSignOffAttemptCommitted_`, `syncMirrorSheets_`, `markMirrorsRefreshed_`, `safeSheetRow_`, `markLedgerExpectation_`, `errorMessage_`, `newSaveAttemptId_`, `CONFIG`, `PERSISTED_SLICES`, `STATE_STORE_HEADERS`, and `GATE_LEDGER_LABELS`.

Use a fresh fake state sheet and a fresh fake audit sheet for each case, so the write counts are per-save. The state sheet starts empty and records `setValues`; the audit sheet records `appendRow` or throws when configured. Stub `getActiveUserEmail_` to return `boss@minebea.co.th`, `requireSaveActorEmail_` to trim and return its argument, `stripLegacyIdentitySettings_` to return a copy without `identityMode`/`ownerMemberId`, `authorizeWorkspaceSave_` to return `{ ok: true, isOwner: false, actorName: 'Boss', actorRole: 'Engineering Manager' }`, `foreignSignOffEdits_` to return `[]`, `LockService` to grant and release, and the ledger helpers to return zero/no-op. Record `markLedgerExpectation_` and `markMirrorsRefreshed_` calls so the test can prove the count update still happened and freshness did not.

Write a `save(options)` helper that builds a fresh harness, calls the extracted function with `refreshMirrors = true`, and returns `{ result, stateWrites, auditRows, mirrorStamps, ledgerExpectationCalls }` for that save. Pin these cases:

```javascript
// Mirror throws after the store commits.
const mirrorFailure = save({ mirrorThrows: true });
assert.equal(mirrorFailure.result.ok, true);
assert.equal(mirrorFailure.stateWrites, 1, 'the state write still happened exactly once');
assert.equal(mirrorFailure.auditRows, 1, 'the AuditLog row is still appended');
assert.equal(mirrorFailure.mirrorStamps, 0, 'freshness is not stamped for a failed rebuild');
assert.equal(mirrorFailure.ledgerExpectationCalls, 1, 'the count update still runs after the commit');
assert.deepEqual(mirrorFailure.result.warnings, []);

// Audit append throws after the store commits.
const auditFailure = save({ auditThrows: true });
assert.equal(auditFailure.result.ok, true);
assert.equal(auditFailure.stateWrites, 1, 'the state write still happened exactly once');
assert.equal(auditFailure.ledgerExpectationCalls, 1, 'the count update still runs after a failed audit append');
assert.equal(auditFailure.result.warnings.length, 1);
assert.match(auditFailure.result.warnings[0], /workspace change was saved/i);
assert.match(auditFailure.result.warnings[0], /AuditLog/i);
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tools/test-mirror-refresh-resilience.mjs`

Expected: FAIL because the thrown mirror error escapes `saveWorkspaceState`.

- [ ] **Step 3: Implement post-commit resilience**

In `saveWorkspaceState`:

- Move the `const warnings = [];` declaration before the post-commit side effects (there must be only one declaration).
- Move `markLedgerExpectation_(ledgerBefore + ledgerAppended + ledgerGap)` so it runs after the commit marker and before the mirror/audit work; a failed side effect must not skip it.
- Wrap the mirror work in one `try/catch`:
  ```javascript
  try {
    syncMirrorSheets_(ss, payload);
    markMirrorsRefreshed_(nextRevision, nowIso);
  } catch (err) {
    console.error('Mirror refresh failed: ' + errorMessage_(err));
  }
  ```
- Wrap `getOrCreateSheet_(ss, CONFIG.AUDIT_SHEET)` plus its `appendRow` in its own `try/catch`. On failure push:
  ```javascript
  'The workspace change was saved, but the AuditLog entry could not be written (' +
    errorMessage_(err) + ').'
  ```
- Keep the existing commit-marker warning in the same array, then return it.

Do not wrap the pre-commit ledger append, the state write, or the manual `refreshMirrorSheets` path.

- [ ] **Step 4: Run the resilience test to verify it passes**

Run: `node tools/test-mirror-refresh-resilience.mjs`

Expected: PASS for both cases.

Also run: `node tools/test-mirror-warning.mjs` and `node tools/test-mirror-write-layout.mjs`

Expected: both PASS.

- [ ] **Step 5: Rebuild generated clients and check drift**

Run:

```bash
npm run build
npm run preview
node tools/test-bundle-drift.mjs
node tools/test-local-preview-drift.mjs
```

- [ ] **Step 6: Commit**

```bash
git add Code.js tools/test-mirror-refresh-resilience.mjs Bundle.html LocalPreview.html
git commit -m "fix: keep committed saves successful when side effects fail"
```

---

### Task 3: Present committed-save warnings as warnings

**Files:**
- Modify: `Part2_App.html` (`pushToGoogleSheet` success handler)
- Create: `tools/test-committed-save-warnings.mjs`

**Interfaces:**
- Consumes: Task 2's `warnings` array
- Produces: a successful save with warnings keeps `status: 'synced'` and `errorMsg: null`, and calls `showToast(..., 'warning')`

- [ ] **Step 1: Write the failing client test**

Create `tools/test-committed-save-warnings.mjs`. Slice `Part2_App.html` from `const pushToGoogleSheet` to `pushRef.current = pushToGoogleSheet`, then isolate the success branch from `revisionRef.current = outcome.revision` to `.withFailureHandler`.

Assert:

```javascript
assert.match(success, /status: 'synced'/);
assert.match(success, /errorMsg: null/);
assert.match(success, /showToast\(outcome\.warnings\.join\(' '\), 'warning'/);
assert.doesNotMatch(success, /outcome\.warnings\[0\], 'error'/);
assert.doesNotMatch(success, /errorMsg: outcome\.warnings/);
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tools/test-committed-save-warnings.mjs`

Expected: FAIL because the current success branch puts warnings into `errorMsg` and shows them with the `error` tone.

- [ ] **Step 3: Change the success handler**

In the success branch:

- Set `errorMsg: null`.
- When `outcome.warnings.length > 0`, show:
  ```javascript
  showToast(outcome.warnings.join(' '), 'warning', { durationMs: 20000 });
  ```
- Keep the conflict branch and the failure handler unchanged.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node tools/test-committed-save-warnings.mjs`

Expected: PASS.

- [ ] **Step 5: Rebuild generated clients and check drift**

Run:

```bash
npm run build
npm run preview
node tools/test-bundle-drift.mjs
node tools/test-local-preview-drift.mjs
```

- [ ] **Step 6: Commit**

```bash
git add Part2_App.html tools/test-committed-save-warnings.mjs Bundle.html LocalPreview.html
git commit -m "fix: present committed-save warnings as warnings"
```

---

### Task 4: Authorize saves from the Google session only

**Files:**
- Modify: `Code.js` (`requireSaveActorEmail_`, `stripLegacyIdentitySettings_`, `rosterMemberForActor_`, `authorizeWorkspaceSave_`, `foreignSignOffEdits_`, `saveWorkspaceState`)
- Create: `tools/test-identity-authorization.mjs`
- Delete: `tools/test-internal-identity-mode.mjs`

**Interfaces:**
- `requireSaveActorEmail_(email: string) -> string`; trims and throws on an empty value
- `stripLegacyIdentitySettings_(settings: object|undefined) -> object|undefined`; shallow copy without `identityMode` and `ownerMemberId`
- `rosterMemberForActor_(members, actorEmail) -> member|null`
- `authorizeWorkspaceSave_(previous, payload, actorEmail, isOwner, ownerEmail) -> { ok, isOwner, actorName, actorRole } | { ok: false, error }`
- `foreignSignOffEdits_(previousGateRecords, nextGateRecords, actorName, actorEmail) -> edit[]`
- `saveWorkspaceState` calls `requireSaveActorEmail_(getActiveUserEmail_())` and stores stripped settings

- [ ] **Step 1: Write the failing server identity test**

Create `tools/test-identity-authorization.mjs`. Evaluate the whole `Code.js` in Node using the repo's existing pattern:

```javascript
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(name, 'utf8');
const src = read('Code.js');
const api = new Function(src + '\nreturn {' +
  'authorizeWorkspaceSave_: authorizeWorkspaceSave_,' +
  'requireSaveActorEmail_: requireSaveActorEmail_,' +
  'stripLegacyIdentitySettings_: stripLegacyIdentitySettings_,' +
  'rosterMemberForActor_: rosterMemberForActor_,' +
  'foreignSignOffEdits_: foreignSignOffEdits_' +
  '};')();
```

Build one roster and one previous store:

```javascript
const member = {
  id: 'TM-01', name: 'Boss', role: 'Engineering Manager',
  email: 'boss@minebea.co.th', products: ['X4152'], externalProducts: []
};
const previous = {
  projects: [{ id: 'PRJ-1', model: 'X4152', buildMatrix: [] }],
  teamMembers: [member],
  products: [],
  settings: {
    defaultPortfolio: 'ALL', gateApprovers: {},
    identityMode: 'google', ownerMemberId: ''
  },
  gateRecords: {}
};
const payload = {
  projects: previous.projects, teamMembers: previous.teamMembers,
  products: [], gateRecords: {},
  settings: {
    defaultPortfolio: 'ALL', gateApprovers: {},
    identityMode: 'internal', ownerMemberId: 'TM-99'
  }
};
```

Assert these cases:

```javascript
assert.throws(() => api.requireSaveActorEmail_(''), /could not read your Google Workspace identity/);
assert.equal(api.requireSaveActorEmail_('  boss@minebea.co.th  '), 'boss@minebea.co.th');

const mapped = api.authorizeWorkspaceSave_(previous, payload, 'BOSS@MINEBEA.CO.TH', false, 'owner@minebea.co.th');
assert.equal(mapped.ok, true, 'roster matching is case-insensitive');

const unmapped = api.authorizeWorkspaceSave_(previous, payload, 'stranger@minebea.co.th', false, 'owner@minebea.co.th');
assert.equal(unmapped.ok, false);
assert.match(unmapped.error, /your account is not on the team roster; ask the spreadsheet owner to add it/);

const owner = api.authorizeWorkspaceSave_(previous, payload, 'owner@minebea.co.th', true, 'owner@minebea.co.th');
assert.equal(owner.ok, true, 'the owner is exempt from roster matching');

// A legacy ownerMemberId naming a real member does not make them an owner:
// changing shared settings is still refused for a mapped non-owner.
const settingsChange = {
  ...payload,
  settings: {
    ...payload.settings,
    ownerMemberId: 'TM-01',
    defaultPortfolio: 'SOMETHING'
  }
};
const notOwner = api.authorizeWorkspaceSave_(
  previous, settingsChange, member.email, false, 'owner@minebea.co.th'
);
assert.equal(notOwner.ok, false, 'ownerMemberId must not grant owner rights');
assert.match(notOwner.error, /Only the spreadsheet owner/);

// Extra legacy arguments are ignored, even when they name a real member as owner.
const forged = api.authorizeWorkspaceSave_(
  previous, payload, 'stranger@minebea.co.th', false, 'owner@minebea.co.th',
  'TM-01', 'internal', 'TM-01'
);
assert.equal(forged.ok, false);

assert.deepEqual(
  api.stripLegacyIdentitySettings_({
    defaultPortfolio: 'ALL', identityMode: 'internal', ownerMemberId: 'TM-01'
  }),
  { defaultPortfolio: 'ALL' }
);
```

Then add one end-to-end identity case to `tools/test-mirror-refresh-resilience.mjs`. Extend its `save()` helper to accept a `payloadOverrides` object, and pin:

```javascript
// A stale client still sends the old actor fields; the server must ignore them.
const stale = save({
  payloadOverrides: {
    teamMemberId: 'TM-99',
    settings: { identityMode: 'internal', ownerMemberId: 'TM-99' }
  }
});
assert.equal(stale.result.ok, true);
assert.equal(stale.result.lastSavedBy, 'boss@minebea.co.th');
assert.equal(stale.auditRows[0][1], 'boss@minebea.co.th');
```

Also assert the source no longer contains `rosterMemberForId_`, `payload && payload.teamMemberId`, or `identityMode === 'internal'`. Assert the exact signatures:

```javascript
assert.match(src, /function requireSaveActorEmail_\(email\)/);
assert.match(src, /function stripLegacyIdentitySettings_\(settings\)/);
assert.match(src, /function rosterMemberForActor_\(members, actorEmail\)/);
assert.match(
  src,
  /function authorizeWorkspaceSave_\(previous, payload, actorEmail, isOwner, ownerEmail\)/
);
assert.match(
  src,
  /function foreignSignOffEdits_\(previousGateRecords, nextGateRecords, actorName, actorEmail\)/
);
```

- [ ] **Step 2: Run the tests to verify they fail**

Run:

```bash
node tools/test-identity-authorization.mjs
node tools/test-mirror-refresh-resilience.mjs
```

Expected: the identity test fails because the legacy identity branches still exist and the new helpers are missing; the resilience test's new stale-client case fails because `saveWorkspaceState` still prefers `teamMemberId` in internal mode.

- [ ] **Step 3: Implement server-side Google identity**

In `Code.js`:

- Add `requireSaveActorEmail_` with the existing anonymous-save wording from `saveWorkspaceState`.
- Add `stripLegacyIdentitySettings_` as a shallow copy/deleter.
- Delete `rosterMemberForId_`.
- Reduce `rosterMemberForActor_` to email matching via `rosterMemberFor_`.
- Change `authorizeWorkspaceSave_` to the five-argument signature. Strip legacy settings on both sides before `changedSettings_`. After the first-seed and owner checks, return the exact unmapped error when `member` is null, before the roster/settings/program checks and before the `changes.length === 0` early return:
  ```javascript
  return {
    ok: false,
    error: 'your account is not on the team roster; ask the spreadsheet owner to add it.'
  };
  ```
  Preserve the existing roster, settings, and program checks.
- Drop `actorMemberId` from `foreignSignOffEdits_`.
- In `saveWorkspaceState`:
  - Strip `payload.settings` with `stripLegacyIdentitySettings_` before authorization and before building rows.
  - Build `previousSettings` with the same helper for the authorization comparison.
  - Resolve `const userEmail = requireSaveActorEmail_(getActiveUserEmail_());`.
  - Call authorization with five arguments.
  - Remove the `actorLabel` fallback: attribution is `userEmail` everywhere (`lastSavedBy`, ledger meta, AuditLog), and `foreignSignOffEdits_` receives only the email.
  - Update the doc comments on `rosterMemberForActor_`, `authorizeWorkspaceSave_`, and `saveWorkspaceState` so they no longer describe internal mode or a `team:` label.

- [ ] **Step 4: Remove the retired test**

Delete `tools/test-internal-identity-mode.mjs`; its behaviour is now the opposite of `PRODUCT.md`.

- [ ] **Step 5: Run the identity and resilience tests to verify they pass**

Run:

```bash
node tools/test-identity-authorization.mjs
node tools/test-mirror-refresh-resilience.mjs
```

Expected: PASS for every case. The resilience test now exercises the new `requireSaveActorEmail_` and `stripLegacyIdentitySettings_` stubs too.

- [ ] **Step 6: Rebuild generated clients and check drift**

Run:

```bash
npm run build
npm run preview
node tools/test-bundle-drift.mjs
node tools/test-local-preview-drift.mjs
```

- [ ] **Step 7: Commit**

```bash
git add Code.js tools/test-identity-authorization.mjs Bundle.html LocalPreview.html
git rm tools/test-internal-identity-mode.mjs
git commit -m "feat: authorize saves from the Google session"
```

---

### Task 5: Remove the client identity switch and keep simulation local-preview only

**Files:**
- Modify: `Part1_Data.html` (`APP_SETTINGS_DEFAULTS`, `normalizeAppSettings`, `isInternalIdentity`, `rosterBanner`)
- Modify: `Part2_App.html` (payload, cloud state, sidebar identity block, preview picker, roster-banner call)
- Modify: `Part5_Modules.html` (remove Identity Mode section)
- Modify: `tools/test-identity-authorization.mjs` (client-source assertions)

**Interfaces:**
- Consumes: Task 4's server contract
- Produces: settings are exactly `{ defaultPortfolio, gateApprovers }`; local preview state is named `previewActorId` and never enters `buildWorkspacePayload`

- [ ] **Step 1: Extend the failing identity test with client assertions**

Append cases to `tools/test-identity-authorization.mjs`:

```javascript
const settings = read('Part1_Data.html');
const app = read('Part2_App.html');
const modules = read('Part5_Modules.html');

assert.equal(settings.includes('identityMode:'), false, 'settings still emit identityMode');
assert.equal(settings.includes('ownerMemberId:'), false, 'settings still emit ownerMemberId');
assert.equal(settings.includes('function isInternalIdentity('), false);
assert.equal(settings.includes('shell.signingAs'), false, 'dead actor-selection copy remains');
assert.match(settings, /function rosterBanner\(members, canEdit\)/);

assert.equal(app.includes('teamMemberId'), false, 'a save still carries a client-chosen actor');
assert.equal(app.includes('Signing as'), false, 'the deployed sidebar still offers actor selection');
assert.equal(app.includes('shell.signingAs'), false);
assert.equal(app.includes('cloudSync.identityMode'), false);
assert.match(app, /Local preview — identity is simulated/);
assert.match(app, /aria-label="Simulate user"/);

assert.equal(modules.includes('Identity Mode'), false, 'Settings still offers identity modes');
assert.equal(modules.includes('ownerMemberId'), false);
```

Also assert the generated clients carry the split once Task 5's rebuild is done:

```javascript
const bundle = read('Bundle.html');
const preview = read('LocalPreview.html');
assert.match(bundle, /Local preview — identity is simulated/);
assert.match(preview, /Local preview — identity is simulated/);
assert.equal(bundle.includes('Signing as'), false);
assert.equal(preview.includes('Signing as'), false);
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tools/test-identity-authorization.mjs`

Expected: FAIL on the first client assertion.

- [ ] **Step 3: Remove the identity settings and internal-mode helpers**

In `Part1_Data.html`:

- Remove `identityMode` and `ownerMemberId` from `APP_SETTINGS_DEFAULTS`.
- Make `normalizeAppSettings` return only `defaultPortfolio` and `gateApprovers`.
- Delete `isInternalIdentity`.
- Delete the `shell.signingAs` key from the English, Thai, and Japanese `LANGUAGE_MESSAGES` tables.
- Change `rosterBanner(members, canEdit)` and delete its internal-mode early return.

- [ ] **Step 4: Make the client payload actor-free and split preview identity from server identity**

In `Part2_App.html`:

- Delete `teamMemberId` from `buildWorkspacePayload` and delete both stale comments that describe it (the selection comment above `selectedActorId` and the payload comment).
- Remove `identityMode` and `selectedActorId` from `cloudSync`.
- Remove the `identityMode` assignment when a workspace is loaded.
- Rename the preview-only state to `previewActorId`, persist it under `ffm-preview-actor`, and keep its `!isGasEnv` localStorage effect.
- Compute `const signedInRosterMember = rosterMemberForEmail(teamMembers, cloudSync.userEmail);` once in `App`.
- Replace the sidebar Sheets DB identity block (the `cloudSync.identityMode === 'internal'` branch):
  - Deployed (`isGasEnv`): read-only `Signed in as <email>` plus the roster name, or `Not on team roster`.
  - Local preview: a `<label>` whose visible text is exactly `Local preview — identity is simulated` and whose `<select aria-label="Simulate user">` updates `previewActorId` only.
- Change the roster-banner call to `rosterBanner(teamMembers, canEditWorkspace)`.

Do not send the preview selection anywhere; local preview does not call the server.

- [ ] **Step 5: Remove the Settings identity section**

In `Part5_Modules.html`, delete the whole `Identity Mode` card, including the mode buttons and the `ownerMemberId` owner dropdown. Leave the Scope default and Gate approval matrix cards.

- [ ] **Step 6: Rebuild, then run the identity test**

Rebuild first, because the test also reads the generated clients:

```bash
npm run build
npm run preview
node tools/test-identity-authorization.mjs
node tools/test-bundle-drift.mjs
node tools/test-local-preview-drift.mjs
```

Expected: all PASS. The source assertions and the generated-client assertions both hold after the rebuild.

- [ ] **Step 7: Commit**

```bash
git add Part1_Data.html Part2_App.html Part5_Modules.html tools/test-identity-authorization.mjs Bundle.html LocalPreview.html
git commit -m "refactor: retire internal identity mode from the client"
```

---

### Task 6: Make state colours state-only

**Files:**
- Modify: `Part1_Data.html` (`STATUS_TONES`, `STATUS_TONE_BY_STATUS`)
- Modify: `Part3_ViewsA.html` (gate rail status line)
- Modify: `tools/test-program-gate-dependency.mjs`
- Modify: `tools/test-status-tones.mjs`
- Create: `tools/test-design-tokens.mjs`

**Interfaces:**
- Produces: `STATUS_TONES.graphite.soft` and `STATUS_TONE_BY_STATUS` entries for `Partial`, `In Progress`, `Completed`, and `OK2S Complete`

- [ ] **Step 1: Update the failing palette and gate tests**

In `tools/test-program-gate-dependency.mjs`, replace the blue assertion with:

```javascript
assert.doesNotMatch(partial, /bg-blue-50/, 'state must not wear the selection accent');
assert.match(partial, /bg-slate-200/, 'Partial wears the graphite tone');
```

Rename that check from `Partial badges as the step between Approved and In Review, not as slate` to `Partial badges as the graphite tone`, and replace its blue comment with:

```javascript
// Graphite: under way, nothing waiting on a reviewer. Green says done, amber says review.
```

In `tools/test-status-tones.mjs`, add:

```javascript
assert.ok(STATUS_TONES.graphite, 'graphite tone is missing');
assert.notEqual(STATUS_TONES.graphite.soft, STATUS_TONES.quiet.soft);
assert.notEqual(STATUS_TONES.graphite.soft, STATUS_TONES.slate.soft);
assert.equal(STATUS_TONE_BY_STATUS.Partial, 'graphite');
assert.equal(STATUS_TONE_BY_STATUS['In Progress'], 'graphite');
assert.equal(STATUS_TONE_BY_STATUS.Completed, 'emerald');
assert.equal(STATUS_TONE_BY_STATUS['OK2S Complete'], 'emerald');
```

Create `tools/test-design-tokens.mjs` with the first token check:

```javascript
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(name, 'utf8');

assert.match(read('Part1_Data.html'), /Partial: 'graphite'/);
assert.match(read('Part3_ViewsA.html'), /roll\.status === 'Partial'/);
assert.match(
  read('Part3_ViewsA.html'),
  /roll\.status === 'Partial' \? ` · \$\{roll\.approvedCount\}\/\$\{roll\.totalCount\}` : ''/
);
```

- [ ] **Step 2: Run the tests to verify they fail**

Run:

```bash
node tools/test-program-gate-dependency.mjs
node tools/test-status-tones.mjs
node tools/test-design-tokens.mjs
```

Expected: all fail on the missing graphite tone or the blue `Partial`.

- [ ] **Step 3: Add the graphite tone and remap the state entries**

In `STATUS_TONES`, add:

```javascript
graphite: {
  soft: 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-600'
},
```

Map `Partial` and `In Progress` to `graphite`; map `Completed` and `OK2S Complete` to `emerald`. Update the comments so they no longer describe `Partial` as blue.

- [ ] **Step 4: Add the Partial count to the gate rail**

In `Part3_ViewsA.html`'s gate rail, keep the existing status label and append the count only for `Partial`:

```javascript
{roll.status === 'Approved'
  ? 'Cleared'
  : locked
  ? 'Locked'
  : roll.status}
{roll.status === 'Partial' ? ` · ${roll.approvedCount}/${roll.totalCount}` : ''}
```

Do not change `StatusBadge` or add a new prop.

- [ ] **Step 5: Run the tests to verify they pass**

Run the three commands from Step 2. Expected: PASS.

- [ ] **Step 6: Rebuild generated clients and check drift**

Run:

```bash
npm run build
npm run preview
node tools/test-bundle-drift.mjs
node tools/test-local-preview-drift.mjs
```

- [ ] **Step 7: Commit**

```bash
git add Part1_Data.html Part3_ViewsA.html tools/test-program-gate-dependency.mjs tools/test-status-tones.mjs tools/test-design-tokens.mjs Bundle.html LocalPreview.html
git commit -m "fix: make status colours state-only"
```

---

### Task 7: Keep Build Matrix categories and KPI targets neutral

**Files:**
- Modify: `Part3_ViewsA.html` (Build Matrix group headers, `KpiMicroTrend`, KPI tooltip)
- Modify: `PART4_DESIGN_INTERNAL_IDENTITY.md`
- Modify: `tools/test-design-tokens.mjs`

**Interfaces:**
- Produces: three Build Matrix group headers sharing one graphite style; KPI target line drawn with `currentColor`; stale internal-identity design marked superseded

- [ ] **Step 1: Extend the failing design-token test**

Add to `tools/test-design-tokens.mjs`:

```javascript
const part3 = read('Part3_ViewsA.html');
const groupHeaders = part3
  .split(/\r?\n/)
  .filter((line) => /<th colSpan=\{(5|6)\}/.test(line));

assert.equal(groupHeaders.length, 3, 'expected three Build Matrix group headers');
for (const line of groupHeaders) {
  assert.match(line, /bg-slate-100\/70 dark:bg-slate-800\/60/);
  assert.match(line, /text-slate-700 dark:text-slate-200/);
  assert.match(line, /border-slate-200 dark:border-slate-700/);
  assert.doesNotMatch(line, /bg-(blue|amber|emerald)-50/);
}

const trend = part3.slice(
  part3.indexOf('function KpiMicroTrend'),
  part3.indexOf('function OverviewView')
);
assert.match(trend, /stroke="currentColor"/);
assert.match(trend, /className="text-slate-400 dark:text-slate-600"/);
assert.doesNotMatch(trend, /#f43f5e/);

assert.match(part3, /text-slate-500 dark:text-slate-400">\s*\{tile\.targetText\}/);
assert.match(read('PART4_DESIGN_INTERNAL_IDENTITY.md'), /^> \*\*Superseded/m);
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tools/test-design-tokens.mjs`

Expected: FAIL on the Build Matrix group-header fills.

- [ ] **Step 3: Replace the category fills**

For the three Build Matrix group headers, replace the signal fill/text classes with one neutral style and add `border-slate-200 dark:border-slate-700` to all three:

```text
bg-slate-100/70 dark:bg-slate-800/60
text-slate-700 dark:text-slate-200
border-slate-200 dark:border-slate-700
```

All three `<th>` elements must carry `border-slate-200 dark:border-slate-700`:
- First header (`Config · Side`) already has `border-r border-slate-200 dark:border-slate-800`.
- Second header (`APN / Rev · 7E Code`) already has `border-r border-slate-200 dark:border-slate-800`.
- Third header (`Production, MIH & Gate`, line 1836) currently has **no** border classes; add them here as well.

Keep the existing `colSpan`, `py-1.5 px-2.5 text-center`, the `border-r` on the first two headers, and the labels. Do not change the nested column headers. Keep the existing `colSpan`, `py-1.5 px-2.5 text-center`, the `border-r` on the first two headers, and the labels. Do not change the nested column headers.

- [ ] **Step 4: Make the KPI target neutral and fix the stale comment**

In `KpiMicroTrend`:

- Put `className="text-slate-400 dark:text-slate-600"` on the target `<line>` and draw it with `stroke="currentColor"`.
- Replace the opening comment with wording that says the sparkline is tone-coloured (emerald/amber/slate), not two-tone Signal Blue.
- In the KPI tooltip, change the target value from rose to `text-slate-500 dark:text-slate-400`.
- Leave the visible trend arrow as it is: it renders only for directional `up`/`down`, emerald when the movement is toward the target and amber when it is away. `flat` shows no arrow, and Task 9's accessible name supplies `trend flat`.

- [ ] **Step 5: Mark the old identity design superseded**

Add this banner at the top of `PART4_DESIGN_INTERNAL_IDENTITY.md`:

```markdown
> **Superseded — 2026-12-02.** This document describes internal identity mode,
> which was retired. The deployed app uses Google identity only; see
> `docs/superpowers/specs/2026-12-01-trust-and-foundations-design.md` and
> `PRODUCT.md`.
```

Do not delete the history below it.

- [ ] **Step 6: Run the test and rebuild**

Run: `node tools/test-design-tokens.mjs`

Expected: PASS.

Then run:

```bash
npm run build
npm run preview
node tools/test-bundle-drift.mjs
node tools/test-local-preview-drift.mjs
```

- [ ] **Step 7: Commit**

```bash
git add Part3_ViewsA.html PART4_DESIGN_INTERNAL_IDENTITY.md tools/test-design-tokens.mjs Bundle.html LocalPreview.html
git commit -m "fix: keep categories and KPI targets neutral"
```

---

### Task 8: Raise functional text to the 11px floor

**Files:**
- Modify: `Part2_App.html`
- Modify: `Part3_ViewsA.html`
- Modify: `Part4_ViewsB.html`
- Modify: `DESIGN.md`
- Modify: `tools/test-design-tokens.mjs`

**Interfaces:**
- Produces: no `text-[10px]`, `text-[9px]`, or `text-[8px]` in the three source Part files; `DESIGN.md` records 11px as the only functional floor

- [ ] **Step 1: Extend the failing design-token test**

Add to `tools/test-design-tokens.mjs`:

```javascript
for (const file of ['Part2_App.html', 'Part3_ViewsA.html', 'Part4_ViewsB.html']) {
  assert.doesNotMatch(read(file), /text-\[(8|9|10)px\]/, `${file} still has functional text below 11px`);
}

const design = read('DESIGN.md');
assert.doesNotMatch(design, /text-\[10px\]/);
assert.doesNotMatch(design, /10px graphite-400 subtitle/);
assert.doesNotMatch(design, /10px bold counters/);
assert.doesNotMatch(design, /between 10px and 14px/);
assert.match(design, /11px (?:tier is the|is the) functional floor/i);
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tools/test-design-tokens.mjs`

Expected: FAIL on the first tiny-text occurrence.

- [ ] **Step 3: Raise every functional size**

Replace all 11 occurrences with `text-[11px]`:

- `Part2_App.html`: notification counter.
- `Part3_ViewsA.html`: trend arrow, trend placeholder, KPI target line, KPI tooltip, two Build Matrix sublabels, Cpk reference marker, Cpk provisional label.
- `Part4_ViewsB.html`: import helper copy and Cpk reference label.

Adjust layout rather than shrinking text:

- Grow the notification counter horizontally: keep the compiled `h-4 leading-4 px-1` and replace the uncompiled `min-w-[16px]` with `style={{ minWidth: 20 }}`. Do not add a Tailwind arbitrary class that is absent from `Styles.html`.
- Keep the Cpk reference marker `align-super` but at `text-[11px]`; its existing `title` remains the explanation.
- Let the KPI target line and tooltip wrap or truncate as they already do; do not reduce their text.

- [ ] **Step 4: Update `DESIGN.md`**

- Change `between 10px and 14px` to `between 11px and 14px`.
- Change the chip range to a single `text-[11px]`.
- Change the nav subtitle to `11px graphite-400`.
- Change the counters to `11px bold counters`.
- Keep the status badge at `text-[11px]`.
- Do not change spacing values such as `10px` padding.

- [ ] **Step 5: Run the test and rebuild**

Run: `node tools/test-design-tokens.mjs`

Expected: PASS.

Then run:

```bash
npm run build
npm run preview
node tools/test-bundle-drift.mjs
node tools/test-local-preview-drift.mjs
```

- [ ] **Step 6: Commit**

```bash
git add Part2_App.html Part3_ViewsA.html Part4_ViewsB.html DESIGN.md tools/test-design-tokens.mjs Bundle.html LocalPreview.html
git commit -m "fix: raise functional text to the 11px floor"
```

---

### Task 9: Give each KPI card one complete accessible name

**Files:**
- Modify: `Part3_ViewsA.html` (`kpiTrendDirectionText`, `kpiCardAriaLabel`, KPI card)
- Create: `tools/test-accessibility.mjs`

**Interfaces:**
- `kpiTrendDirectionText(tile) -> 'trend rising' | 'trend falling' | 'trend flat' | 'no trend data'`
- `kpiCardAriaLabel(tile) -> string` carrying label, value, change, target, on/off target, and trend direction
- KPI card remains one `<button>`; the trend SVG remains `aria-hidden="true"` with no `tabIndex`

- [ ] **Step 1: Write the failing accessibility test**

Create `tools/test-accessibility.mjs`. Start from `tools/test-cpk-distribution-identification.mjs`'s imports, `ROOT`, `scriptBody`, esbuild setup, and `new Function('module', 'exports', code + ...)` scope. Add `const read = (name) => readFileSync(join(ROOT, name), 'utf8');`, `const app = read('Part2_App.html');`, and `const part3 = read('Part3_ViewsA.html');` for the source assertions. Combine the `Part1_Data.html` and `Part3_ViewsA.html` script bodies, transform them with esbuild (`loader: 'jsx'`, `format: 'cjs'`), and export `kpiCardAriaLabel` and `kpiTrendDirectionText`.

Assert exact names:

```javascript
assert.equal(kpiTrendDirectionText({ trendDir: 'up' }), 'trend rising');
assert.equal(kpiTrendDirectionText({ trendDir: 'down' }), 'trend falling');
assert.equal(kpiTrendDirectionText({ trendDir: 'flat' }), 'trend flat');
assert.equal(kpiTrendDirectionText({}), 'no trend data');

assert.equal(
  kpiCardAriaLabel({
    label: 'OEE', valueText: '92.0%', deltaText: '3.0 pts over target',
    targetText: '90%', onTarget: true, trendDir: 'up'
  }),
  'OEE: 92.0%, change 3.0 pts over target, target 90%, on target, trend rising. Open the KPI deep dive.'
);

assert.equal(
  kpiCardAriaLabel({
    label: 'FPY', valueText: '94.0%', deltaText: '1.0 pt under target',
    targetText: '95%', onTarget: false, trendDir: 'flat'
  }),
  'FPY: 94.0%, change 1.0 pt under target, target 95%, off target, trend flat. Open the KPI deep dive.'
);
```

Also assert the card uses `aria-label={kpiCardAriaLabel(tile)}`, the trend SVG still has `aria-hidden="true"`, and `KpiMicroTrend` contains no `tabIndex`.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tools/test-accessibility.mjs`

Expected: FAIL because the helpers do not exist.

- [ ] **Step 3: Add the helpers and use them**

Add `kpiTrendDirectionText` and `kpiCardAriaLabel` above `KpiMicroTrend`, using the exact sentence shape from Step 1:

```javascript
function kpiTrendDirectionText(tile) {
  const direction = tile && tile.trendDir;
  if (direction === 'up') return 'trend rising';
  if (direction === 'down') return 'trend falling';
  if (direction === 'flat') return 'trend flat';
  return 'no trend data';
}

function kpiCardAriaLabel(tile) {
  return `${tile.label}: ${tile.valueText}, change ${tile.deltaText}, target ${tile.targetText}, ` +
    `${tile.onTarget ? 'on target' : 'off target'}, ${kpiTrendDirectionText(tile)}. ` +
    'Open the KPI deep dive.';
}
```

Replace the card's current `aria-label` with `aria-label={kpiCardAriaLabel(tile)}`.

Keep the visible content, the `title`, and the existing `focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500` classes unchanged. Do not add `focus-visible:ring-offset-1`: it is not in the precompiled `Styles.html`. Keep the trend SVG `aria-hidden="true"` and add no `tabIndex`.

- [ ] **Step 4: Run the test and rebuild**

Run: `node tools/test-accessibility.mjs`

Expected: PASS.

Then run:

```bash
npm run build
npm run preview
node tools/test-bundle-drift.mjs
node tools/test-local-preview-drift.mjs
```

- [ ] **Step 5: Commit**

```bash
git add Part3_ViewsA.html tools/test-accessibility.mjs Bundle.html LocalPreview.html
git commit -m "feat: give KPI cards a complete accessible name"
```

---

### Task 10: Add visible focus and reduced-motion support

**Files:**
- Modify: `Styles.html`
- Modify: `Part2_App.html`, `Part3_ViewsA.html` (the `aria-label`s the audit found missing)
- Modify: `tools/test-design-tokens.mjs`
- Modify: `tools/test-accessibility.mjs`

**Interfaces:**
- Produces: a global `:focus-visible` fallback, a `prefers-reduced-motion: reduce` block, and focus rings on the audited controls

- [ ] **Step 1: Extend the failing token and accessibility tests**

In `tools/test-design-tokens.mjs`, add the reduced-motion check the design's D3 acceptance requires:

```javascript
const styles = read('Styles.html');
assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
assert.match(styles, /animation-duration: 0\.01ms !important/);
assert.match(styles, /transition-duration: 0\.01ms !important/);
```

In `tools/test-accessibility.mjs`, add:

```javascript
const styles = read('Styles.html');
assert.match(styles, /button:focus-visible/);
assert.match(styles, /outline: 2px solid #2563eb !important/);
assert.match(styles, /outline-offset: 1px !important/);

assert.match(app, /aria-label="Simulate user"/);
assert.match(app, /aria-label="Reload latest data from Google Sheet"/);
assert.match(part3, /aria-label=\{`Edit \$\{p\.model\} \$\{row\.config\} \$\{rowSide\}`\}/);
assert.match(part3, /aria-label=\{`Delete \$\{p\.model\} \$\{row\.config\} \$\{rowSide\}`\}/);
assert.match(
  part3,
  /aria-label=\{isCollapsed \? `Expand \$\{project\.model\} rows` : `Collapse \$\{project\.model\} rows`\}/
);
assert.match(part3, /aria-label=\{`Edit master specification \$\{spec\.name\}`\}/);
assert.match(part3, /aria-label=\{`Delete master specification \$\{spec\.name\}`\}/);
```

- [ ] **Step 2: Run the tests to verify they fail**

Run:

```bash
node tools/test-design-tokens.mjs
node tools/test-accessibility.mjs
```

Expected: FAIL because `Styles.html` has no reduced-motion or global focus rule, and the audit's three icon-only controls have no `aria-label`.

- [ ] **Step 3: Add the global rules**

Insert this block immediately before `</style>` in `Styles.html`:

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    scroll-behavior: auto !important;
    transition-duration: 0.01ms !important;
    transition-delay: 0ms !important;
  }
}
button:focus-visible,
a[href]:focus-visible,
input:focus-visible,
select:focus-visible,
textarea:focus-visible,
[role="button"]:focus-visible {
  outline: 2px solid #2563eb !important;
  outline-offset: 1px !important;
}
```

This is the fallback for controls whose precompiled utility set lacks `focus-visible:ring-offset-1`. The design names that utility, but `Styles.html` does not contain it and the build does not run Tailwind; the global outline is the equivalent visible focus treatment and the manual acceptance pass checks it.

- [ ] **Step 4: Audit the four screens and changed shell controls**

On Overview, Gates, Process Capability, Build Matrix, and the shell controls changed by Task 5:

- Every icon-only button has an `aria-label` that names its action and object. The audit found these three gaps:
  - Sidebar Sheets DB reload button (`Part2_App.html` line 4194): add `aria-label="Reload latest data from Google Sheet"` (mirror the existing `title`).
  - Build Matrix project collapse/expand button (`Part3_ViewsA.html` line 2800): add `aria-label={isCollapsed ? \`Expand ${project.model} rows\` : \`Collapse ${project.model} rows\`}` (mirror the existing `title`).
  - Process Capability Master Specification edit/delete buttons (`Part3_ViewsA.html` lines 5911 and 5919): add `aria-label={\`Edit master specification ${spec.name}\`}` and `aria-label={\`Delete master specification ${spec.name}\`}`.
  - Build Matrix row edit/delete and gate-status buttons already carry labels; the other icon-only controls on these screens already have visible text or a label. Do not change them.
- Every clickable card is a single focus stop.
- Every focus stop is visible, using either the global rule or `focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`.
- The local-preview `Simulate user` select has an accessible name and a visible focus ring.
- KPI cards remain one focus stop.

Record the manual contrast pairs checked:

| Pair | Ratio |
|---|---|
| `text-slate-500` on white | 4.76:1 |
| `text-slate-500` on `slate-50` | 4.55:1 |
| `text-slate-600` on white | 7.58:1 |
| `dark:text-slate-400` on `slate-900` | 6.96:1 |
| `dark:text-slate-400` on `slate-800` | 5.71:1 |
| white on `blue-600` | 5.17:1 |
| `emerald-700` on `emerald-50` | 5.21:1 |
| `amber-700` on `amber-50` | 4.84:1 |
| `rose-700` on `rose-50` | 5.72:1 |

`slate-300`/`slate-400` on white is 1.48:1 and stays decorative or disabled only.

- [ ] **Step 5: Run the tests and rebuild**

Run:

```bash
node tools/test-design-tokens.mjs
node tools/test-accessibility.mjs
```

Expected: both PASS.

Then run:

```bash
npm run build
npm run preview
node tools/test-bundle-drift.mjs
node tools/test-local-preview-drift.mjs
```

- [ ] **Step 6: Commit**

```bash
git add Styles.html Part2_App.html Part3_ViewsA.html tools/test-design-tokens.mjs tools/test-accessibility.mjs Bundle.html LocalPreview.html
git commit -m "fix: add visible focus and reduced-motion support"
```

---

### Task 11: Fix deploy cleanup and run the final verification

**Files:**
- Modify: `tools/deploy.sh`
- Create: `tools/test-deploy-script.mjs`

**Interfaces:**
- Produces: `ROOT` defined before the trap; one cleanup function removes both temp directories; no repeated `rm -rf` on failure paths

- [ ] **Step 1: Write the failing deploy-script test**

Create `tools/test-deploy-script.mjs`:

```javascript
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('tools/deploy.sh', 'utf8');
const rootAt = src.indexOf('ROOT="$(cd');
const trapAt = src.indexOf('trap cleanup EXIT');
assert.ok(rootAt >= 0, 'ROOT is not defined');
assert.ok(trapAt >= 0, 'cleanup trap is missing');
assert.ok(rootAt < trapAt, 'ROOT must be defined before the trap runs');
assert.equal((src.match(/rm -rf/g) || []).length, 1, 'cleanup is repeated outside the trap');
assert.match(src, /rm -rf "\$ROOT\/\.tmp-deploy" "\$ROOT\/\.tmp-verify"/);
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tools/test-deploy-script.mjs`

Expected: FAIL because `ROOT` is assigned after the trap and `rm -rf` appears repeatedly.

- [ ] **Step 3: Make cleanup single-pass**

In `tools/deploy.sh`:

- Move `ROOT="$(cd "$(dirname "$0")/.." && pwd)"` and `cd "$ROOT"` above `cleanup` and `trap`.
- Keep the Windows junction removal inside `cleanup`.
- End `cleanup` with exactly:
  ```bash
  rm -rf "$ROOT/.tmp-deploy" "$ROOT/.tmp-verify"
  ```
- Call `cleanup` once immediately after `trap cleanup EXIT`, so a stale `.tmp-deploy` or `.tmp-verify` from an interrupted run is cleared before `git archive` and `clasp pull`.
- Delete every manual `rm -rf` from the build, failure, verify, and completion paths. Remove the extra success-path cleanup block.

- [ ] **Step 4: Run the deploy-script test**

Run: `node tools/test-deploy-script.mjs`

Expected: PASS.

- [ ] **Step 5: Run the complete verification**

Run:

```bash
npm run build
npm run preview
npm test
```

Expected: every `tools/test-*.mjs` file PASSes, including the new mirror, identity, design-token, accessibility, and deploy tests, and both drift tests.

- [ ] **Step 6: Run the manual acceptance pass**

In `LocalPreview.html`:

- Tab through Overview, Gates, Process Capability, and Build Matrix. Each KPI card is reached once; every focus stop has a visible ring.
- The KPI card's accessible name contains its value, change, target, on/off-target status, and trend direction.
- Enable the OS reduced-motion setting and confirm the interface still changes state without long transitions.
- Confirm no functional text below 11px remains and no category header uses blue/amber/green as decoration.
- Confirm the local preview sidebar says `Local preview — identity is simulated` and the deployed identity block has no actor picker.

Before asking for deployment, confirm the owner has backfilled roster emails and the Data Quality banner reports none missing. Do not run `tools/deploy.sh` in this plan.

- [ ] **Step 7: Commit**

```bash
git add tools/deploy.sh tools/test-deploy-script.mjs
git commit -m "chore: make deploy cleanup single-pass"
```

---

## Final Handoff

- `npm test` is green.
- `Bundle.html` and `LocalPreview.html` match their sources.
- The tree is clean.
- Deployment is a separate step after the owner's roster backfill.
