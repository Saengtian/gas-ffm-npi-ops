# Gantt Review Follow-ups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the five behaviour gaps from the whole-Gantt-arc review (Approach A): draggable PBR, spec-exact predecessor kinship, summary warn-date union, Styles.html provenance verification, and the recorded custom-row Subtasks spec-amend.

**Architecture:** Targeted edits in the existing five-part source layout (`Part1_Data.html` helpers/dicts, `Part2_App.html` save/warn, `Part3_ViewsA.html` descriptors/drag, `Part4_ViewsB.html` modal), all extended through the existing extracted-function test style in `tools/test-gantt-task-meta.mjs` and `tools/test-gantt-drag.mjs`. No new files, no refactors beyond the fixes.

**Tech Stack:** Vanilla JS/JSX-in-HTML (Babel/esbuild bundle via `tools/build.mjs`), Tailwind (`build:css`), Node assert-style test scripts (`tools/run-tests.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-14-gantt-review-followups-design.md`

## Global Constraints

- Work only in the `task/gantt-review-followups` worktree; commit explicit files only (never `git add -A`).
- TDD: RED first in `tools/test-gantt-task-meta.mjs` (and `tools/test-gantt-drag.mjs` where the drag allowlist is asserted), then GREEN.
- Any new user-visible text goes through `tr()` with en/th/ja keys.
- Build order per AGENTS.md: `npm run build`, then `npm run preview`, then `npm test`. The pre-commit digest check governs Bundle.html — every implementation task runs `npm run build` before committing and stages the regenerated `Bundle.html` with its sources.
- Never create a new deployment (`docs/deployment.md`); no merge or deployment in this work.
- Dependency semantics stay warn-only: nothing here may block a save or drag.

## Review Focus

1. **PBR dragged before MIH on any contributing line** → the existing neighbour-order guard refuses the whole move (`orderBad`), no partial shift. Pinned in Task 1 (`'mih', 'pbr']` FIELD_ORDER order + existing guard reuse).
2. **A line lacking `pbr` inside a PBR drag** → that line is skipped (`if (!sched[field]) return`), the rest shift. Pinned in Task 1.
3. **A stored predecessor that the kinship tightening now excludes** → the picker keeps it selected and visible with the excluded-predecessor label; saving never silently clears it. Pinned in Task 2.
4. **Summary save-warning union over-warns rather than under-warns** → at worst a false-positive toast; line/milestone/custom derivations unchanged. Pinned in Task 3 (gate on summary only).
5. **Rows/descriptors lacking `kind`/`depth` (legacy shapes, customs)** → exactly today's kinship behaviour. Pinned in Task 2 (missing-depth row kept).

---

### Task 1: PBR milestone draggable end-to-end

**Files:**
- Modify: `Part1_Data.html` (PBR row in `buildModelPhaseTaskPlan`, ~5086-5096)
- Modify: `Part3_ViewsA.html` (`openTaskModal` target ~3096-3108; `isDraggableBar` ~3111-3115; `finishBarDrag` milestone branch ~3171-3202; milestone grab-cursor allowlist ~3661)
- Modify: `Part2_App.html` (`handleSaveTask` milestone driving field ~2949-2957)
- Test: `tools/test-gantt-drag.mjs`, `tools/test-gantt-task-meta.mjs`

**Interfaces:**
- Consumes: existing `FIELD_ORDER` (Part3 ~3173, `pbr` last after `mih`), `lineGateSchedule`, `onRescheduleMoves`.
- Produces: PBR row carries `milestoneKind: 'PBR'` and `lineKeys: allRowKeys` (keeping `rowKeys`); task-modal target carries `milestoneIso`; PBR driving field is `'pbr'` in both drag and save-warn paths.

- [ ] **Step 1: Write the failing tests**

In `tools/test-gantt-drag.mjs`, after the OK2S assertions in `milestone rows carry milestoneKind and contributing lineKeys` (line ~83), add to that same check:

```js
  const pbrStart = part1.indexOf('id: `${project.id}-pbr`');
  assert.ok(pbrStart !== -1, 'PBR milestone row not found');
  const pbr = part1.slice(pbrStart, pbrStart + 700);
  assert.ok(pbr.includes("milestoneKind: 'PBR'"), 'PBR milestoneKind missing');
  assert.ok(pbr.includes('lineKeys: allRowKeys'), 'PBR lineKeys missing');
```

Add a new check after `milestone drop shifts only the driving field per contributing line`:

```js
check('PBR drags via the allowlists and shifts only pbr', () => {
  assert.ok(part3.includes("['BBR', 'BRR', 'OK2S', 'PBR']"), 'drag allowlist missing PBR');
  const start = part3.indexOf('const finishBarDrag');
  const win = part3.slice(start, start + 7000);
  assert.ok(win.includes("'pbr'"), 'PBR driving field missing');
  assert.ok(win.includes("'mih', 'pbr']"), 'pbr must stay last in FIELD_ORDER');
  assert.ok(win.includes('if (!sched[field]) return'), 'lines without the driving field must be skipped');
});
```

In `tools/test-gantt-task-meta.mjs`, add after the `Part2 handleSaveTask saves meta and warns…` check:

```js
check('Part2 milestone warn uses pbr for PBR targets', () => {
  const start = part2Src.indexOf('const handleSaveTask =');
  assert.ok(start !== -1, 'handleSaveTask not found');
  const win = part2Src.slice(start, start + 3000);
  assert.ok(win.includes("target.milestoneKind === 'PBR'"), 'PBR warn branch missing');
  assert.ok(win.includes('scheduleForm.pbr'), 'PBR warn does not read scheduleForm.pbr');
  assert.ok(win.includes('target.milestoneIso'), 'PBR warn lacks milestoneIso fallback');
});
```

- [ ] **Step 2: Run tests to verify RED**

Run: `node tools/test-gantt-drag.mjs; node tools/test-gantt-task-meta.mjs`
Expected: FAIL — `PBR milestoneKind missing`, `drag allowlist missing PBR`, `PBR warn branch missing`.

- [ ] **Step 3: Implement**

In `Part1_Data.html` PBR row push: add `milestoneKind: 'PBR',` and `lineKeys: allRowKeys,` (keep existing `rowKeys: allRowKeys`).

In `Part3_ViewsA.html`:
- `isDraggableBar`: allowlist becomes `['BBR', 'BRR', 'OK2S', 'PBR']`.
- `finishBarDrag` milestone guard (~3172): same allowlist.
- Milestone driving-field ternary (~3178-3185): add a PBR branch mapping to `'pbr'` (before the BBR/`brrEnd` fallthrough).
- Grab-cursor allowlist (~3661): same allowlist.
- `openTaskModal` target object (~3104): add `milestoneIso: taskRow.milestoneIso,`.

In `Part2_App.html` `handleSaveTask` driving chain (~2950-2955): add before the BBR branch:
`target.milestoneKind === 'PBR' ? scheduleForm.pbr || target.milestoneIso || null : …` (the modal form edits `pbr` directly — Part4 ~4098 — with the row's `milestoneIso` as fallback when the form field is empty).

- [ ] **Step 4: Run tests to verify GREEN, rebuild bundle**

Run: `node tools/test-gantt-drag.mjs; node tools/test-gantt-task-meta.mjs; npm run build`
Expected: both PASS; `Bundle.html` regenerated.

- [ ] **Step 5: Commit**

```bash
git add Part1_Data.html Part2_App.html Part3_ViewsA.html Bundle.html tools/test-gantt-drag.mjs tools/test-gantt-task-meta.mjs
git commit -m "feat: PBR milestone drags end-to-end"
```

---

### Task 2: Predecessor kinship tightening (milestone exemption, depth rule, excluded placeholder)

**Files:**
- Modify: `Part1_Data.html` (`ganttPredecessorOptions` ~4283-4301; i18n dicts near `ganttTask.missingPredecessor`)
- Modify: `Part3_ViewsA.html` (`buildTaskDescriptors` ~3061-3076)
- Modify: `Part4_ViewsB.html` (predecessor options/placeholder ~3887-3896 and ~4171-4177)
- Test: `tools/test-gantt-task-meta.mjs`

**Interfaces:**
- Consumes: descriptors `{ rowId, label, startIso, endIso, rowKeys, predecessorKey }` (Task 1 unchanged).
- Produces: descriptors additionally carry `kind: r.kind` and `depth: r.depth || 0`; `ganttPredecessorOptions(rows, targetRowId, targetRowKeys, targetInfo)` where `targetInfo` is an optional `{ kind, depth }` (existing 3-argument calls keep working with legacy behaviour); new i18n key `ganttTask.excludedPredecessor` in en/th/ja.

- [ ] **Step 1: Write the failing tests**

Add after the existing `M1: predecessor options exclude self…` check (~line 480):

```js
check('M1+: milestone candidates and milestone targets are always eligible', () => {
  const rows = [
    { rowId: 'line', label: 'L', startIso: '2026-01-01', rowKeys: ['a'] },
    { rowId: 'ms', label: 'BBR', startIso: '2026-01-02', rowKeys: ['a'], kind: 'milestone', depth: 0 },
    { rowId: 'anc', label: 'SUM', startIso: '2026-01-01', rowKeys: ['a', 'b'], kind: 'summary', depth: 0 }
  ];
  const out = ganttPredecessorOptions(rows, 'line', ['a'], { kind: 'line', depth: 1 });
  assert.deepEqual(out.map((o) => o.rowId), ['ms'],
    'milestone kept despite subset/equal scope; summary ancestor still excluded');
  const out2 = ganttPredecessorOptions(
    [
      { rowId: 'ms', label: 'PBR', startIso: '2026-02-01', rowKeys: ['a', 'b'], kind: 'milestone', depth: 0 },
      { rowId: 'child', label: 'L', startIso: '2026-01-01', rowKeys: ['a'], kind: 'line', depth: 1 }
    ],
    'ms', ['a', 'b'], { kind: 'milestone', depth: 0 }
  );
  assert.deepEqual(out2.map((o) => o.rowId), ['child'],
    'subset child stays eligible for a milestone target');
});

check('M1+: equal scope with differing depth excluded, missing depth keeps legacy behaviour', () => {
  const rows = [
    { rowId: 'anc', label: 'A', startIso: '2026-01-01', rowKeys: ['a'], kind: 'summary', depth: 0 },
    { rowId: 'peer', label: 'P', startIso: '2026-01-01', rowKeys: ['a'], kind: 'summary', depth: 1 },
    { rowId: 'plain', label: 'X', startIso: '2026-01-01', rowKeys: ['a'] }
  ];
  const out = ganttPredecessorOptions(rows, 't', ['a'], { kind: 'line', depth: 1 });
  assert.deepEqual(out.map((o) => o.rowId), ['peer', 'plain'],
    'depth mismatch on equal scope excluded; row without depth stays eligible as today');
});
```

Extend the descriptor source check (`M1: Part3 descriptors carry rowKeys…`, ~line 498) or add beside it:

```js
check('M1+: descriptors carry kind/depth; modal passes targetInfo and splits excluded vs missing', () => {
  const start = part3Src.indexOf('const buildTaskDescriptors');
  const win = part3Src.slice(start, start + 900);
  assert.ok(win.includes('kind: r.kind'), 'descriptor kind missing');
  assert.ok(win.includes('depth: r.depth'), 'descriptor depth missing');
  const modal = modalSlice();
  assert.ok(modal.includes('targetInfo'), 'modal does not pass targetInfo to ganttPredecessorOptions');
  assert.ok(modal.includes("tr('ganttTask.excludedPredecessor')"), 'excluded-predecessor placeholder missing');
});
```

Add `'ganttTask.excludedPredecessor'` to the key list asserted to exist ×3 in the i18n check (near line 265-275).

- [ ] **Step 2: Run test to verify RED**

Run: `node tools/test-gantt-task-meta.mjs`
Expected: FAIL — milestone/depth expectations and `descriptor kind missing` / `excluded-predecessor placeholder missing`.

- [ ] **Step 3: Implement**

`Part1_Data.html` — `ganttPredecessorOptions(rows, targetRowId, targetRowKeys, targetInfo)`:
- `const targetKind = targetInfo && targetInfo.kind;` and `const targetDepth = targetInfo && Number.isFinite(targetInfo.depth) ? targetInfo.depth : null;`
- Inside the filter, after the self-exclusion: if `row.kind === 'milestone' || targetKind === 'milestone'` → keep (return true).
- Existing proper-subset rule unchanged.
- New equal-scope rule: both key sets non-empty, equal size and every key in target (equal sets), `targetDepth !== null`, `Number.isFinite(row.depth)`, and depths differ → exclude. Equal depth stays eligible; missing depth on either side → eligible (legacy).
- Duplicate-label suffixing unchanged. Update the doc comment to state the milestone exemption and depth rule.

`Part1_Data.html` i18n: add `ganttTask.excludedPredecessor` beside `ganttTask.missingPredecessor` in all three dictionaries — EN `Excluded predecessor`, TH `งานก่อนหน้าที่ถูกยกเว้น`, JA `除外された前のタスク`.

`Part3_ViewsA.html` — `buildTaskDescriptors`: add `kind: r.kind,` and `depth: r.depth || 0,`.

`Part4_ViewsB.html`:
- Compute `const targetInfo = { kind: targetDescriptor?.kind || target.kind, depth: targetDescriptor?.depth ?? target.depth ?? 0 };` and pass it as the 4th argument (~3889).
- Placeholder split (~3890-3896): `const storedPredecessorRow = predecessorMissing ? (siblingRows || []).find((s) => ganttTaskMetaKey(target.project.id, s.rowId) === predecessorKey) : null;`
- Option render (~4172-4174): when `storedPredecessorRow` exists show `{tr('ganttTask.excludedPredecessor')}: {storedPredecessorRow.label}`; otherwise keep today's missing-predecessor option with the rowId.

- [ ] **Step 4: Run test to verify GREEN, rebuild bundle**

Run: `node tools/test-gantt-task-meta.mjs; npm run build`
Expected: PASS (including both pre-existing M1 checks — 3-argument legacy calls unchanged); `Bundle.html` regenerated.

- [ ] **Step 5: Commit**

```bash
git add Part1_Data.html Part3_ViewsA.html Part4_ViewsB.html Bundle.html tools/test-gantt-task-meta.mjs
git commit -m "fix: predecessor kinship matches spec (milestone exemption, depth rule)"
```

---

### Task 3: Summary save-warning dates union with rendered aggregate

**Files:**
- Modify: `Part2_App.html` (`handleSaveTask` ~2944-2984)
- Test: `tools/test-gantt-task-meta.mjs`

**Interfaces:**
- Consumes: `target.descriptors` (`{ rowId, startIso, endIso, predecessorKey }`, built in Part3 `openTaskModal`) and the form-derived `newStart`/`newFinish` from the existing else-branch.
- Produces: for `summary` targets only, warning bounds = union of form dates and the target's own descriptor dates (min start, max finish); no behaviour change for line/milestone/custom.

- [ ] **Step 1: Write the failing test**

Add after `Part2 handleSaveTask saves meta and warns on dependency violations`:

```js
check('Part2 summary save warn unions form dates with the rendered aggregate', () => {
  const start = part2Src.indexOf('const handleSaveTask =');
  assert.ok(start !== -1, 'handleSaveTask not found');
  const win = part2Src.slice(start, start + 3000);
  assert.ok(win.includes("target.kind === 'summary'"), 'summary union gate missing');
  assert.ok(win.includes('d.rowId === target.rowId'), 'own-descriptor lookup missing');
});
```

- [ ] **Step 2: Run test to verify RED**

Run: `node tools/test-gantt-task-meta.mjs`
Expected: FAIL — `summary union gate missing`.

- [ ] **Step 3: Implement**

In `handleSaveTask`, immediately after `const descriptors = target.descriptors || [];` (~2968) and before the `violated` checks, add:

```js
    if (target.kind === 'summary') {
      const selfDesc = descriptors.find((d) => d.rowId === target.rowId);
      if (selfDesc) {
        if (selfDesc.startIso && (!newStart || selfDesc.startIso < newStart)) newStart = selfDesc.startIso;
        if (selfDesc.endIso && (!newFinish || selfDesc.endIso > newFinish)) newFinish = selfDesc.endIso;
      }
    }
```

(ISO strings sort lexicographically; nulls on either side fall back cleanly. The rendered descriptor is the post-save aggregate the badge shows, so the toast can over-warn but never under-warn.)

- [ ] **Step 4: Run test to verify GREEN, rebuild bundle**

Run: `node tools/test-gantt-task-meta.mjs; npm run build`
Expected: PASS; `Bundle.html` regenerated.

- [ ] **Step 5: Commit**

```bash
git add Part2_App.html Bundle.html tools/test-gantt-task-meta.mjs
git commit -m "fix: summary save warnings union form and rendered dates"
```

---

### Task 4: Styles.html verification, spec errata note, final gates

**Files:**
- Verify: `Styles.html` (regenerated only via `npm run build:css`)
- Modify: `docs/superpowers/specs/2026-12-13-gantt-task-interaction-design.md` (appended follow-up note)
- Regenerate: `Bundle.html`, `LocalPreview.html`

**Interfaces:**
- Consumes: Tasks 1-3 committed; `build:css` script (`package.json`).
- Produces: verified-or-regenerated `Styles.html`; the custom-row Subtasks decision recorded in the original design doc; full-suite green evidence.

- [ ] **Step 1: Verify Styles.html provenance**

Run: `npm run build:css; git diff --stat -- Styles.html`
Expected: empty diff → Styles.html verified as-is, no change. If drifted → the regenerated file is committed in Step 5 (never hand-edit).

- [ ] **Step 2: Append the errata note**

Append at the end of `docs/superpowers/specs/2026-12-13-gantt-task-interaction-design.md` (original text untouched):

```markdown
## Follow-up note (2026-12-14)

Custom rows carry no `subtaskStage` of their own, so a modal Subtasks button
could only open a parent task's stage checklist — the wrong checklist, removed
during implementation. Decision: the task modal has **no Subtasks button for
custom rows**; the footer stays Remove-only. The guard test (no
`onOpenSubtasks` in the modal) stands. See
`2026-12-14-gantt-review-followups-design.md` §5.
```

- [ ] **Step 3: Full build order**

Run: `npm run build; npm run preview; npm test`
Expected: build + preview succeed; full suite PASS (all files, including `test-gantt-drag.mjs` and `test-gantt-task-meta.mjs`).

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/specs/2026-12-13-gantt-task-interaction-design.md Bundle.html LocalPreview.html
git commit -m "docs: record custom-row Subtasks spec-amend; final gates"
```

(Add `Styles.html` to this commit only if Step 1 showed drift.)

- [ ] **Step 5: Report**

Report the four commits, targeted-test RED→GREEN evidence, `build:css` drift result, and full `npm test` outcome. No merge, no deployment without separate approval.
