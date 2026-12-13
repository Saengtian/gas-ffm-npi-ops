# Preparation Group Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the six preparation releases, BBR and BRR under one `Preparation` parent row in the Build Timeline, and retile the six release bars so none of them overlaps another.

**Architecture:** `buildModelPhaseTaskPlan` (`Part1_Data.html`) gains a `phase` parent row and pushes the eight preparation rows at `depth: 1`; the six slice boundaries are computed by a new pure helper that scales the existing relative lengths to the window, so the bars tile it end to end. `BuildTimelineGanttView` (`Part3_ViewsA.html`) styles the new `phase` kind like the build summary bar, which also excludes it from drag by construction. One label key goes into all three dictionaries.

**Tech Stack:** React 18 via Babel-in-browser modules, HTML parts concatenated by `tools/build.mjs`, Node `assert` guard tests.

**Spec:** `docs/superpowers/specs/2026-12-13-preparation-group-design.md`

## Global Constraints

- Every user-visible string exists in EN, TH and JA (`Part1_Data.html` dictionaries); no English-only literal in JSX.
- Do not change `computeProductionMetrics`, any schedule field, `scheduleOverrides`, or another view's preparation rendering.
- The `phase` row must never be draggable and must never render the edit-schedule pencil.
- Process order is irrelevant here; preparation order is `MODEL_PHASE_PREP_TASKS` (array order).
- After any source change run `npm run build`, then `npm run preview`, then `npm test`.
- Every source commit also rebuilds and stages `Bundle.html` and `LocalPreview.html` (pre-commit hook requires the bundle to match its sources); commit only listed files, never `git add -A`.

## Review Focus

- A program with a single build item (one config, one line): the preparation window still yields six non-empty, contiguous slices.
- A preparation window shorter than six days: slices must stay non-overlapping and never invert (end before start).
- A custom parallel task anchored to a preparation row or to the top of the plan: it must still land where asked now that preparation rows sit one level deeper.
- A program whose BBR equals prepStart (zero-length window): the rows must render without NaN or negative widths.
- Collapsing the `Preparation` row: BBR and BRR must hide with the other children, and the chevron must reappear when expanded.

---

### Task 1: Sequential slices and the phase parent row

**Files:**
- Modify: `Part1_Data.html` (`MODEL_PHASE_PREP_TASKS` at 4678-4685, `modelPhaseWindowSlice` 4688-4695, `buildModelPhaseTaskPlan` prep block 4794-4833)
- Test: `tools/test-model-phase-task-plan.mjs`

**Interfaces:**
- Produces: `modelPhaseSequentialSlices(tasks: {startPct:number,endPct:number}[], startIso: string, endIso: string): {startIso:string,endIso:string}[]` — one slice per task, in array order, contiguous and non-overlapping; the first starts at `startIso`, the last ends at `endIso`.
- Produces: plan rows with `kind: 'phase'`, `id: \`${project.id}-phase-prep\``, `depth: 0`, `startIso` = earliest prep start, `endIso` = BRR, `gateId: 'prep'`, `subtaskStage: 'prep'`, `subtaskIndex: null`, `labelKey: 'timeline.phasePreparation'`; the six preparation rows and both milestones carry `depth: 1`.

- [ ] **Step 1: Write the failing tests**

In `tools/test-model-phase-task-plan.mjs`, change the row-order check to expect `'Preparation'` first and `assert.equal(plan.length, 21)`, and add:

```js
check('preparation tasks tile the window without overlapping', () => {
  const prep = plan.filter((r) => r.kind === 'task' && r.gateId === 'prep');
  assert.equal(prep.length, 6);
  const bbrIso = plan.find((r) => r.label === 'BBR').milestoneIso;
  assert.equal(prep[prep.length - 1].endIso, bbrIso, 'last prep task ends at BBR');
  for (let i = 1; i < prep.length; i += 1) {
    assert.equal(addDaysIso(prep[i - 1].endIso, 1), prep[i].startIso, `${prep[i].label} must start the day after ${prep[i - 1].label}`);
  }
  prep.forEach((r) => assert.ok(r.startIso <= r.endIso, `${r.label} inverted`));
});

check('BBR and BRR are children of the Preparation row', () => {
  const parent = plan.find((r) => r.kind === 'phase');
  assert.equal(parent.label, 'Preparation');
  assert.equal(parent.depth, 0);
  assert.equal(parent.gateId, 'prep');
  assert.equal(plan.indexOf(parent), 0);
  const bbr = plan.find((r) => r.label === 'BBR');
  const brr = plan.find((r) => r.label === 'BRR');
  assert.equal(bbr.depth, 1);
  assert.equal(brr.depth, 1);
  assert.ok(parent.endIso >= brr.milestoneIso, 'phase spans through BRR');
});

check('a one-day preparation window still yields six ordered slices', () => {
  const slices = modelPhaseSequentialSlices(
    [{ startPct: 0, endPct: 20 }, { startPct: 10, endPct: 40 }, { startPct: 20, endPct: 60 }],
    '2026-11-01',
    '2026-11-01'
  );
  assert.equal(slices.length, 3);
  slices.forEach((s) => assert.equal(s.startIso, '2026-11-01'));
});
```

Add `modelPhaseSequentialSlices` to the `new Function(...)` return list in that file's loader (line 34) and `addDaysIso` is already returned.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node tools/test-model-phase-task-plan.mjs`
Expected: FAIL — the row order no longer matches (`Preparation` missing) and `modelPhaseSequentialSlices is not defined`.

- [ ] **Step 3: Implement the slices and the parent row in `Part1_Data.html`**

`modelPhaseSequentialSlices` sits directly below `modelPhaseWindowSlice`: total weight is the sum of `endPct - startPct`; boundary *k* is `cumulative weight through k / total * 100`; task *k* gets `modelPhaseWindowSlice(startIso, endIso, previousBoundary, boundary)` with the first boundary 0 and the last forced to 100 (guard total weight 0 by giving every task an equal share).

In the prep block of `buildModelPhaseTaskPlan` (4794-4833), replace the per-task `modelPhaseWindowSlice(prepStart, bbr, task.startPct, task.endPct)` call with the matching entry of `modelPhaseSequentialSlices(MODEL_PHASE_PREP_TASKS, prepStart, bbr)`; push a `phase` row before the loop (start `prepStart`, end `brrEnd`, `label: 'Preparation'`, `labelKey: 'timeline.phasePreparation'`, `subtaskStage: 'prep'`, `subtaskIndex: null`, `hasHold: false`); and set `depth: 1` on the six preparation rows, the BBR row and the BRR row.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node tools/test-model-phase-task-plan.mjs`
Expected: PASS (all checks, including the three new ones).

- [ ] **Step 5: Build, preview, full suite**

Run: `npm run build`, `npm run preview`, `npm test`
Expected: build prints the bundle digest; `npm test` reports all files passing with no new failures.

- [ ] **Step 6: Commit**

```bash
git add Part1_Data.html tools/test-model-phase-task-plan.mjs Bundle.html LocalPreview.html
git commit -m "feat: group preparation under one phase row and tile its tasks"
```

---

### Task 2: The phase bar and its translated label

**Files:**
- Modify: `Part3_ViewsA.html:3191` (summary tint), `3295` (frozen label), `3163-3176` (`barClass`), `3528` (bar label)
- Modify: `Part1_Data.html` dictionaries (EN `timeline.*` block, TH, JA)
- Test: `tools/test-stage-subtasks.mjs`

**Interfaces:**
- Consumes: `kind: 'phase'` rows and `labelKey` from Task 1.
- Produces: `tr('timeline.phasePreparation')` in all three dictionaries.

- [ ] **Step 1: Write the failing tests**

Append to `tools/test-stage-subtasks.mjs`:

```js
check('the Preparation row reads as a summary bar in every language', () => {
  assert.match(viewsSrc, /taskRow\.kind === 'summary' \|\| taskRow\.kind === 'phase'/);
  assert.match(viewsSrc, /taskRow\.labelKey \? tr\(taskRow\.labelKey\) : taskRow\.label/);
  assert.doesNotMatch(viewsSrc, /isDraggableBar[\s\S]{0,200}'phase'/);
  const keys = (dataSrc.match(/'timeline\.phasePreparation':/g) || []).length;
  assert.equal(keys, 3, 'timeline.phasePreparation must exist in en, th and ja');
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `node tools/test-stage-subtasks.mjs`
Expected: FAIL on the first assertion (`phase` not handled yet).

- [ ] **Step 3: Implement the rendering and the strings**

In `Part3_ViewsA.html`: `barClass` gains `phase` beside `summary` (same slate classes); the row tint at 3191 becomes `taskRow.kind === 'summary' || taskRow.kind === 'phase'`; the frozen label at 3295 and the bar label at 3528 become `{taskRow.labelKey ? tr(taskRow.labelKey) : taskRow.label}`; leave `isDraggableBar` and the pencil condition untouched (they key off `summary`/`line`/`custom`, so `phase` is excluded).

In `Part1_Data.html`, add `'timeline.phasePreparation'` to each dictionary beside the existing `timeline.subtasks` entry: EN `'Preparation'`, TH `'การเตรียมการ'`, JA `'準備'`.

- [ ] **Step 4: Run it to verify it passes**

Run: `node tools/test-stage-subtasks.mjs`
Expected: PASS.

- [ ] **Step 5: Build, preview, full suite, browser check**

Run: `npm run build`, `npm run preview`, `npm test`; then serve `LocalPreview.html` and open Build Plan & Status → Build Timeline (Gantt).
Expected: `Preparation` is row 1 with a chevron; the six releases, BBR and BRR are indented beneath it in a contiguous staircase; dragging a preparation bar does nothing; the parent's percentage is the Preparation checklist score; collapsing hides the eight children.

- [ ] **Step 6: Commit**

```bash
git add Part3_ViewsA.html Part1_Data.html tools/test-stage-subtasks.mjs Bundle.html LocalPreview.html
git commit -m "feat: draw the Preparation phase bar and name it in every language"
```
