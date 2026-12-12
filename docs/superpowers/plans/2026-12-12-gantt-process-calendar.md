# Gantt Process Segments, Dependency Lines, Master Calendar, Add Project Entry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give each Build Timeline line row a 6-segment process bar (MBO → Main → 200% → OQC → Data summary → OK2S review) with user durations counted in working days from a master calendar, draw finish→start dependency arrows, and add visible Add Project buttons.

**Architecture:** Part1 gains pure calendar helpers (`isWorkingDayIso`, working-day walk-back), a respaced `getDefaultScheduleForRow(project, row, holidays)`, `lineProcessSegments(schedule)` (new-schedule + saved-override fallbacks), and `taskDependencyLinks(rows)`. Part3 renders segments/chevrons inside line bars, shades non-working columns, and draws an SVG dependency overlay using existing `getOffsetPx` geometry. Part2 holds the `holidays` slice (workspace payload + hydrate), threads it into schedule derivation, and owns the Add Project modal state. Part5 gains `MasterCalendarSection` on Program Setup. Code.js mirrors a `Holidays` tab.

**Tech Stack:** Vanilla JS + React (UMD globals, JSX-in-HTML parts), Google Apps Script (`clasp`), Node test suite (`tools/run-tests.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-12-gantt-process-calendar-design.md`

## Global Constraints

- Pinned deployment only: `AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA` — never create a new deployment (`clasp push -f` → `clasp version` → `clasp update-deployment`).
- Work only in worktree `D:\@DEV Projects\GAS_FFM_CLONE_gantt-segments`; precise `git add` (never `-A`); never commit main-checkout noise (`"FFM Data/"`, the two unapproved specs).
- Build order per change: `npm run build` → `npm run preview` → `node tools/run-tests.mjs`. Pre-commit verifies bundle digest.
- Process durations: MBO 1, Main Build 1, 200% 1, OQC 2, Data summary 1, OK2S review & approval 2 — all in **working days**, counted back from ETD. Prep 45d, BBR/BRR −7d offsets, and `pbr = etd+7` stay calendar days.
- No dependency editing, no predecessors column, no critical path.
- Saved per-line schedule overrides keep their dates; segments derived best-effort.
- New i18n keys must exist in en, th, ja.

## Review Focus

- ETD falling on a weekend/holiday: the walk-back must still land every segment on working days and never produce start > end.
- A saved override from the old spacing (no new fields): bar must still render sensible segments without NaN widths.
- Collapsed build parent: dependency arrows touching hidden rows must not render (or crash on missing row index).
- Empty holidays list (the seeded state): chain must equal the plain Mon–Fri working-day walk; weekend-only shading unchanged in effect.
- Very long holiday stretches (e.g. 10-day break): walk-back helpers must terminate and keep segment order.

---

### Task 1: Working-day helpers + respaced default schedule (Part1)

**Files:**
- Modify: `Part1_Data.html` (`getDefaultScheduleForRow` ~:3978, `lineGateSchedule` :1722, `buildSequencedGanttItems` :4181, `buildModelPhaseTaskPlan` :4328 area, `INITIAL_*` block)
- Test: `tools/test-gantt-working-days.mjs` (create), update `tools/test-preparation-milestones.mjs`, `tools/test-model-phase-task-plan.mjs`

**Interfaces:**
- Produces: `isWorkingDayIso(iso, holidays)`, `walkBackWorkingDays(iso, count, holidays)`, `normalizeHolidays(list)`, `INITIAL_HOLIDAYS = []`, `getDefaultScheduleForRow(project, row, holidays = [])` returning existing fields plus `pct200Start/pct200End`, `dataStart/dataEnd`, `ok2sStart/ok2sEnd`; `lineGateSchedule(project, lineKey, scheduleOverrides, holidays = [])`; `buildSequencedGanttItems(project, visibleMatrix, projGateLines, scheduleOverrides, sequenceMode, holidays = [])`.

- [ ] **Step 1: Write failing tests** in `tools/test-gantt-working-days.mjs` (extraction pattern like other Part1 tests): with ETD = Wed 2026-12-23 and no holidays, expect `ok2sStart=2026-12-21, ok2sEnd=2026-12-22, dataStart=dataEnd=2026-12-18` (Fri; weekend skipped), `oqcStart=2026-12-16, oqcEnd=2026-12-17, pct200=2026-12-15, main=2026-12-14, mbo=2026-12-11`; with a holiday on 2026-12-21 the chain stretches one working day earlier; with 2026-12-19 marked `working` (Saturday) it counts. Also assert `isWorkingDayIso` weekend/default/exception cases and that `etd`/`mih` are unchanged.
- [ ] **Step 2: Run to verify fail:** `node tools/test-gantt-working-days.mjs` → FAIL (helpers missing).
- [ ] **Step 3: Implement** helpers + respaced schedule in Part1. Walk-back: starting from ETD, step calendar days backwards counting only working days; assign segments in order OK2S review (2) → Data (1) → OQC (2) → 200% (1) → Main (1) → MBO (1). `brrEnd = addDaysIso(mboStart, -7)`, `bbr = addDaysIso(brrEnd, -7)`, `prepStart = addDaysIso(bbr, -45)`, `pbr = addDaysIso(etd, 7)` (all calendar).
- [ ] **Step 4: Thread `holidays`** through `lineGateSchedule` and `buildSequencedGanttItems` signatures (default `[]` keeps every other caller working).
- [ ] **Step 5: Update existing tests** that pin old spacing (`test-preparation-milestones.mjs`, `test-model-phase-task-plan.mjs`): recompute expected BBR/BRR/line dates under the new chain for their fixture ETDs; grep `tools/` for `oqcEnd`/`mainStart` offset assertions and fix each.
- [ ] **Step 6: Run** `node tools/test-gantt-working-days.mjs && node tools/test-preparation-milestones.mjs && node tools/test-model-phase-task-plan.mjs` → PASS.
- [ ] **Step 7: Commit** `git add Part1_Data.html tools/test-gantt-working-days.mjs tools/test-preparation-milestones.mjs tools/test-model-phase-task-plan.mjs` + any other test fixes; message `feat: working-day process chain in default schedule (@121)`.

### Task 2: Segments + dependency links derivation (Part1)

**Files:**
- Modify: `Part1_Data.html` (`buildModelPhaseTaskPlan` line rows ~:4477, OK2S milestone ~:4511)
- Test: in `tools/test-gantt-working-days.mjs`; extend `tools/test-model-phase-task-plan.mjs`

**Interfaces:**
- Produces: `lineProcessSegments(schedule)` → `[{key, startIso, endIso}]` for keys `mbo, main, pct200, oqc, data, ok2s` (invalid/empty ranges dropped); line rows gain `segments` and `endIso = ok2sEnd` (fallback: previous `lineDataEndOf` value); per-build OK2S `milestoneIso = max ok2sEnd` over the build's lines; `taskDependencyLinks(rows)` → `[{fromId, toId}]`.

- [ ] **Step 1: Write failing tests:** `lineProcessSegments` on a new-chain schedule returns 6 ordered segments; on an old-style saved schedule (`mainStart..mainEnd` 6 days, `oqcStart..oqcEnd`, no pct200/data/ok2s fields) returns mbo/main-carved/pct200/oqc/data/ok2s-per-fallbacks with no start>end; `taskDependencyLinks` on a 2-build plan contains bbr→brr, brr→build-1, each line→its `_ok2s`, `_ok2s`→`_shipment`, last `_shipment`→pbr, and nothing else.
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement** `lineProcessSegments` + `taskDependencyLinks`; wire into `buildModelPhaseTaskPlan` (line row `endIso`/`segments`; build parent start stays min mboStart; OK2S milestone from max ok2sEnd with fallback to old `oqcEnd+1` when no new fields).
- [ ] **Step 4: Run** both test files → PASS.
- [ ] **Step 5: Commit** `git add Part1_Data.html tools/test-gantt-working-days.mjs tools/test-model-phase-task-plan.mjs`; message `feat: line process segments and dependency link derivation (@121)`.

### Task 3: Holidays slice — state, hydrate, payload, Holidays tab (Part2 + Code.js)

**Files:**
- Modify: `Part2_App.html` (state ~:768, hydrate ~:1106, payload builder — find `scheduleOverrides:` key), `Code.js` (tab list :302, payload keys ~:101, writeTable block after MasterSpecs :2710)
- Test: `tools/test-gantt-working-days.mjs` (string checks)

**Interfaces:**
- Produces: App state `holidays`/`setHolidays`; workspace payload key `holidays`; `Holidays` sheet tab cols `[ID, Date, Name, Type]`; `handleSaveHolidays(nextList)` (normalize + set).

- [ ] **Step 1: Write failing string checks:** Part2 contains `data.holidays`, `holidays,` in payload, `useState(INITIAL_HOLIDAYS)`; Code.js contains `'Holidays'` tab + `writeTable('Holidays'`.
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement** state + hydrate (`if (Array.isArray(data.holidays)) setHolidays(normalizeHolidays(data.holidays));`) + payload key + Code.js tab/mirror block mirroring the MasterSpecs pattern (`payload.holidays` rows `[id, date, name, type]`).
- [ ] **Step 4: Run** test → PASS.
- [ ] **Step 5: Commit** `git add Part2_App.html Code.js tools/test-gantt-working-days.mjs`; message `feat: holidays slice with sheet mirror (@121)`.

### Task 4: Master Calendar editor section (Part5) + threading

**Files:**
- Modify: `Part5_Modules.html` (`ProgramSetupPage` ~:6572 — new `MasterCalendarSection` component + section), `Part2_App.html` (pass `holidays` + `onSaveHolidays` to `ProgramSetupPage` :5611), `Part1_Data.html` (i18n `cal.*` ×3)
- Test: `tools/test-gantt-working-days.mjs` (string checks: `function MasterCalendarSection(`, `cal.title` ×3)

**Interfaces:**
- Produces: `MasterCalendarSection({ holidays, onSaveHolidays, canEdit })` — date input, name input, type select (`holiday`/`working`), Add button, sorted list with per-row delete; keys `cal.title`, `cal.hint`, `cal.date`, `cal.name`, `cal.type`, `cal.holiday`, `cal.working`, `cal.add`, `cal.delete`, `cal.empty`.

- [ ] **Step 1: Write failing string checks.**
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement** component (mirror existing form/list styling in Part5; `useTranslate` `tr('cal.…')`), i18n keys en/th/ja, props threading from App.
- [ ] **Step 4: Run** test → PASS.
- [ ] **Step 5: Commit** `git add Part5_Modules.html Part2_App.html Part1_Data.html tools/test-gantt-working-days.mjs`; message `feat: master calendar editor in Program Setup (@121)`.

### Task 5: Segmented bar rendering + chevrons + calendar shading (Part3)

**Files:**
- Modify: `Part3_ViewsA.html` (timeline component: `calendarTicks` ~:2510, day shading ~:2862/:3277, line bar ~:3294–3316; receive `holidays` prop from its Part2 mount), `Part2_App.html` (pass `holidays` to timeline view), `Part1_Data.html` (segment label i18n if missing: `gantt.seg200`, `gantt.segData`, `gantt.segOk2s` ×3 — reuse existing gate labels where present)
- Test: `tools/test-gantt-working-days.mjs` (string checks: `data-segment`, `isWorkingDayIso` usage in Part3)

**Interfaces:**
- Consumes: Task 2 `segments` on line rows; Task 3 `holidays` prop.
- Produces: line bars render per-segment flex children (`data-segment={key}`, width ∝ days×`dayWidthPx`, gate-tone classes with lighter shades for `pct200`/`data`), `ChevronRight` separators, per-segment `title`, existing progress overlay + click-to-gate unchanged; day columns shade via `!isWorkingDayIso(iso, holidays)`.

- [ ] **Step 1: Write failing string checks.**
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement.** In `calendarTicks`, replace/augment `isWeekend` with calendar-aware off-day flag (`isOff`); update the two shading sites. In the bar button, when `taskRow.kind === 'line'` and `taskRow.segments?.length`, render segment divs inside a relative flex container; keep the progress overlay span on top; keep whole-bar click opening `gateId`.
- [ ] **Step 4: Run** test → PASS.
- [ ] **Step 5: Commit** `git add Part3_ViewsA.html Part2_App.html Part1_Data.html tools/test-gantt-working-days.mjs`; message `feat: segmented line bars with chevrons and calendar shading (@121)`.

### Task 6: Dependency SVG overlay (Part3)

**Files:**
- Modify: `Part3_ViewsA.html` (lane/track container in timeline render; row height read from existing row markup — reuse its px value)
- Test: `tools/test-gantt-working-days.mjs` (string checks: `taskDependencyLinks(`, `data-testid="gantt-dep-links"`)

**Interfaces:**
- Consumes: Task 2 `taskDependencyLinks(rows)`; existing `getOffsetPx`.
- Produces: absolute `<svg data-testid="gantt-dep-links">` inside each program lane's relative track container; for each link whose rows are both visible, an elbow path from predecessor end (x = offset(end)+dayWidth, y = rowCenter) to successor start (x = offset(start), y = succCenter), drawn only when `succX >= predX - 4`; arrowhead marker; `pointer-events-none`.

- [ ] **Step 1: Write failing string checks.**
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement.** Build a `rowIndexById` map from the currently visible rows; skip links with missing indices (collapsed). Path: `M x1 y1 H midX V y2 H x2` with midX halfway; stroke slate-400, no fill.
- [ ] **Step 4: Run** test → PASS.
- [ ] **Step 5: Commit** `git add Part3_ViewsA.html tools/test-gantt-working-days.mjs`; message `feat: dependency arrows overlay on Gantt lanes (@121)`.

### Task 7: Add Project buttons + modal (Part2/Part3/Part4/Part5)

**Files:**
- Modify: `Part2_App.html` (`newProjectModalOpen` state; `handleCreateProject` wrapper closes modal; mount modal with existing `NewProjectForm`; pass `onAddProject` to Projects view + timeline view), `Part3_ViewsA.html` (buttons in Projects header + Build Timeline header), `Part1_Data.html` (i18n `proj.addProject` ×3 if missing — check `ui.program` first)
- Test: `tools/test-gantt-working-days.mjs` (string checks: `onAddProject`, `newProjectModalOpen`)

**Interfaces:**
- Consumes: existing `NewProjectForm` (Part4 ~:2116) + `handleCreateProject(form)` (Part2 :2268).
- Produces: `onAddProject` prop on the two views; buttons calling it; modal shell (existing modal pattern) hosting `NewProjectForm` with `onSubmit` = create + close.

- [ ] **Step 1: Write failing string checks.**
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement.** Check `NewProjectForm` props first; reuse exactly. Buttons: `+ Add Project` (`Plus` icon exists) in both headers, hidden when `!canEditWorkspace` if those views already gate create actions that way.
- [ ] **Step 4: Run** test → PASS.
- [ ] **Step 5: Commit** `git add Part2_App.html Part3_ViewsA.html Part4_ViewsB.html Part1_Data.html tools/test-gantt-working-days.mjs`; message `feat: visible Add Project entry points (@121)`.

### Task 8: Full verification + release @121

**Files:**
- Modify: generated `Bundle.html`, `Styles.html`, `LocalPreview.html`; `docs/deployment.md`

- [ ] **Step 1:** `npm run build && npm run preview && node tools/run-tests.mjs` in worktree → all green (expect 64 files).
- [ ] **Step 2: Browser verify** via temp `_preview121_verify.html` copy in main checkout: 4-config program line bars show 6 segments + chevrons; dependency arrows visible between BBR→BRR→1st Build and line→OK2S→Shipment→PBR; collapse a build hides its arrows; add a holiday mid-chain in Program Setup → chain stretches, Tech/Unshade correct; Add Project button (Projects + Timeline) opens modal and creates a program; console clean. Delete temp copy.
- [ ] **Step 3: Commit** precise adds (all touched sources + generated + tests + spec/plan docs): `ui: Gantt process segments, dependency lines, master calendar, Add Project entry (@121)`.
- [ ] **Step 4:** Merge `--no-ff task/gantt-segments` into `integration` in main checkout; regenerate `Bundle.html`/`LocalPreview.html`/`Styles.html` if generated-file conflicts.
- [ ] **Step 5: Deploy @121 in place:** `clasp push -f` → `clasp version "Build 121: Gantt process segments, dependency lines, master calendar, Add Project"` → `clasp update-deployment AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA --versionNumber 121`; verify `clasp deployments` shows only @HEAD + pinned @121.
- [ ] **Step 6:** Update `docs/deployment.md` (@121 row + paragraph above @120, bundle id from merged build), commit `docs: record live deployment @121`, push `integration`, `npm run session end gantt-segments`.
