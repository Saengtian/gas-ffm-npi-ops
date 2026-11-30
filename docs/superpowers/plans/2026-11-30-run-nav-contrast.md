# RUN Nav Header Contrast Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the expanded sidebar group header (`RUN`) clearly brighter than closed group headers without changing navigation behavior or data.

**Architecture:** Update the existing nav-group button class in `Part2_App.html` to branch on `groupOpen`. Keep closed headers on their current muted/hover classes. `Bundle.html` remains generated output and is rebuilt from source. Existing in-place deployment URL must not change.

**Tech Stack:** Google Apps Script HTML client, React JSX, Tailwind utility classes, Node regression script, clasp deployment.

**Spec:** `docs/superpowers/specs/2026-11-30-run-nav-contrast-design.md`

## Global Constraints

- No commits: user preference for this task is no git commits.
- No data changes.
- Existing web app URL must remain `https://script.google.com/a/macros/minebea.co.th/s/AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA/exec`.
- Deployment ID must remain `AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA`.
- The deployment description remains `FFM Engineering Center`.
- Do not modify nav items, badges, or the active-view blue styling.

## Review Focus

- `RUN` while expanded must be white, not muted — pinned by the source assertion in Task 1 and computed-style check in Task 2.
- Closed `DECIDE` / `RECORD` / `REVIEW` headers must remain `text-slate-400` — pinned by the closed-branch assertion in Task 1.
- Closed-header hover must still brighten text and add the dark hover background — pinned by the hover-class assertion in Task 1.
- Active nav items must keep `bg-blue-600 text-white shadow-xs` — pinned by the unchanged-active-class assertion in Task 1.
- Generated `Bundle.html` and the live app must reflect the source change — pinned by rebuild plus live computed-style check in Task 2.

---

### Task 1: Add contrast regression test and source fix

**Files:**
- Create: `tools/test-nav-group-contrast.mjs`
- Modify: `Part2_App.html:3717-3727`

**Interfaces:**
- Consumes: existing `groupOpen` boolean in the `navGroups.map` renderer.
- Produces: conditional class string on the nav-group button; no new function or exported value.

- [x] **Step 1: Write the failing test**

Create `tools/test-nav-group-contrast.mjs`. It must:
- read `Part2_App.html`;
- isolate the `navGroups.map` block up to `{groupOpen && items.map`;
- assert the group button class contains `groupOpen ? 'text-white' : 'text-slate-400 hover:text-white hover:bg-slate-900'` with whitespace-tolerant matching;
- assert the active item class `bg-blue-600 text-white shadow-xs` is still present in the file.

- [x] **Step 2: Run the test and verify it fails**

Run: `node tools/test-nav-group-contrast.mjs`  
Expected: FAIL because the group button still uses a fixed `text-slate-400 hover:text-white` class.

- [x] **Step 3: Apply the minimal source change**

In `Part2_App.html`, replace the fixed group-button class:

`text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-white hover:bg-slate-900 transition-colors`

with a conditional class using the same base utilities:

`text-[11px] font-bold uppercase tracking-wider transition-colors ${groupOpen ? 'text-white' : 'text-slate-400 hover:text-white hover:bg-slate-900'}`

- [x] **Step 4: Run the test and verify it passes**

Run: `node tools/test-nav-group-contrast.mjs`  
Expected: PASS with both assertions satisfied.

- [x] **Step 5: Run the existing regression suites**

Run: `node tools/test-cpk-import-merge.mjs; node tools/test-master-spec-modal-fit.mjs; node tools/test-master-spec-import.mjs; node tools/test-production-backend-config.mjs`  
Expected: all suites PASS.

- [x] **Step 6: Do not commit**

No `git add` or `git commit`.

### Task 2: Rebuild, deploy, and verify live contrast

**Files:**
- Modify by generator: `Bundle.html`
- Deploy from working tree; no source file changes beyond Task 1.

**Interfaces:**
- Consumes: generated `Bundle.html` from `node tools/build.mjs`.
- Produces: updated in-place deployment at the unchanged URL.

- [x] **Step 1: Rebuild the served bundle**

Run: `node tools/build.mjs`  
Expected: command exits 0 and prints a new `Bundle.html` digest.

- [x] **Step 2: Push and update the existing deployment**

Run:
- `npx clasp push --force`
- `npx clasp create-version "Highlight open nav group"`
- `npx clasp update-deployment --versionNumber <new-version> --description "FFM Engineering Center" AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA`

Expected: existing deployment reports the new version and keeps the description `FFM Engineering Center`.

- [x] **Step 3: Verify the live app**

Reload the existing production tab. In the app iframe, inspect the `RUN` group-header span and confirm computed `color` is `rgb(255, 255, 255)`. Confirm a closed group header span is `rgb(148, 163, 184)`. Confirm no browser console errors.

- [x] **Step 4: Do not commit**

No `git add` or `git commit`.
