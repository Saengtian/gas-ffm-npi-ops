# Throughput Yield Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Throughput tab to Production records that rolls each product × phase × config × side across the six processes into throughput FPY, FY, UPH and efficiency, over a selectable process range.

**Architecture:** Two pure helpers in `Part1_Data.html` (station range + roll-up) sit inside a marked BEGIN/END block so a guard test can eval them without the app. A new `ThroughputView` component in `Part3_ViewsA.html` renders the table; `ProductionRecordsView` gains a two-tab strip and returns the new view early when its tab is active, so the existing records markup is not reindented. Strings go into a `throughput.*` namespace in all three dictionaries.

**Tech Stack:** React 18 via Babel-in-browser modules, single-page HTML parts concatenated by `tools/build.mjs`, Node `assert` guard tests, Apps Script deployment (not used in this plan).

**Spec:** `docs/superpowers/specs/2026-12-13-throughput-tab-design.md`

## Global Constraints

- Every user-visible string must exist in EN, TH and JA (`Part1_Data.html` dictionaries `en` / `th` / `ja`); no English-only literal in JSX.
- Do not change `computeProductionMetrics`, the records table, the record form, the import mapping, or any persistence slice.
- Percentages are never averaged across records: sum counts per station first, then divide.
- Throughput yields are products of per-station yields, clamped to 0–100.
- After any source change run `npm run build`, then `npm run preview`, then `npm test`.
- Commit only the files listed in the task, never `git add -A`.
- Process order is `PRODUCTION_STATIONS` in `Part1_Data.html:1888`: Bearing Assy (FDB), Rotor Assembly, Pillow Stator Assy, Fan Assembly, Fan Test & Accessory, Final Inspection (OQC).

## Review Focus

- A station missing inside the chosen range: yields must be marked partial and the missing station named, never silently optimistic.
- Count drift between the first and last station of the range: shown as a warning note, never folded into the yield.
- A range where from comes after to in process order: must be corrected (swapped) rather than render an empty table.
- Records with a station outside `PRODUCTION_STATIONS`: counted as out of range and named in the coverage tooltip.
- A group with zero input at every station in range: shows a dash, no NaN or Infinity.

---

### Task 1: Roll-up helpers and their guard test

**Files:**
- Modify: `Part1_Data.html` (new marked block below `computeProductionMetrics`, around line 2740)
- Test: `tools/test-throughput-rollup.mjs` (create)

**Interfaces:**
- Produces:
  - `throughputRangeStations(fromStation: string, toStation: string): string[]` — the inclusive ordered slice of `PRODUCTION_STATIONS`; when `from` is later than `to` it returns the swapped slice; unknown or empty bounds mean the full line.
  - `rollUpThroughput(records: ProductionRecord[], fromStation: string, toStation: string): { groups: ThroughputGroup[], totals: ThroughputGroup }`
  - `ThroughputGroup` = `{ model, phase, config, side, processes: { covered: number, total: number, missing: string[] }, entered: number, goodOut: number, driftPct: number, throughputFpy: number, throughputFy: number, uph: number, eff: number, stations: { station, input, fpy, fy, uph, eff }[] }`

- [ ] **Step 1: Write the failing test**

Create `tools/test-throughput-rollup.mjs`. Follow the extraction style of `tools/test-model-phase-task-plan.mjs`: read `Part1_Data.html`, slice between `// === THROUGHPUT ROLL-UP (BEGIN) ===` and `// === THROUGHPUT ROLL-UP (END) ===`, eval the slice inside `new Function` together with a stubbed `PRODUCTION_STATIONS`, and return the two helpers.

```js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../Part1_Data.html', import.meta.url), 'utf8');
const begin = src.indexOf('// === THROUGHPUT ROLL-UP (BEGIN) ===');
const end = src.indexOf('// === THROUGHPUT ROLL-UP (END) ===');
assert.ok(begin !== -1 && end > begin, 'throughput roll-up block present');
const body = src.slice(begin, end);
const factory = new Function(
  'PRODUCTION_STATIONS',
  `${body}\nreturn { throughputRangeStations, rollUpThroughput };`
);
const STATIONS = [
  'Bearing Assy (FDB)', 'Rotor Assembly', 'Pillow Stator Assy',
  'Fan Assembly', 'Fan Test & Accessory', 'Final Inspection (OQC)'
];
const { throughputRangeStations, rollUpThroughput } = factory(STATIONS);

const rec = (station, input, fallout, salvage, planned, downtimeHr = 0) => ({
  id: `${station}-${input}`, model: 'X4151', phase: 'EVT', config: 'ME11', side: 'RHS',
  station, date: '2026-11-01', input, plannedTimeHr: planned, downtimeHr,
  defectItems: [{ mode: 'Test', falloutQty: fallout, salvageQty: salvage }], downtimeEvents: []
});
```

Checks (each its own `check('...', () => {})` printing `ok n. label`, matching the other tools):

1. `throughputRangeStations` returns the full six when both bounds are empty; returns `['Pillow Stator Assy','Fan Assembly','Fan Test & Accessory']` for `('Pillow Stator Assy','Fan Test & Accessory')`; returns the same slice swapped when given `('Fan Test & Accessory','Pillow Stator Assy')`.
2. Roll-up multiplies rather than averages: two stations at 90% and 80% input 100 each give `throughputFpy === 72` (not 85), and `throughputFy === 72` when no salvage.
3. Salvage lifts FY only: station with input 100, fallout 20, salvage 10 gives `fpy === 80`, `fy === 90`.
4. Never above 100: station with input 100, fallout 0, salvage 50 (salvage clamped by fallout upstream is not applied here) still yields `fy <= 100`.
5. Bottleneck UPH: station A planned 8h good 800, station B (last) planned 4h good 200 gives `uph === 25` (200 ÷ 8) and `eff` uses A's input rate.
6. Partial coverage: records for three of six stations give `processes.covered === 3`, `total === 6`, and `missing` naming the three absent stations.
7. Drift: entered 1000, good out 1020 gives `driftPct === 2`; entered 1000, good out 1000 gives `0`.
8. Empty group: a group with `input: 0` everywhere gives `throughputFpy === 0`, finite `uph` and `eff` (no NaN/Infinity).
9. Grouping: records of two models produce two groups; totals sum counts before dividing (`totals.entered` 1500, `totals.goodOut` 1400 → `throughputFpy` matching a hand-computed product).

- [ ] **Step 2: Run test to verify it fails**

Run: `node tools/test-throughput-rollup.mjs`
Expected: FAIL — `throughput roll-up block present`.

- [ ] **Step 3: Implement the block in `Part1_Data.html`**

Place directly below `computeProductionMetrics`, wrapped in the two marker comments. Both functions are pure and do not reference app state. Inside `rollUpThroughput`:

- Ignore records whose station is not in `PRODUCTION_STATIONS` for every figure in this tab; they must never enter a slice, a product or a coverage count.
- Bucket records by `model|phase|config|side` and, per bucket, accumulate `input`, `fallout`, `salvage`, `plannedTimeHr` and downtime hours per station (downtime from `defectItems`/`downtimeEvents` the same way `computeProductionMetrics` does, or the `downtimeHr` field).
- Per station compute `fpy = input > 0 ? ((input - fallout) / input) * 100 : 0`, `fy` clamped 0–100, `good = input - (fallout - salvage)`, `uph = planned > 0 ? good / planned : 0`, `run = planned - downtime`, `eff = run > 0 && input > 0 ? Math.min(100, uph / (input / run) * 100) : 0`.
- Range roll-up over the stations present in range: `throughputFpy = clamp(product(fpy) / 100 ** (n - 1), 0, 100)`, same for `throughputFy`; bottleneck = present station with the largest `plannedTimeHr`; `uph = lastPresent.good / bottleneck.plannedTimeHr`; `eff = min(100, uph / (bottleneck.input / bottleneck.runTimeHr) * 100)`.
- `entered` = first present station's input, `goodOut` = last present station's `good`, `driftPct = entered > 0 ? Math.abs(goodOut - entered) / entered * 100 : 0`.
- `totals` computed the same way over the union of all groups' station sums.

- [ ] **Step 4: Run test to verify it passes**

Run: `node tools/test-throughput-rollup.mjs`
Expected: PASS, 9 checks.

- [ ] **Step 5: Commit**

```bash
git add Part1_Data.html tools/test-throughput-rollup.mjs
git commit -m "feat: roll production records up into throughput figures"
```

### Task 2: Strings in EN, TH and JA

**Files:**
- Modify: `Part1_Data.html` (dictionaries `en` ≈ 11574, `th` ≈ 12668, `ja` ≈ 13762 — add a `throughput.*` block in each)

**Interfaces:**
- Produces: translation keys `throughput.tab`, `throughput.from`, `throughput.to`, `throughput.program`, `throughput.phase`, `throughput.config`, `throughput.side`, `throughput.processes`, `throughput.enteredToGood`, `throughput.fpy`, `throughput.fy`, `throughput.uph`, `throughput.eff`, `throughput.partial`, `throughput.missing`, `throughput.drift`, `throughput.total`, `throughput.empty`, `throughput.rangeLabel`, `throughput.recordsTab`.

- [ ] **Step 1: Write the failing test**

Extend `tools/test-throughput-rollup.mjs` with a check that each key above appears three times in `Part1_Data.html` and that the TH and JA blocks differ from EN (search each dictionary region by the same boundaries the hardcoded-English test uses).

- [ ] **Step 2: Run to verify it fails**

Run: `node tools/test-throughput-rollup.mjs`
Expected: FAIL on the first missing key.

- [ ] **Step 3: Add the keys**

EN: `Throughput`, `From process`, `To process`, `Program`, `Phase`, `Config`, `Side`, `Processes`, `Entered → good out`, `Throughput FPY`, `Throughput FY`, `UPH`, `Efficiency`, `Partial`, `Missing: {names}`, `Counts differ by {pct}%`, `Total`, `No records for this range`, `Process range`, `Records`.
TH: `อัตราการผ่าน`, `จากกระบวนการ`, `ถึงกระบวนการ`, `โปรแกรม`, `เฟส`, `คอนฟิก`, `ด้าน`, `กระบวนการ`, `เข้า → ดีออก`, `FPY รวม`, `FY รวม`, `UPH`, `ประสิทธิภาพ`, `ไม่ครบ`, `ขาด: {names}`, `จำนวนต่างกัน {pct}%`, `รวม`, `ไม่มีข้อมูลในช่วงนี้`, `ช่วงกระบวนการ`, `บันทึก`.
JA: `スループット`, `開始工程`, `終了工程`, `プログラム`, `フェーズ`, `構成`, `側`, `工程`, `投入 → 良品`, `スループットFPY`, `スループットFY`, `UPH`, `効率`, `一部のみ`, `不足: {names}`, `数量差 {pct}%`, `合計`, `この範囲の記録がありません`, `工程範囲`, `記録`.

- [ ] **Step 4: Run to verify it passes**

Run: `node tools/test-throughput-rollup.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Part1_Data.html tools/test-throughput-rollup.mjs
git commit -m "feat: name the throughput tab in every language"
```

### Task 3: The Throughput view and the tab strip

**Files:**
- Modify: `Part3_ViewsA.html` (`ProductionRecordsView`, from line 5073; new `ThroughputView` defined immediately above it)

**Interfaces:**
- Consumes: `rollUpThroughput`, `throughputRangeStations` (Task 1); `throughput.*` keys (Task 2); `PRODUCTION_STATIONS`.
- Produces: `ThroughputView({ records })`.

- [ ] **Step 1: Write the failing test**

Add to `tools/test-throughput-rollup.mjs` a source check: `Part3_ViewsA.html` defines `function ThroughputView({ records })`, `ProductionRecordsView` holds a `useState('records')` tab, the tab strip renders `tr('throughput.tab')` and `tr('throughput.recordsTab')`, and the view maps `rollUpThroughput(` output — and that no `Throughput` literal appears outside `tr(`.

- [ ] **Step 2: Run to verify it fails**

Run: `node tools/test-throughput-rollup.mjs`
Expected: FAIL — `function ThroughputView` not found.

- [ ] **Step 3: Implement `ThroughputView` and the strip**

`ThroughputView` holds `from`/`to` state defaulting to `''` (full line), renders the two selects over `PRODUCTION_STATIONS`, then a table with the columns in the spec, one row per group from `rollUpThroughput(records, from, to)`, then a total footer row from `totals`. Coverage renders `covered/total`; when partial, add the amber badge with the `throughput.partial` label and `title` naming the missing stations. The count cell renders `entered → goodOut` and appends the amber drift note when `driftPct > 1`. Colour thresholds: FPY ≥ 98 emerald, ≥ 95 amber, else rose; EFF ≥ 90 emerald else amber. Empty state renders `tr('throughput.empty')`.

In `ProductionRecordsView`: add `const [tab, setTab] = useState('records');`, build `const tabStrip = (...)` with the two buttons (same pill styling as the Cpk sub-tabs in `Part3_ViewsA.html:6225`), then before the existing `return` add an early return for the throughput tab, and insert `{tabStrip}` as the first child of the existing `<div className="space-y-6">` so the records markup stays untouched.

- [ ] **Step 4: Run to verify it passes**

Run: `node tools/test-throughput-rollup.mjs` — PASS.

- [ ] **Step 5: Build, preview and full suite**

Run: `npm run build`, then `npm run preview`, then `npm test`
Expected: build prints a digest; `npm test` reports 70 files / all checks PASS.

- [ ] **Step 6: Browser check**

Serve the preview, open Production records, switch to Throughput, confirm: six rows for the demo programs, full-line yields equal a hand computation from the records table, narrowing to a single process matches that process, and the tab switches back to Records without losing the table.

- [ ] **Step 7: Commit**

```bash
git add Part1_Data.html Part3_ViewsA.html tools/test-throughput-rollup.mjs Bundle.html LocalPreview.html
git commit -m "feat: add the Throughput tab to Production records"
```
