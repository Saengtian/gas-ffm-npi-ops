# Per-line build rows + per-build OK2S/Shipment (@119)

## User spec (verbatim)

> 1st build (ME11, ME12)
>  - ME11-RHS : Rotor assembly --> Data summary
>  - ME12-RHS: Rotor assembly --> Data summary
>  - ME11-LHS : Rotor assembly --> Data summary
>  - ME12-LHS: Rotor assembly --> Data summary
> OK2S (ME11, ME12)
> Shipment ETD - MIH (ME11, ME12)
>
> 2nd build (ME13, ME14)
>  - ME13-RHS : Rotor assembly --> Data summary
>  - ME14-RHS: Rotor assembly --> Data summary
>  - ME13-LHS : Rotor assembly --> Data summary
>  - ME14-LHS: Rotor assembly --> Data summary
> OK2S (ME13,ME14)
> Shipment ETD - MIH (ME13, ME14)

Clarified by user: **one bar per line** (no separate station rows). Aggregated @115 station rows go away.

## Design

In `buildModelPhaseTaskPlan` (Part1), keep prep tasks + BBR/BRR milestones + PBR + custom parallel tasks unchanged. Replace the build blocks:

Per build (existing partition: distinct configs in sequence order, first ceil(n/2) = 1st build, rest = 2nd; single config → only 1st):

1. **Build parent** (kind `summary`, depth 0): label `1st Build`/`2nd Build`, `configChips` = build configs (rendered as chips = user's "(ME11, ME12)"), start = min mboStart, end = max line dataEnd, gate `mbo`. Unchanged.)
2. **Line rows** (kind `line`, depth 1, one per build item): label = primaryLineKey (`ME11-RHS`), start = line mainStart (Rotor assembly start), end = line dataEnd (own oqcEnd+1 .. max(that, etd-1) — its Data summary finish), gateId `main`, rowKeys `[lineKey]`, `buildNo` for grouping/tests. Order within build: **side-major RHS first, then LHS** (user's listing), config order (sequence order) within side.
3. **OK2S milestone** (kind `milestone`, depth 1 child of build): label `OK2S`, `configChips` = build configs, milestoneIso = max oqcEnd of build lines + 1d, gate `ship`, primaryLineKey = build's first line.
4. **Shipment** (kind `shipment`, depth 1): label `Shipment ETD - MIH` (user's text; was `Shipment ETD → FATP MIH`), `configChips` = build configs, start = min etd, end = max mih of build lines, gate `ship`, primaryLineKey = build's LAST line (keeps ETD/MIH diamond driver line consistent per build).

Global OK2S + global Shipment rows removed (now per build). PBR stays single global milestone at end.

Part3 rendering: kind `line` — bar colour from `main` gate tone (existing generic branch via gateId), progress via `ganttLineProgressPct(rowGateLines, taskRow.rowKeys)` (add branch like `summary`), click opens `main` gate for that line. Collapse triangles work off depth (build parent folds lines + OK2S + shipment). Drag/insert unchanged (custom rows only; insertCustoms parent-scan works: lines are depth 1).

`MODEL_PHASE_BUILD_STATIONS` becomes unused — remove it (check test-utility-coverage + test-model-phase-task-plan usages first).

Tests: `tools/test-model-phase-task-plan.mjs` — update row-order expectations (prep 6, BBR, BRR, 1st Build, 4 lines RHS-major, OK2S, Shipment, 2nd Build, 4 lines, OK2S, Shipment, PBR, custom). Add checks: line bar = own mainStart..dataEnd; per-build OK2S = build maxOqcEnd+1 before build maxEtd (derived fixture); per-build shipment = build minEtd..maxMih; single-config → one build block. Grep tools for `MODEL_PHASE_BUILD_STATIONS`, `station`, `Shipment ETD →` references.

Release: build → preview → suite (62 files) → browser verify (per-line bars per build, per-build OK2S/Shipment, collapse build folds lines, subtask under a line nests depth 2, console clean) → commit → merge integration → deploy @119 in place → deployment.md → push → session end gantt-lines.
