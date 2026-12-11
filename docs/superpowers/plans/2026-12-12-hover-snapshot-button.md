# Hover Snapshot Button Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every section/card on every page gets a transparent snapshot button at its top-right when hovered; clicking downloads that section as a PNG.

**Architecture:** One `SectionSnapshotOverlay` component mounted once in App (Part2). A delegated `pointerover` listener walks up from the hovered node to the nearest `<section>` or card-class element inside `<main>` (or a dialog); a fixed ghost button (Camera icon, low opacity until hovered) is positioned at the target's top-right and tracks scroll/resize. On click the node is cloned, computed styles are inlined onto the clone (sticky/fixed normalized, form values and canvases carried over), serialized through an SVG `foreignObject`, rasterized at 2x, and downloaded as `<heading-slug>-<stamp>.png`. Pure helpers (`snapshotIsCardClass`, `snapshotFileName`, `snapshotStamp`, `SNAPSHOT_STYLE_PROPS`) live in Part1_Data.html beside the other pure helpers.

**Tech Stack:** Part1_Data.html (helpers + `ui.snapshot` i18n en/th/ja), Part2_App.html (overlay component + mount), Icons.html (Camera), tools/test-section-snapshot.mjs, clasp deploy @118.

## Global Constraints
- Deploy only in place on the pinned deployment; next version @118.
- Work only in worktree GAS_FFM_CLONE_snapshot-button (branch task/snapshot-button); precise git adds.
- New tr() key exists in en/th/ja.
- Release ritual: npm run build → npm run preview → node tools/run-tests.mjs.
- Original section stays fully interactive; the button appears only on hover and never appears in the PNG.

## Review Focus
- Button does not flicker when the pointer moves onto the button itself; hides when leaving the section.
- PNG contains the section with correct colors in dark mode (computed styles, not classes).
- No console errors on hover/click in LocalPreview; download fires with a sane filename.

---
### Task 1: Part1 helpers + i18n, Icons Camera
- [ ] `snapshotIsCardClass`, `snapshotFileName`, `snapshotStamp`, `SNAPSHOT_STYLE_PROPS`; `ui.snapshot` x3; Camera icon.

### Task 2: Part2 overlay component + mount
- [ ] `SectionSnapshotOverlay` + serialization helpers; mount in App with `notify={showToast}`.

### Task 3: Tests + release @118
- [ ] tools/test-section-snapshot.mjs; build/preview/suite; browser verify; merge; deploy @118 in place; deployment.md; session end.
