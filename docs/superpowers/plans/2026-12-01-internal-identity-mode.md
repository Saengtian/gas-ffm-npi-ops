# Internal Identity Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the deployed web app commit the browser's edits silently when another save landed, with no conflict dialog, and allow identity selection from the roster without Google Workspace email.

**Architecture:** The server's revision check stays as the first-attempt guard. `pushToGoogleSheet` in `Part2_App.html` replaces `openSyncConflict` with one unconditional retry that reuses the same payload; Apps Script already treats a missing `expectedRevision` as an unconditional write. The conflict state, handlers, modal component and render block are deleted, then the client bundle is rebuilt and the existing deployment is updated in place.

**Tech Stack:** React JSX split across `Part*.html`, esbuild via `tools/build.mjs`, Apps Script V8 via `clasp`, Node static tests.

**Spec:** `docs/superpowers/specs/2026-12-01-internal-identity-mode-design.md`

**Global Constraints**

- Browser edits win: on a stale-save response, retry the exact same payload unconditionally; never discard the browser's edits.
- `Code.js` backend revision logic is unchanged; a missing/null `expectedRevision` already means unconditional write.
- `diffWorkspacePayloads` stays: the state-history modal still uses it.
- Published web-app URL must stay unchanged; update deployment `AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA` in place with the version number printed by `clasp create-version`.
- Rebuild `Bundle.html` with `node tools/build.mjs`; do not hand-edit generated files. Refresh `LocalPreview.html` with `python build_local_preview.py`.
- Rebuild `LocalPreview.html` with `python build_local_preview.py`.

**Review Focus**

- The roster banner truly vanishes when `identityMode: 'internal'` is set.
- A roster member can be selected in the header and saves proceed.
- Gate signatures are accepted from the selected member, not the signed-in user.
- The designated owner (`ownerMemberId`) can change the roster and settings.
- `identityMode: 'google'` produces behavior identical to the pre-change state.
- All generated clients (Bundle.html, LocalPreview.html) contain the new UI strings.
- The `tools/test-internal-identity-mode.mjs` test suite verifies all critical paths.

---

### Task 1: Add regression test and verify existing behavior

**Files:**
- Create: `tools/test-internal-identity-mode.mjs`
- Verify existing tests still pass (17 files, 143 checks)

**Interfaces:**
- Consumes: `Part1_Data.html`, `Code.js`, `Part2_App.html`, `Part5_Modules.html`, `Bundle.html`, `LocalPreview.html`
- Produces: `tools/test-internal-identity-mode.mjs` and verification of 8 assertions

**Steps:**
- [ ] **Step 1: Write the failing static test**
```javascript
// tools/test-internal-identity-mode.mjs
// (8 assertions as defined in test-internal-identity-mode.mjs)
```

- [ ] **Step 2: Run the test to verify it fails**
Run: `node tools/test-internal-identity-mode.mjs`
Expected: FAIL on first assertion before implementation

- [ ] **Step 3: Implement the client changes**
  - `Part1_Data.html`: Add `identityMode: 'google'`, `ownerMemberId: ''` to `APP_SETTINGS_DEFAULTS`; ensure `normalizeAppSettings` reads both; add `isInternalIdentity()` helper.
  - `Code.js`: Add `rosterMemberForId_()`, `rosterMemberForActor_()`, `authorizeWorkspaceSave_()` with `actorId` + `identityMode` + `ownerMemberId` args, `saveWorkspaceState()` with internal mode handling, `foreignSignOffEdits_()` with `actorMemberId` arg, `saveWorkspaceState()` with email fallback, attribution using `'team:' + actorId`.
  - `Part2_App.html`: Add `selectedActorId` state, `teamMemberId` in payload, "Signing as" dropdown in header, persist `selectedActorId` to localStorage.
  - `Part5_Modules.html`: Add "Identity Mode" section with `identityMode` toggle and `ownerMemberId` dropdown.

- [ ] **Step 4: Run the tests to verify they pass**
Run: `node tools/test-internal-identity-mode.mjs`
Expected: PASS all 8 assertions
Run: `node tools/run-tests.mjs`
Expected: PASS all 17 test files (143 checks)

- [ ] **Step 5: Commit**
```bash
git add tools/test-internal-identity-mode.mjs
git commit -m "test: add regression test for internal identity mode"
```

---

### Task 2: Rebuild and deploy the fix

**Files:**
- Generated: `Bundle.html`, `LocalPreview.html`
- No product source edits expected.

**Interfaces:**
- Consumes: Task 1's source files.
- Produces: rebuilt client bundle, refreshed local preview, and the existing production deployment serving the new client.

**Steps:**
- [ ] **Step 1: Rebuild generated artifacts**
Run:
```bash
node tools/build.mjs
python build_local_preview.py
```
Expected: build prints a digest; no hand edits to generated files.

- [ ] **Step 2: Extend and run the static test against generated output**
Append to `tools/test-no-save-conflict-modal.mjs`: `Bundle.html` and `LocalPreview.html` contain no literal `Save conflict`, `Use their version`, or `Their save · Rev #`. Run `node tools/test-no-save-conflict-modal.mjs`; expected PASS.

- [ ] **Step 3: Push and redeploy in place**
Run:
```bash
npx clasp push --force
npx clasp create-version "Internal Identity Mode"
npx clasp update-deployment --versionNumber <printed version> --description "FFM Internal Identity Mode" AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA
npx clasp deployments 1P6bU0XMzVJUglNiq5CmfUgiIQ7qQizjYlDhmiFcKH41jAreRiB1dYMME
```
Expected: push succeeds; deployment ID unchanged, description `FFM Internal Identity Mode`, version equal to the one printed by `create-version`. If sign-in blocks a command, report it as a human step rather than bypassing it.

- [ ] **Step 4: Commit generated output and record evidence**
```bash
git add Bundle.html LocalPreview.html tools/test-no-save-conflict-modal.mjs
git commit -m "build: ship conflict-free client bundle"
```

---

### Task 3: Final verification and approval

- [ ] Verify all 17 test files pass (143 checks)
- [ ] Verify the design doc is approved (it's been reviewed)
- [ ] Ask the user which execution approach they prefer:
  - **Subagent-driven** - A fresh subagent implements each task and a fresh reviewer checks it before the next one starts, then a whole-branch review at the end. Most thorough; costs a fresh context per task and per review.
  - **Native** - I implement every task myself in this session, the way this harness runs work, then one fresh reviewer on the most capable model checks the whole branch. Cheapest and fastest; no independent review until the end. Runs well with a mid-tier session model, since the plan carries the design.

**When no execution method has already been supplied:**

**"Plan complete and saved to `docs/superpowers/plans/2026-12-01-internal-identity-mode.md`. Please review the plan. Which execution approach would you prefer?**

- **Subagent-driven** - A fresh subagent implements each task and a fresh reviewer checks it before the next one starts, then a whole-branch review at the end. Most thorough; costs a fresh context per task and per review.
- **Native** - I implement every task myself in this session, the way this harness runs work, then one fresh reviewer on the most capable model checks the whole branch. Cheapest and fastest; no independent review until the end. Runs well with a mid-tier session model, since the plan carries the design.

**If Subagent-driven chosen:**
- **REQUIRED SUB-SKILL:** Use superpowers:subagent-driven-development

**If Native chosen:**
- **REQUIRED SUB-SKILL:** Use superpowers:executing-plans