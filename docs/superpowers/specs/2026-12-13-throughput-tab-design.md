# Throughput Yield tab for Production records

Date: 2026-12-13

## Intent

Production records are stored one row per process, so a program's six processes
never appear as one number. Quality needs the line-level numbers for a program:
throughput yield, final yield, UPH and efficiency across all processes, for each
product × phase × config × side, and they need to be able to ask the same
question for a slice of the line — for example, units entering Pillow Stator Assy
through units leaving Fan Test & Accessory.

## Goals

- A **Throughput** tab inside Production records, beside the existing records
  table, that lists one row per product × phase × config × side.
- Each row shows throughput FPY, throughput FY, UPH and efficiency rolled across
  every process that has records, plus how many processes were covered.
- A **from / to process** selector that re-rolls every row over that slice of the
  line, defaulting to the full line.
- Numbers that cannot mislead: no percentage above 100, no silently optimistic
  roll when a process is missing, no averaged percentages.

## Non-goals

- No change to the records table, the record form, the import mapping, or
  `computeProductionMetrics`.
- No new stored fields and no Sheet/slice changes; the tab is derived data.
- No change to the KPI deep dive or to any gate/KPI target.
- No editing from this tab.

## Constraints found in the code

- Records carry `model`, `phase`, `config`, `side`, `station`, `date`, `input`,
  `plannedTimeHr`, `defectItems` (fallout/salvage) and `downtimeEvents`.
- `PRODUCTION_STATIONS` fixes process order: Bearing Assy (FDB), Rotor Assembly,
  Pillow Stator Assy, Fan Assembly, Fan Test & Accessory, Final Inspection (OQC).
  Records whose station is not in that list are counted as out of range and named
  in the coverage tooltip.
- The app already scopes records by the global filters (portfolio, family, model,
  phase, side, process, period) before the view renders, so the tab inherits that
  scope and adds only its own process range.
- Existing per-record math: FPY = (input − fallout) ÷ input, FY = (input −
  fallout + salvage) ÷ input, UPH = good ÷ planned hours, EFF = UPH ÷ (input ÷
  run hours) capped at 100.

## Calculation (approved)

For a group and a process range:

1. Sum `input`, `fallout`, `salvage`, `plannedTimeHr` and downtime **per station
   first**, then compute that station's FPY and FY. Percentages are never
   averaged across records.
2. Throughput FPY = ∏ FPY over the stations in range, in process order.
   Throughput FY = ∏ FY, same rule. Both are capped at 100 and floored at 0.
3. UPH = good units out of the last station in range ÷ planned hours of the
   station with the most planned hours in range (the bottleneck window, not the
   sum of all stations).
4. EFF = that UPH ÷ (input ÷ run hours of the same bottleneck station) × 100,
   capped at 100 — the same shape as the per-record efficiency.
5. **Count check**, shown as secondary text, never as a yield: `input at the first
   station → good out at the last`. A warning badge appears when the two do not
   reconcile (difference larger than 1% of the first station's input), so drifted
   station counts are visible instead of hidden inside a percentage.
6. **Coverage**: rows carry "n of m processes"; a missing station inside the
   range is named in the tooltip and the row's yields are marked as partial.

## Design

Tab strip at the top of Production records: `Records` (today's content) and
`Throughput` (new), Records selected by default.

```
Throughput                      From [Bearing Assy (FDB)] To [Final Inspection (OQC)]

Program   Phase  Cfg   Side  Proc  Entered → Good out   FPY     FY      UPH    EFF
X4151     EVT    ME11  RHS   6/6   3,120 → 2,861        93.4%   95.8%   34.2   91%
```

Row order: model, phase, config, side. A weighted total footer sums counts across
all rows before dividing, so the total is not an average of rows.

Colour follows the app's existing targets: FPY ≥ 98 green, 95–98 amber, < 95
rose; EFF ≥ 90 green, else amber. Coverage shows amber when a process is missing.
Process names render as stored, so no station strings are translated.

New strings live in a `throughput.*` namespace in EN, TH and JA.

## Builder decisions

- The tab is a plain view over already-filtered records; it takes the same props
  the records table takes and adds local from/to state only.
- No persistence of the process range between reloads (it is a view control, like
  the records search box).

## Acceptance

- Switching to Throughput shows one row per product × phase × config × side, and
  the full-line numbers match a hand calculation on demo data.
- Narrowing the range to a single process reproduces that process's row numbers
  from the records table.
- A range missing a station shows "n of m" and marks the yields partial.
- A drifted count shows the entered → good out note with a warning badge.
- New guard test covers the roll-up math (product not average, capped at 100,
  bottleneck UPH, partial coverage) and the i18n keys exist in all three
  languages.
