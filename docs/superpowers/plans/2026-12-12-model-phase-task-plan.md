# Model × Phase Main-Task Plan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Timeline's per-config line rows with a per-Model × phase main-task plan: prep release tasks → BBR → BRR → 1st/2nd Build parents with 8 station children → OK2S → Shipment ETD→MIH → PBR, plus user-added parallel task rows.

**Architecture:** New pure helper `buildModelPhaseTaskPlan(project, buildItems, customTasks)` in Part1_Data aggregates the existing per-line schedules (from `buildSequencedGanttItems`, still computed for KPIs/bounds) into ordered task rows. Part3 renders those rows in the existing MS-Project outline canvas. A new persisted slice `parallelTasks` (mirroring `stageSubtasks`) holds user parallel tasks; Code.js PERSISTED_SLICES gains the key.

**Tech Stack:** Part1_Data.html / Part2_App.html / Part3_ViewsA.html / Code.js, tools/*.mjs tests, clasp deploy @115.

## Global Constraints
- Deploy only in place on pinned deployment AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA; next version @115.
- Work only in worktree GAS_FFM_CLONE_timeline-tasks (branch task/timeline-tasks); precise git add.
- Any new tr() key exists in en/th/ja.
- Release ritual: npm run build → npm run preview → node tools/run-tests.mjs.

## Review Focus
- Derived fixture ordering: BBR < BRR < mboStart, OK2S after last oqcEnd and before last etd.
- Single-config model shows only 1st Build; two configs split 1+1.
- OQC station equals the build's aggregate oqc window and opens the oqc gate.
- Parallel task add/remove persists via parallelTasks slice (preview localStorage mirror + live payload).
- Removing Side/Config + Conversions toggles: update nav-overflow TIMELINE_CONTROLS and timeline-style checks deliberately.

---
### Task 1: Part1 helpers + unit test
- Create tools/test-model-phase-task-plan.mjs; implement MODEL_PHASE_PREP_TASKS, MODEL_PHASE_BUILD_STATIONS, slice helpers, buildModelPhaseTaskPlan.
- [ ] Test fails, implement, test passes, commit.

### Task 2: Part3 task-plan rendering + add-parallel form
- Replace build/conversion row rendering with task rows; remove group/conversion toggles and drag machinery; keep KPI strip, overall bar, zoom, legend, footer.
- [ ] Build task-plan rows; update test-timeline-msproject-style + test-nav-overflow TIMELINE_CONTROLS.

### Task 3: parallelTasks persistence (Part2 + Code.js) + i18n
- [ ] State, payload, hydrate, handlers, props; PERSISTED_SLICES; en/th/ja keys.

### Task 4: Release @115
- [ ] build/preview/full suite green; browser verify; merge to integration; deploy in place @115; docs/deployment.md; push; session end.
