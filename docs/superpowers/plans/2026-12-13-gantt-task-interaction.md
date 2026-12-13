# Gantt Task Interaction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Weekday/`w`/`h` Days header, frozen header row, draggable milestones, one task modal (dates, assignee, status, progress, predecessor), and stored-predecessor connection lines with warn-only overlap checks on the Build Timeline Gantt.

**Architecture:** New `ganttTaskMeta` workspace map (keyed `${projectId}::${rowId}`) sits beside `scheduleOverrides` with pure helpers in Part1 and a Code.js mirror; Part3 renders meta (manual progress override, labels, badges, elbow lines) and routes bar/milestone clicks + pencil to a task modal that extends `EditScheduleModal`; milestone drag shifts only the driving date field per contributing line through the existing `onRescheduleMoves` path.

**Tech Stack:** Google Apps Script bundle (Part1_Data.html, Part2_App.html, Part3_ViewsA.html, Part4_ViewsB.html, Code.js), React via htm, Node guard tests in `tools/*.mjs` (`npm test`).

**Spec:** `docs/superpowers/specs/2026-12-13-gantt-task-interaction-design.md`

## Global Constraints

- Work only in worktree `task/gantt-weekday-header`; stage files explicitly (never `git add -A`).
- TDD red-first for every behaviour; `npm run build` → `npm run preview` → `npm test` before each commit.
- Meta key format: `${projectId}::${rowId}` where rowId is the row's stable `row.id`.
- Status vocabulary is exactly `TASK_STATUS_OPTIONS` (`To Do`, `In Progress`, `Blocked`, `Done`); no Done↔100% coupling.
- Dependencies are warn-only: never block a save or drag; violation = strict `successorStart < predecessorFinish` (ISO string compare).
- Manual `progressPct` (including a stored `0`) overrides derived progress for that row only; clearing the field deletes the override.
- Assignee default chain: project `owner` → `leader` → `pm` → `PRODUCT_FAMILY_OWNERS[family].pl`; store both `assigneeId` and `assignee`.
- Every new UI string via `tr()` with keys in all three language dictionaries (en/th/ja) in Part1.
- No merge or deploy without separate user approval.

## Review Focus

1. **Cleared meta fields** — clearing progress/predecessor/assignee must delete the key, not store `0`/`''`, or derived progress and lines break silently. Pinned in Task 1 (normalize) and Task 4 (modal save).
2. **Orphaned meta** — after matrix renumbering or row deletion, keys whose rowId no longer exists must be skipped at render; successors pointing at deleted rows draw no line and never crash. Pinned in Tasks 3 and 6.
3. **Milestone drag with mixed lines** — contributing lines may disagree on the OK2S driving field (`ok2sEnd` present on some, `oqcEnd` fallback on others); each line shifts its own field. Pinned in Task 5.
4. **Predecessor cycles** — a cycle (A→B→A) is kept, drawn, and may warn; render and violation checks must terminate (no recursion over links). Pinned in Tasks 1 and 6.
5. **Empty holidays** — `holidays` absent/empty must fall back to weekday defaults (Sat/Sun unmarked, Mon–Fri `w`) with no crash; the ticks memo must depend on `holidays`. Pinned in Task 2.

## File Structure

- Modify `Part1_Data.html` — meta helpers (`ganttTaskMetaKey`, `normalizeGanttTaskMeta`, `ganttTaskMetaFor`, `defaultGanttAssignee`, `ganttLinkViolation`), prune extension, i18n keys ×3.
- Modify `Part2_App.html` — `ganttTaskMeta` state load/save, `handleSaveTaskMeta`, modal wiring, `onDepWarn` toast.
- Modify `Part3_ViewsA.html` — day ticks weekday/marker, two-line header cell, bounded scroll pane, milestone drag, click routing (`onOpenTask`), meta rendering (progress override, labels, badges, elbow lines).
- Modify `Part4_ViewsB.html` — `EditScheduleModal` extended into the task modal (schedule + assignee + status/progress + predecessor + custom footer actions).
- Modify `Code.js` — server-side mirror of meta normalization beside the `scheduleOverrides` handling.
- Create `tools/test-gantt-task-meta.mjs` — helper unit checks + wiring assertions.
- Modify `tools/test-gantt-working-days.mjs`, `tools/test-gantt-drag.mjs` — header/freeze and drag/click checks.

---

### Task 1: Part1 meta helpers + prune + i18n keys

**Files:**
- Modify: `Part1_Data.html` (helpers near `normalizeHolidays` ~4200; prune in `pruneProjectFromWorkspace` ~10703; dictionaries)
- Test: `tools/test-gantt-task-meta.mjs` (create)

**Interfaces:**
- Produces: `ganttTaskMetaKey(projectId, rowId)` → string; `normalizeGanttTaskMeta(raw)` → `{[key]: {assigneeId?, assignee?, status?, progressPct?, predecessorKey?}}`; `ganttTaskMetaFor(map, projectId, rowId)` → entry or `{}`; `defaultGanttAssignee(project)` → `{assigneeId, assignee}`; `ganttLinkViolation(succStartIso, predFinishIso)` → boolean; i18n keys `ganttTask.*` (defined in Task 4, listed here as owned by Part1).

- [ ] **Step 1: Write failing test** `tools/test-gantt-task-meta.mjs` (extraction pattern like `test-gantt-working-days.mjs`): assert `normalizeGanttTaskMeta` drops entries with bad status (not in `TASK_STATUS_OPTIONS`), clamps/rounds `progressPct` to 0–100 int, keeps stored `0`, drops `predecessorKey` when it equals the entry's own rowId (self-reference) but keeps the rest of the entry, drops entries left empty, and rejects non-object input → `{}`. Assert `ganttLinkViolation('2026-01-05','2026-01-05') === false` (strict), `('2026-01-04','2026-01-05') === true`. Assert `defaultGanttAssignee({owner:'A',leader:'B'})` picks `A`; `{leader:'B'}` picks `B`; `{}` → family PL via `PRODUCT_FAMILY_OWNERS` when `project.family` set, else empty strings. Assert `pruneProjectFromWorkspace` source removes `ganttTaskMeta` keys with the project prefix.
- [ ] **Step 2: Run** `node tools/test-gantt-task-meta.mjs` — Expected: FAIL (functions not found).
- [ ] **Step 3: Implement** the five helpers in Part1 beside the holidays/schedule helpers, following `normalizeHolidays` shape; extend `pruneProjectFromWorkspace` next to its `scheduleOverrides` prune; `defaultGanttAssignee` uses `teamMemberForOwner` (Part1:1572) to resolve id+name, raw text kept when off-roster.
- [ ] **Step 4: Run** again — Expected: PASS (helpers); full `node tools/test-gantt-working-days.mjs` still PASS.
- [ ] **Step 5: Commit** `feat: add ganttTaskMeta helpers (normalize, PL default, link violation, prune)` with Part1 + test + rebuilt Bundle/LocalPreview (`npm run build` + `npm run preview` first).

### Task 2: Days header weekday/marker + frozen header (Part3)

**Files:**
- Modify: `Part3_ViewsA.html` (ticks ~2554, header cells ~2913, board container ~2852, header wrapper ~2855)
- Test: `tools/test-gantt-working-days.mjs` (extend)

**Interfaces:**
- Consumes: `holidayTypeMap`, `isWorkingDayIso` (Part1); `holidays` prop already on the view.
- Produces: day ticks `{iso, idx, dayNum, weekday, marker}` where `marker` is `'h' | 'w' | ''`; `WEEKDAY_LETTERS = ['S','M','T','W','T','F','S']` indexed by `getUTCDay()`.

- [ ] **Step 1: Write failing tests** appended to `test-gantt-working-days.mjs`: source asserts the Sunday-indexed `WEEKDAY_LETTERS = ['S','M','T','W','T','F','S']` used via `getUTCDay()` (yielding M,T,W,T,F,S,S Mon–Sun); tick objects carry `marker`; marker logic strings `'h'` holiday-first then `'w'`; header cell renders letter+marker under day number; `title` tooltip uses iso + holiday name lookup; board container has `overflow-auto` and `max-h-[70vh]`; day-row background is solid (no `bg-white/80` on rows).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement:** ticks `useMemo` deps gain `holidays`; per day compute `weekday = dt.getUTCDay()`, `type = holidayMap.get(iso)`, `marker = type === 'holiday' ? 'h' : isWorkingDayIso(iso, holidayMap) ? 'w' : ''`; build a name map from the `holidays` array for tooltips. Days header row height `h-6` → `h-10`; cell becomes two lines (day number, then `{letter}{marker}` at `text-[11px]`), weekend shading classes preserved. Board container: `overflow-x-auto` → `overflow-auto max-h-[70vh]`; header wrapper z raised above row `z-10` cells (use `z-30`, outline corner `z-40`); row backgrounds solid (`bg-white dark:bg-slate-900` instead of `/80`).
- [ ] **Step 4: Run** targeted test + `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** `feat: weekday and w/h markers in Days header, frozen header row`.

### Task 3: Persistence — Part2 state/save + Code.js mirror

**Files:**
- Modify: `Part2_App.html` (state ~861, load ~1130, project-delete prune ~2459, save payload builder — locate via `scheduleOverrides` occurrences)
- Modify: `Code.js` (workspace normalization beside `scheduleOverrides` handling — locate via grep)
- Test: `tools/test-gantt-task-meta.mjs` (extend)

**Interfaces:**
- Consumes: `normalizeGanttTaskMeta`, `ganttTaskMetaKey` (Task 1).
- Produces: `ganttTaskMeta` state in the app; `handleSaveTaskMeta(projectId, rowId, patch)` — merges patch into the entry, deletes fields set to `null`/`undefined`/`''` (except `progressPct: 0` kept), deletes the entry when empty, persists through the same workspace save path as `scheduleOverrides`; workspace payload field `ganttTaskMeta`.

- [ ] **Step 1: Write failing tests:** extract `normalizeGanttTaskMeta` from Code.js source the same way (mirror exists, same behaviour on self-reference + clamp cases); source-assert Part2 loads `ganttTaskMeta` from payload, `handleSaveTaskMeta` references `ganttTaskMetaKey`, project-delete path prunes meta state, and the custom-row remove handler also deletes that row's meta entry and clears `predecessorKey` on entries pointing at it.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** mirror in Code.js following the existing server-side `scheduleOverrides` normalization pattern (duplicate the small logic; server cannot import Part1). In Part2 add state + load + payload + handler mirroring the `scheduleOverrides` lifecycle exactly; extend the custom-row remove handler to delete `ganttTaskMeta[`${projectId}::${rowId}`]` and strip `predecessorKey` from any entry in the same project referencing it.
- [ ] **Step 4: Run** targeted + full suite — Expected: PASS.
- [ ] **Step 5: Commit** `feat: persist ganttTaskMeta in workspace state and server mirror`.

### Task 4: Task modal (Part4) + i18n + Part2 wiring

**Files:**
- Modify: `Part4_ViewsB.html` (`EditScheduleModal` ~3872 → extended in place, keep component name to limit churn unless tests demand rename)
- Modify: `Part2_App.html` (render ~5962, `editingScheduleTarget` → target gains `{project, rowId, kind, siblingRows, meta, descriptors}`)
- Modify: `Part1_Data.html` (i18n keys ×3: `ganttTask.assignee`, `.status`, `.progress`, `.predecessor`, `.noPredecessor`, `.depWarn`, `.subtasks`, `.remove`, `.title`)
- Test: `tools/test-gantt-task-meta.mjs` (extend)

**Interfaces:**
- Consumes: `TASK_STATUS_OPTIONS`, `defaultGanttAssignee`, `ganttLinkViolation` (Part1); roster via existing team-members prop already passed to modal context in Part2.
- Produces: modal props add `meta`, `siblingRows` (`[{rowId, label}]`), `onSaveMeta(patch)`; Part2 `handleSaveTask` = existing schedule save + `handleSaveTaskMeta`, then warn toast when `ganttLinkViolation(newStart, predFinish)` on the saved row's incoming link **or on any dependent's link** (sibling descriptors with `predecessorKey` == this rowId, checked against the saved row's new finish; new start/finish = min/max ISO of the saved schedule fields; render-time badges in Task 6 are the exact backstop).

- [ ] **Step 1: Write failing tests:** i18n keys exist in all three dictionaries (extract dictionary keys per language like existing i18n tests do); modal source contains assignee select defaulting via `defaultGanttAssignee`, status select over `TASK_STATUS_OPTIONS`, progress input where empty → `progressPct: null` and `0` → `0`, predecessor select excluding current rowId with `''` → `predecessorKey: null`; custom-row footer wires subtasks + remove.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** modal sections without touching existing date-field semantics; Part2 target state extended (pencil handler passes rowId/kind/meta/siblings — siblings/descriptors assembled in Part3 click handlers in Task 5, pencil path in Part2 builds from the same target shape already used at ~5579 plus meta lookup). Grep existing `tr` keys first (`subtasks`, `remove`) and reuse instead of duplicating.
- [ ] **Step 4: Run** targeted + full suite — Expected: PASS.
- [ ] **Step 5: Commit** `feat: task modal with assignee, status, progress and predecessor`.

### Task 5: Milestone drag + click routing + warn-on-drag (Part3)

**Files:**
- Modify: `Part3_ViewsA.html` (milestone descriptors, milestone button ~3454, bar click ~3483, pencil ~3389, wrapper props ~1882, drag finish ~3016)
- Test: `tools/test-gantt-drag.mjs` (extend)

**Interfaces:**
- Consumes: `onOpenTask(project, rowDescriptor)` new prop (Part2 wiring in Task 4's target shape: `{project, label, rowKeys, schedule, rowId, kind, siblingRows, meta}`); `onDepWarn()` new prop; `ganttLinkViolation`, `addDaysIso`, `lineGateSchedule` (Part1).
- Produces: milestone descriptors carry `{milestoneKind: 'BBR'|'BRR'|'OK2S', lineKeys: [...]}`; driving-field map `BBR→'bbr'`, `BRR→'brrEnd'`, `OK2S→` per line `ok2sEnd ? 'ok2sEnd' : 'oqcEnd'`.

- [ ] **Step 1: Write failing tests:** milestone element source includes pointer-down handler (same as bars); finish-drag for milestones builds moves shifting only the driving field per contributing line; bar click calls `onOpenTask` and no longer calls `onOpenGate` (gate buttons elsewhere unchanged — assert `onOpenGate` still present for shipment/outline paths); pencil calls `onOpenTask`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement:** reuse `handleBarPointerDown/Move` for milestones (`cursor-grab`, same 4px threshold + click suppression). In `finishBarDrag`, milestone branch: `deltaDays = Math.round(dx / dayWidthPx)`; for each `lineKey`, `sched = lineGateSchedule(...)`, clone with `addDaysIso(sched[field], deltaDays)`, push `{rowKeys:[lineKey], schedule}` to `onRescheduleMoves`. Before applying, evaluate incoming + dependents links from `ganttTaskMeta` prop with delta-shifted dates; call `onDepWarn()` once if any violates. Replace bar-click and pencil handlers with `onOpenTask` (assembling siblingRows from rendered rows + meta from `ganttTaskMeta` prop); keep `stopPropagation` behaviour of inner gate buttons untouched.
- [ ] **Step 4: Run** targeted + full suite — Expected: PASS.
- [ ] **Step 5: Commit** `feat: draggable milestones, bar click opens task modal, warn on drag`.

### Task 6: Render meta — progress override, labels, badges, connection lines (Part3)

**Files:**
- Modify: `Part3_ViewsA.html` (progress derivation ~3137–3160, bar label ~3492, outline cell, arrows overlay `gantt-dep-links`)
- Test: `tools/test-gantt-task-meta.mjs` (extend)

**Interfaces:**
- Consumes: `ganttTaskMeta` prop (Task 4 wiring: wrapper passes app state), `ganttTaskMetaFor`, `ganttLinkViolation` (Part1/Task 1), rendered rows' `startIso`/`endIso`.
- Produces: manual progress wins in bar fill + outline %; assignee label at bar right end; status text in outline cell; violation badge (rose `AlertTriangle`, `title` = `ganttTask.depWarn`); elbow connector per stored predecessor link.

- [ ] **Step 1: Write failing tests:** progress derivation source uses `progressPct != null` override before derived value; connector rendering iterates rows with `predecessorKey` resolving in the visible-row map (orphan-skip: unresolved predecessor draws nothing); violating link uses rose stroke class; badge rendered when incoming link violates.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement:** in the progress block, `const pct = meta.progressPct != null ? meta.progressPct : derivedPct` (parents unaffected — meta is per-row). Build `rowById` map from rendered rows once per render; connectors in the existing overlay coordinate system: from predecessor end edge (offset of `endIso` + one day width, matching bar geometry) horizontal to midpoint x, vertical to successor row centre y, horizontal to successor start offset; stroke slate-400 normally, rose-500 when `ganttLinkViolation(succ.startIso, pred.endIso)`. Iterate rows flatly (no link recursion — cycles terminate naturally). Labels/badge as specified.
- [ ] **Step 4: Run** targeted + full suite — Expected: PASS.
- [ ] **Step 5: Commit** `feat: render task meta on Gantt (override progress, labels, badges, dependency lines)`.

### Task 7: Full verification + browser smoke

**Files:** none (verification only; fix-forward commits allowed)

- [ ] **Step 1: Run** `npm run build` → `npm run preview` → `npm test` — Expected: all green (70+ files).
- [ ] **Step 2: Browser smoke** on LocalPreview via the in-app browser: Days zoom shows letter+`w`/`h` (pick a span crossing a weekend and a calendar holiday); vertical scroll keeps header frozen; drag a milestone (date field moves, others untouched); click a bar → task modal opens (not gate); set predecessor → line draws; create overlap → rose line + badge + toast on save/drag; set manual progress 0 → bar empties, clear → derived returns.
- [ ] **Step 3: Commit** any smoke fixes as `fix: ...` with rebuilt Bundle/LocalPreview.
- [ ] **Step 4: Report** to user: what shipped, test counts, smoke results. No merge/deploy without approval.
