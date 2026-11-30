# Remove Save Conflict Modal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the deployed web app commit the browser's edits silently when another save landed, with no conflict dialog.

**Architecture:** The server's revision check stays as the first-attempt guard. `pushToGoogleSheet` in `Part2_App.html` replaces `openSyncConflict` with one unconditional retry that reuses the same payload; Apps Script already treats a missing `expectedRevision` as an unconditional write. The conflict state, handlers, modal component and render block are deleted, then the client bundle is rebuilt and the existing deployment is updated in place.

**Tech Stack:** React JSX split across `Part*.html`, esbuild via `tools/build.mjs`, Apps Script V8 via `clasp`, Node static tests.

**Spec:** `docs/superpowers/specs/2026-11-30-remove-save-conflict-modal-design.md`

## Global Constraints

- Browser edits win: on a stale-save response, retry the exact same payload unconditionally; never discard the browser's edits.
- No conflict modal, conflict toast, or conflict-paused autosave may remain in the served bundle.
- `Code.js` backend revision logic is unchanged; a missing/null `expectedRevision` already means unconditional write.
- `diffWorkspacePayloads` stays: the state-history modal still uses it.
- Published web-app URL must stay unchanged; update deployment `AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA` in place with the version number printed by `clasp create-version`.
- Rebuild `Bundle.html` with `node tools/build.mjs`; do not hand-edit generated files. Refresh `LocalPreview.html` with `python build_local_preview.py`.

## Review Focus

- A stale save response followed by a second user's save: the retry must still commit the first browser's payload, pinned by Task 1's static retry-content assertions.
- A broken server that keeps answering conflict: retry must be bounded, pinned by Task 1's retry-count assertion.
- Restore/history and autosave: removing conflict state must not leave dead guards that block them, pinned by Task 1's no-dead-guard assertions.
- The served bundle: source changes must reach the deployed HTML, pinned by Task 2's bundle assertions.
- Lost UI copy: USER_GUIDE must no longer tell users to choose a version, pinned by Task 2's documentation assertion.

---

### Task 1: Silent force-retry and removal of conflict UI

**Files:**
- Modify: `Part2_App.html` (conflict state/ref ~386/442, `updateSyncConflict`/`openSyncConflict` ~562-602, `pushToGoogleSheet` ~608-658, handlers ~662-690, autosave guard ~936, restore guard ~1075, modal render ~5057-5069)
- Modify: `Part5_Modules.html` (`SyncConflictModal` ~2515-2653)
- Modify: `USER_GUIDE.md` (~47, ~272)
- Modify: `PRODUCT.md` (~44)
- Create: `tools/test-no-save-conflict-modal.mjs`

**Interfaces:**
- Consumes: `resolveSaveResult(res, currentRevision)` -> `{ conflict: boolean, revision: number, warnings: string[] }`; `saveWorkspaceState(payloadJson, summary, expectedRevision, refreshMirrors, attemptId)`.
- Produces: `pushToGoogleSheet(summaryText, { toast, refreshMirrors, expectedRevision, payload, force })` where `force: true` sends `undefined` as the server's `expectedRevision` argument, and a conflict response triggers exactly one forced retry with the original payload and `force: true`.

- [ ] **Step 1: Write the failing static test**

Create `tools/test-no-save-conflict-modal.mjs` using `node:assert/strict`, reading `Part2_App.html` and `Part5_Modules.html`. Assert:
- `Part2_App.html` does not contain `SyncConflictModal`, `openSyncConflict`, `syncConflictRef`, or `setSyncConflict`.
- The `pushToGoogleSheet` body contains a `res && res.conflict` branch that calls `pushToGoogleSheet(` with `force: true` and `payload: payloadObject`.
- A `CONFLICT_RETRY_LIMIT` constant exists with value `1` and the retry is guarded by a retry-count argument.
- `Part5_Modules.html` has no `function SyncConflictModal(`.
- `diffWorkspacePayloads` still appears in `Part1_Data.html` and in the state-history modal region of `Part5_Modules.html`.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tools/test-no-save-conflict-modal.mjs`
Expected: FAIL on the first removed-symbol assertion.

- [ ] **Step 3: Implement the client change**

In `Part2_App.html`: delete conflict state/ref, `updateSyncConflict`, `openSyncConflict`, `handleConflictKeepLocal`, `handleConflictUseRemote`, their autosave/restore guards and the modal render block. In `pushToGoogleSheet`, stringify `const payloadObject = payload || buildWorkspacePayload()` once; add an internal `retryCount` option; on `outcome.conflict` and `retryCount < CONFLICT_RETRY_LIMIT`, call `pushToGoogleSheet(summaryText, { toast, refreshMirrors, payload: payloadObject, retryCount: retryCount + 1, force: true })` and return. When `force` is true, pass `undefined` where `saveWorkspaceState` expects `expectedRevision`. Keep the normal success path updating `revisionRef` and `cloudSync`.

In `Part5_Modules.html`: delete only the `SyncConflictModal` function block. Update `USER_GUIDE.md` and `PRODUCT.md` to describe silent last-write-wins instead of version choice.

- [ ] **Step 4: Run the tests to verify they pass**

Run:
```bash
node tools/test-no-save-conflict-modal.mjs
node tools/test-master-spec-import.mjs
node tools/test-master-spec-modal-fit.mjs
node tools/test-production-backend-config.mjs
```
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add Part2_App.html Part5_Modules.html USER_GUIDE.md PRODUCT.md tools/test-no-save-conflict-modal.mjs docs/superpowers/specs/2026-11-30-remove-save-conflict-modal-design.md docs/superpowers/plans/2026-11-30-remove-save-conflict-modal.md
git commit -m "fix: remove save conflict modal, silently commit local edits"
```

### Task 2: Rebuild and deploy the fix

**Files:**
- Generated: `Bundle.html`, `LocalPreview.html`
- No product source edits expected.

**Interfaces:**
- Consumes: Task 1's source files.
- Produces: rebuilt client bundle, refreshed local preview, and the existing production deployment serving the new client.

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
npx clasp create-version "Remove save conflict modal"
npx clasp update-deployment --versionNumber <printed version> --description "FFM Engineering Center" AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA
npx clasp deployments 1P6bU0XMzVJUglNiq5CmfUgiIQ7qQizjYlDhmiFcKH41jAreRiB1dYMME
```
Expected: push succeeds; deployment ID unchanged, description `FFM Engineering Center`, version equal to the one printed by `create-version`. If sign-in blocks a command, report it as a human step rather than bypassing it.

- [ ] **Step 4: Commit generated output and record evidence**

```bash
git add Bundle.html LocalPreview.html tools/test-no-save-conflict-modal.mjs
git commit -m "build: ship conflict-free client bundle"
```
Record the push/version/deployment output in the task report.
