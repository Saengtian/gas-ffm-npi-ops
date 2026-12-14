# Gantt review follow-ups — design (2026-12-14)

Status: approved 2026-12-14. Approach A (targeted behaviour-gap fixes) picked by the
user from the whole-Gantt-arc two-axis review (`git diff 3bb972c...HEAD`), with the
custom-row Subtasks call resolved as **spec-amend** (see §5).

## Intent

The whole-arc review of the Gantt task-interaction work (design
`2026-12-13-gantt-task-interaction-design.md`, commits `9ca1e96`…`cbcd5f7`) surfaced a
handful of real behaviour gaps plus judgement-call smells. This work closes the
behaviour gaps only. The five earlier deferred minors (`ba418a9`) are substantively
implemented and are not reopened except where the kinship tightening below extends M1.

## Approaches considered

- **A. Targeted behaviour-gap fixes (picked).** Fix the Spec-axis gaps and verify
  Styles.html provenance; accept the judgement-call smells as existing patterns.
- **B. Full polish.** A plus every smell refactor (rename the deletion count field,
  extract prefix/plural helpers, carry predecessorKey on options, bundle the meta
  data clump). Rejected: high churn and regression risk for labelled judgement calls,
  several of which (kind cascades, feature spread across the five parts) are
  necessary shapes of this codebase, not defects.
- **C. Close as-is.** Rejected: the PBR drag gap, kinship edges, and summary warning
  divergence are real user-visible inconsistencies.

## Goals

1. **PBR milestone is draggable end-to-end**, like BBR/BRR/OK2S.
2. **Predecessor kinship matches the spec** ("any other row except itself and
   ancestors/descendants; milestones may be predecessors").
3. **Summary save warnings cannot diverge silently from the rendered badge** —
   the warn-only toast accounts for both the edited form and the rendered aggregate.
4. **Styles.html provenance verified** by regeneration check, not by assumption.
5. **Custom-row Subtasks decision recorded**: no button; spec amended.

## Non-goals

- No smell refactoring beyond what the fixes below require.
- No action on the procedural deployment-record finding (approvals existed in
  session; only the in-diff evidence was missing).
- No deployment and no merge in this work — both need separate approval.
- Dependency semantics stay warn-only: nothing in this work may block a save or drag.

## Constraints

- Work only in the `task/gantt-review-followups` worktree; commit explicit files
  only (never `git add -A`).
- TDD: RED first in `tools/test-gantt-task-meta.mjs` (and `tools/test-gantt-drag.mjs`
  where the drag allowlist is asserted), then GREEN.
- Any new user-visible text goes through `tr()` with en/th/ja keys.
- Build order per AGENTS.md: `npm run build`, then `npm run preview`, then
  `npm test`. The pre-commit digest check governs Bundle.html.
- Never create a new deployment (`docs/deployment.md`).

## Detailed design

### 1. PBR milestone drag

- Part1 `buildModelPhaseTaskPlan`: the PBR row gains `milestoneKind: 'PBR'` and
  `lineKeys: allRowKeys` (keeping `rowKeys`, which existing consumers read).
- Part3: add `'PBR'` to the draggable-milestone allowlists (`isDraggableBar`,
  `finishBarDrag` milestone branch) and map its driving field explicitly to `pbr`;
  the existing per-line move loop (`row.lineKeys || row.rowKeys` →
  `onRescheduleMoves`) and neighbour-order guard apply unchanged (`pbr` is already
  last in `FIELD_ORDER`, previous field `mih`).
- Part2 `handleSaveTask` warning derivation: milestone driving field for PBR is
  `pbr` from the schedule form instead of falling through to `brrEnd` (the current
  bug). Builder verifies the exact form field during recon and adds a sensible
  fallback to the row's `milestoneIso` if absent.

### 2. Predecessor kinship tightening

- Part3 `buildTaskDescriptors`: add `kind: r.kind` and `depth: r.depth || 0`.
- Part1 `ganttPredecessorOptions`: extend so the target's kind/depth are known
  (builder picks the exact signature, e.g. a trailing options parameter, keeping
  existing three-argument test calls working with non-milestone defaults). Rules,
  in order:
  1. Exclude the target row itself (by `rowId`).
  2. If target **or** candidate is a milestone → eligible (no scope exclusion);
     milestones may be predecessors, and a milestone target's scope carries no
     ancestor/descendant meaning.
  3. Both scopes non-empty and one strictly contains the other → excluded
     (existing proper-subset rule, unchanged).
  4. Scopes equal and non-empty with differing depths → excluded (a
     phase/summary ancestor sharing its descendant's exact scope). Equal scope
     with equal depth stays eligible (peers).
  5. Scope-less rows (customs) stay eligible.
  Duplicate-label date suffixing is unchanged.
- Part4 placeholder split: if the stored `predecessorKey` resolves to a row in
  `siblingRows` but is filtered out, the preserved option shows the row's actual
  label prefixed with the new key `ganttTask.excludedPredecessor`; only a stored
  predecessor that no longer resolves uses `ganttTask.missingPredecessor` (rowId).
  New key in en/th/ja: EN "Excluded predecessor", TH "งานก่อนหน้าที่ถูกยกเว้น",
  JA "除外された前のタスク" (builder may polish wording; ×3 presence is tested).
- Tests: milestone candidate kept for a line target; subset candidate kept for a
  milestone target; equal-scope depth-0 candidate excluded for depth-1 target (and
  vice versa); equal-scope equal-depth kept; rows lacking kind/depth behave exactly
  as today; source asserts for both placeholder branches and descriptor kind/depth.

### 3. Summary save-warning dates

- Part2 `handleSaveTask`: for `summary` targets, derive warning bounds as the union
  of the form-derived dates and the rendered aggregate dates (min start, max
  finish), taking the rendered dates from the target's descriptor (builder verifies
  availability on the target object and falls back to form dates when absent).
  Line, milestone, and custom derivations are unchanged.
- Rationale: a summary modal edits only `buildItems[0]`, so the post-save aggregate
  drivers are not knowable synchronously; the union can over-warn but never
  under-warn against the rendered badge, which is the safe direction for a
  warn-only toast. Test: source assert for the union derivation.

### 4. Styles.html verification (verify-only)

- Run the stylesheet build (`build:css` script; builder confirms the exact name in
  `package.json`) and check `git diff -- Styles.html`.
- No drift → no change, reported as verified. Drift → the regenerated file is
  committed with the rebuilt Bundle. Never hand-edit Styles.html.

### 5. Custom-row Subtasks: spec-amend (approved call)

- Custom rows have no `subtaskStage` of their own, so a modal Subtasks button could
  only open a parent task's stage checklist — the behaviour removed earlier for
  opening the wrong checklist. Decision: **no Subtasks button for custom rows**;
  the modal footer stays Remove-only and the existing guard test (no
  `onOpenSubtasks` in the modal) stands.
- Record the decision here and append a short follow-up note to
  `docs/superpowers/specs/2026-12-13-gantt-task-interaction-design.md` (builder
  places the note; the original text is otherwise untouched).

## Verification & done

- Targeted tests RED → GREEN; then `npm run build` → `npm run preview` →
  full `npm test`.
- Commit explicit files on `task/gantt-review-followups` (sources, tests,
  regenerated Bundle/LocalPreview, Styles.html only if drifted, the spec errata
  note). Report the commit and test evidence.
- No merge, no deployment without separate approval.

## Left to the builder

- Exact `ganttPredecessorOptions` signature and PBR form-field fallback detail.
- Placement of the errata note in the 2026-12-13 design doc.
- Final wording of the new i18n strings (keys and ×3 presence are fixed).
