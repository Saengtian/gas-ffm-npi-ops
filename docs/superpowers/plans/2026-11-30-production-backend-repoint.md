# Production Backend Repoint Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Point FFM NPI Ops at the FFM Engineering Center production Apps Script project and Sheet, then deploy this codebase to the existing web-app URL.

**Architecture:** Two configuration files hold every backend identifier: `.clasp.json` controls which Apps Script project `clasp` targets, and `Code.js` holds the server-side IDs and URL used by backend reads/writes and generated links. The React bundle embeds none of these values, so no client rebuild is needed. Deployment updates the existing `@1` deployment in place, preserving the published URL.

**Tech Stack:** Google Apps Script / clasp, Node test harness (`node:assert`), Read-only Apps Script deployment API via clasp.

**Spec:** `docs/superpowers/specs/2026-11-30-production-backend-repoint-design.md`

## Global Constraints

- Apps Script ID: `1P6bU0XMzVJUglNiq5CmfUgiIQ7qQizjYlDhmiFcKH41jAreRiB1dYMME`
- Google Sheet ID: `1EEna6prUDWOnF0CbAGNRZG7vdfItY_fyl4b5mt6_jso`
- Web app URL: `https://script.google.com/a/macros/minebea.co.th/s/AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA/exec`
- Deployment to update in place: `AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA` (existing `@1`, description `FMEC`)
- New deployment description: `FFM Engineering Center`
- No git commits (repo has no HEAD commit and no commit was requested).
- Do not hand-edit `Bundle.html` or `LocalPreview.html`; no rebuild is required for this change.
- Do not create a new deployment; the published URL must stay unchanged.
- Do not modify the old Apps Script project or old Sheet.
- Treat Google sign-in redirects as a human step; do not attempt to bypass them.

## Review Focus

- Wrong script ID in `.clasp.json` → future pushes/deploys would go to the old project; pinned by Task 1’s `clasp targets the new Apps Script project` test.
- Stale Sheet ID in `Code.js` → every read/write would hit the old Sheet; pinned by Task 1’s `backend constants use the new sheet and script` test.
- Stale web URL in `Code.js` → generated emails and reload links would point at the old deployment; pinned by Task 1’s `web URL appears in both header and CONFIG` test.
- Any old production identifier left behind → silent split-brain between old and new instances; pinned by Task 1’s `no old production identifiers remain` test.
- Updating a deployment that does not belong to the new script → URL would keep serving old code; pinned by Task 2’s read-only deployment listing before push and its post-deploy verification.
- New Sheet access under `executeAs: USER_ACCESSING` → users without Sheet access cannot read/save; covered by Task 2’s manual first-open check, reported rather than bypassed.

---

### Task 1: Repoint configuration identifiers

**Files:**
- Create: `tools/test-production-backend-config.mjs`
- Modify: `.clasp.json:2`
- Modify: `Code.js:5-7`, `Code.js:31-33`

**Interfaces:**
- Consumes: `.clasp.json` parsed as JSON with a `scriptId` field; `Code.js` text containing `CONFIG.SPREADSHEET_ID`, `CONFIG.GAS_SCRIPT_ID`, `CONFIG.WEB_APP_URL` and a matching header comment.
- Produces: a test harness `node tools/test-production-backend-config.mjs` that passes only when every backend identifier is the new one and no old identifier remains in those two files.

- [ ] **Step 1: Write the failing test file**

Create `tools/test-production-backend-config.mjs` with exactly:

```js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT_ID = '1P6bU0XMzVJUglNiq5CmfUgiIQ7qQizjYlDhmiFcKH41jAreRiB1dYMME';
const SHEET_ID = '1EEna6prUDWOnF0CbAGNRZG7vdfItY_fyl4b5mt6_jso';
const WEB_URL = 'https://script.google.com/a/macros/minebea.co.th/s/AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA/exec';
const OLD_SCRIPT_ID = '1r6-i8qZFFKzkmaTTYK9j1Yg2ESGK1Wib7KUb3vXPT6uwv8Fz-Lm8mSWj';
const OLD_SHEET_ID = '1ViH2Iu-8xzqezh2Pl0KExNt4fINu0j2GgIkU3MNxawA';
const OLD_DEPLOYMENT_ID = 'AKfycbyIK-nbEIlPPn1y58w2pJR3IvLIzcRfsbBH863mDNNjXE9DP_ThWnlrEHXXZXmSx28myQ';

const clasp = JSON.parse(readFileSync(join(ROOT, '.clasp.json'), 'utf8'));
const code = readFileSync(join(ROOT, 'Code.js'), 'utf8');
const configValue = (key) => {
  const match = code.match(new RegExp(`${key}: '([^']+)'`));
  assert.ok(match, `${key} missing from Code.js`);
  return match[1];
};

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

test('clasp targets the new Apps Script project', () => {
  assert.equal(clasp.scriptId, SCRIPT_ID);
});

test('backend constants use the new sheet and script', () => {
  assert.equal(configValue('SPREADSHEET_ID'), SHEET_ID);
  assert.equal(configValue('GAS_SCRIPT_ID'), SCRIPT_ID);
});

test('web URL appears in both header and CONFIG', () => {
  assert.equal(configValue('WEB_APP_URL'), WEB_URL);
  assert.equal(code.split(WEB_URL).length - 1, 2);
});

test('no old production identifiers remain', () => {
  for (const old of [OLD_SCRIPT_ID, OLD_SHEET_ID, OLD_DEPLOYMENT_ID]) {
    assert.equal(code.includes(old), false, `old identifier still in Code.js: ${old}`);
  }
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tools/test-production-backend-config.mjs`
Expected: FAIL on `clasp targets the new Apps Script project` and the other identifier tests, with the old values reported.

- [ ] **Step 3: Repoint clasp**

In `.clasp.json`, replace the `scriptId` value only with `1P6bU0XMzVJUglNiq5CmfUgiIQ7qQizjYlDhmiFcKH41jAreRiB1dYMME`. Keep all other fields unchanged.

- [ ] **Step 4: Update the Code.js identifiers**

In `Code.js`, change the header comment lines `GAS Script ID`, `Google Sheet`, `Web App URL` and the three `CONFIG` entries (`GAS_SCRIPT_ID`, `SPREADSHEET_ID`, `WEB_APP_URL`) to the values in Global Constraints. Change nothing else.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `node tools/test-production-backend-config.mjs`
Expected: all four tests PASS.

- [ ] **Step 6: Record progress**

Append the task result and RED→GREEN evidence to `.superpowers/sdd/2026-11-30-production-backend-repoint/progress.md` if that execution workspace exists. Do not create a git commit.

---

### Task 2: Push to the new project and update deployment @1 in place

**Files:**
- No source edits expected. Generated artifacts are pushed unchanged.

**Interfaces:**
- Consumes: the new `.clasp.json` `scriptId` from Task 1 and the deployment ID from Global Constraints.
- Produces: the existing deployment serving the pushed codebase at the published URL, with description `FFM Engineering Center`; verification evidence recorded.

- [ ] **Step 1: Confirm the deployment belongs to the new script**

Run: `npx clasp deployments 1P6bU0XMzVJUglNiq5CmfUgiIQ7qQizjYlDhmiFcKH41jAreRiB1dYMME`
Expected: the list contains `AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA` at `@1` (description `FMEC`). If it does not, stop and ask before proceeding.

- [ ] **Step 2: Push the codebase**

Run: `npx clasp push --force`
Expected: success, listing the project files. Because Task 1 repointed clasp, this targets the new Apps Script project.

- [ ] **Step 3: Create an immutable version**

Run: `npx clasp create-version "FFM Engineering Center production backend"`
Expected: a version number is printed. Record it as `NEW_VERSION` (do not assume a number).

- [ ] **Step 4: Update the existing deployment**

Run: `npx clasp update-deployment --versionNumber NEW_VERSION --description "FFM Engineering Center" AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA`
Replace `NEW_VERSION` with the value captured in Step 3.
Expected: success; the deployment ID is unchanged.

- [ ] **Step 5: Verify the deployment**

Run: `npx clasp deployments 1P6bU0XMzVJUglNiq5CmfUgiIQ7qQizjYlDhmiFcKH41jAreRiB1dYMME`
Expected: the deployment ID from Global Constraints now shows `@NEW_VERSION` with description `FFM Engineering Center`.

- [ ] **Step 6: Open the web app and check first-run state**

Run: `npx clasp open-web-app AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA`
Expected: the published URL opens. Because the app runs as `USER_ACCESSING`, sign-in may be required; if a Google sign-in page appears, report that as a human step and stop — do not retry or bypass it. On a successful load, note that the fresh Sheet seeds default data.

- [ ] **Step 7: Re-run local checks**

Run:
```bash
node tools/test-production-backend-config.mjs
node tools/test-master-spec-import.mjs
```
Expected: 4/4 and 20/20 PASS. The generated artifacts should not have changed; no rebuild is needed.

- [ ] **Step 8: Record final evidence**

Append push/version/deployment/open results, the actual `NEW_VERSION`, and any sign-in limitation to `.superpowers/sdd/2026-11-30-production-backend-repoint/progress.md` if that execution workspace exists. Do not create a git commit.
