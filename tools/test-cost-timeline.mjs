/**
 * The cost timeline used to be ten stage columns: the x-axis was stage position,
 * so nothing on it was a date. It is now a calendar Gantt, which puts the geometry
 * in one place that can be checked without a browser: the window, each bar's
 * start/width percentages, and what happens when a date is missing.
 *
 * The bars are only honest if a missing date is visible rather than filled in, so
 * the open-ended and marker cases are asserted here too.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDemoFixtures } from './lib/demo-fixtures.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TODAY = '2026-12-04';

const {
  buildCostTimelineRows,
  costTimelineWindow,
  costTimelineMonths,
  costTimelinePct,
  costTimelineDayOffset,
  buildDemoCostProjects,
  costStageOf,
  sanitizeCostStageDueDates,
  COST_SAVING_STAGES
} = await loadDemoFixtures();

for (const [name, value] of Object.entries({
  buildCostTimelineRows,
  costTimelineWindow,
  costTimelineMonths,
  costTimelinePct,
  costTimelineDayOffset,
  buildDemoCostProjects,
  costStageOf,
  sanitizeCostStageDueDates
})) {
  assert.equal(typeof value, 'function', `${name} is missing from Part1_Data.html`);
}
assert.ok(Array.isArray(COST_SAVING_STAGES) && COST_SAVING_STAGES.length === 10, 'COST_SAVING_STAGES is not the ten stages');

let checks = 0;
function check(label, fn) {
  try {
    fn();
    checks += 1;
    console.log(`PASS ${label}`);
  } catch (error) {
    console.error(`FAIL ${label}: ${error.message}`);
    process.exitCode = 1;
  }
}

const items = [
  {
    id: 'CI-A',
    title: 'Alpha',
    model: 'X4151',
    feasibility: 'Go',
    stage: 'DFM',
    dueDate: '2026-12-15',
    stageHistory: [{ stage: 'Proposal', at: '2026-10-01T00:00:00.000Z' }]
  },
  {
    id: 'CI-B',
    title: 'Bravo',
    model: 'X4152',
    feasibility: 'Pending',
    stage: 'RFP',
    dueDate: '2026-11-10',
    stageHistory: [{ stage: 'Proposal', at: '2026-11-01T00:00:00.000Z' }]
  },
  // Due date only: no stage entry has been recorded.
  { id: 'CI-C', title: 'Charlie', model: 'X4026', feasibility: 'Go', stage: 'Quotation', dueDate: '2026-12-20', stageHistory: [] },
  // Start only: the effort is open-ended.
  { id: 'CI-D', title: 'Delta', model: 'X4171', feasibility: 'Go', stage: 'DFM', dueDate: '', stageHistory: [{ stage: 'Proposal', at: '2026-11-20T00:00:00.000Z' }] },
  // Neither date.
  { id: 'CI-E', title: 'Echo', model: 'X3784', feasibility: 'No-go', stage: 'Proposal', dueDate: '', stageHistory: [] },
  // A gate date only: it is a milestone, never the initiative's real end.
  {
    id: 'CI-F',
    title: 'Foxtrot',
    model: 'X4171',
    feasibility: 'Go',
    stage: 'Proposal',
    dueDate: '',
    stageHistory: [{ stage: 'Proposal', at: '2026-11-25T00:00:00.000Z' }],
    stageDueDates: { Proposal: '2026-10-01' }
  }
];

const timeline = buildCostTimelineRows(items, { today: TODAY });
const rowOf = (id) => timeline.rows.find((row) => row.id === id);

check('the window spans the recorded dates with padding on both sides', () => {
  assert.equal(timeline.window.start, '2026-09-21', `window start was ${timeline.window.start}`);
  assert.equal(timeline.window.end, '2026-12-30', `window end was ${timeline.window.end}`);
  assert.equal(timeline.window.days, 100, `window span was ${timeline.window.days} days`);
});

check('a bar starts at the first recorded stage entry and ends at the due date', () => {
  const row = rowOf('CI-A');
  assert.equal(row.startIso, '2026-10-01');
  assert.equal(row.dueIso, '2026-12-15');
  assert.equal(Math.round(row.leftPct), 10, `left was ${row.leftPct}%`);
  // The due day is included: the bar ends on the day after it, at 86%.
  assert.equal(Math.round(row.leftPct + row.widthPct), 86, `right edge was ${row.leftPct + row.widthPct}%`);
});

check('a due date inside the window maps to the same percentage the axis uses', () => {
  assert.equal(Math.round(costTimelinePct('2026-12-04', timeline.window)), 74);
  assert.equal(costTimelineDayOffset('2026-12-01', '2026-12-04'), 3);
});

check('an initiative past its due date is flagged, and the end stage is not', () => {
  assert.equal(rowOf('CI-B').overdue, true, 'Bravo is past due and should be flagged');
  const finished = buildCostTimelineRows(
    [
      {
        id: 'CI-Z',
        title: 'Zulu',
        model: 'X4151',
        feasibility: 'Go',
        stage: COST_SAVING_STAGES[COST_SAVING_STAGES.length - 1],
        dueDate: '2026-01-05',
        stageHistory: [{ stage: 'Proposal', at: '2025-12-01T00:00:00.000Z' }]
      }
    ],
    { today: TODAY }
  ).rows[0];
  assert.equal(finished.overdue, false, 'an initiative at the last stage is not overdue');
});

check('a due-date-only initiative gets a marker, not an invented bar', () => {
  const row = rowOf('CI-C');
  assert.equal(row.leftPct, null, 'a bar was invented without a start date');
  assert.equal(Math.round(row.markerPct), 90, `marker sat at ${row.markerPct}%`);
  assert.equal(row.missing, 'no stage entry date');
});

check('a start-only initiative runs to today and reads open-ended', () => {
  const row = rowOf('CI-D');
  assert.equal(row.openEnd, true);
  assert.equal(row.dueIso, '');
  assert.equal(Math.round(row.leftPct), 60);
  assert.equal(Math.round(row.leftPct + row.widthPct), 75, 'the open bar should stop at today');
  assert.equal(row.missing, 'no due date');
});

check('an initiative with no dates has no bar and says so', () => {
  const row = rowOf('CI-E');
  assert.equal(row.leftPct, null);
  assert.equal(row.markerPct, null);
  assert.equal(row.missing, 'no dates');
});

check('a gate date alone never ends the bar or makes it overdue', () => {
  const row = rowOf('CI-F');
  assert.equal(row.dueIso, '', 'a gate date became the overall due date');
  assert.equal(row.openEnd, true, 'the bar did not read open-ended without an overall due date');
  assert.equal(row.overdue, false, 'an old gate date made the initiative look overdue');
  assert.equal(row.stageDue.length, 1, 'the gate tick was hidden');
  assert.equal(row.stageDue[0].iso, '2026-10-01', 'the gate tick moved');
  assert.equal(row.missing, 'no due date');
  assert.equal(Math.round(row.leftPct + row.widthPct), 75, 'the open bar should stop at today');
});

check('gate dates sanitise legacy wording and drop unreadable values', () => {
  assert.deepEqual(
    sanitizeCostStageDueDates({
      Proposal: '2026-01-15',
      'RFP / Studying': '2026-02-01',
      DFM: 'not a date',
      'DFM & Quotation': '2026-03-05',
      'Pending KZW / NMB Approval': '2026-04-01',
      'OK2Tool / Sample Prep': '2026-05-01',
      'PO Issued': '2026-06-01',
      'Trial Run': '2026-07-01',
      'Completed / Qualified': '2026-08-01',
      'Invented Stage': '2026-09-01'
    }),
    {
      Proposal: '2026-01-15',
      RFP: '2026-02-01',
      DFM: '2026-03-05',
      'Cost & ROI': '2026-04-01',
      OK2Tool: '2026-05-01',
      'Making & Debug': '2026-06-01',
      'Sample Build (FAT / SAT / MBO / Main Build)': '2026-07-01',
      'Qualification (MI / System)': '2026-08-01'
    },
    'the gate-date sanitiser did not apply the legacy mapping'
  );
});

check('a canonical stage key wins over legacy wording for the same gate', () => {
  const clean = sanitizeCostStageDueDates({
    DFM: '2026-01-01',
    'DFM & Quotation': '2026-02-02',
    'Qualification (MI / System)': '2026-03-03',
    'Mass Production': '2026-04-04'
  });
  assert.equal(clean.DFM, '2026-01-01', 'the legacy DFM key overwrote the canonical one');
  assert.equal(clean['Qualification (MI / System)'], '2026-03-03', 'Mass Production overwrote the canonical qualification date');
  assert.deepEqual(sanitizeCostStageDueDates(null), {}, 'a null store produced dates');
  assert.deepEqual(sanitizeCostStageDueDates({ Proposal: '' }), {}, 'a cleared field produced a date');
});

check('the legacy stage wording maps to the stage it became', () => {
  assert.equal(costStageOf('RFP / Studying'), 'RFP');
  assert.equal(costStageOf('DFM & Quotation'), 'DFM');
  assert.equal(costStageOf('Pending KZW / NMB Approval'), 'Cost & ROI');
  assert.equal(costStageOf('Mass Production'), 'Qualification (MI / System)');
});

check('rows are ordered overdue first, then by due date', () => {
  assert.deepEqual(
    timeline.rows.map((row) => row.id),
    ['CI-B', 'CI-A', 'CI-C', 'CI-D', 'CI-E', 'CI-F'],
    'the timeline order changed'
  );
  assert.equal(timeline.overdue, 1);
  assert.equal(timeline.unknownDates, 4);
});

check('the month grid starts on a month boundary and stays inside the window', () => {
  const months = costTimelineMonths(timeline.window);
  assert.deepEqual(months.map((month) => month.label), ['Sep 26', 'Oct 26', 'Nov 26', 'Dec 26']);
  assert.deepEqual(months.map((month) => month.iso.slice(8)), ['01', '01', '01', '01']);
  months.forEach((month) => {
    assert.ok(month.leftPct >= 0 && month.leftPct <= 100, `${month.label} sat at ${month.leftPct}%`);
  });
  assert.equal(Math.round(timeline.todayPct), 74, `the today line sat at ${timeline.todayPct}%`);
});

check('a one-initiative set still opens a readable span', () => {
  const window = costTimelineWindow([items[0]], { today: TODAY });
  assert.ok(window.days >= 60, `a single initiative produced a ${window.days}-day window`);
});

check('the demo cost initiatives carry stage history for the bars', () => {
  const demo = buildDemoCostProjects({ today: TODAY });
  assert.ok(demo.length >= 8, `only ${demo.length} demo initiatives`);
  demo.forEach((item) => {
    assert.equal(item.stage, costStageOf(item.stage));
    assert.ok(Array.isArray(item.stageHistory) && item.stageHistory.length >= 1, `${item.id} has no stage history`);
    const dates = item.stageHistory.map((entry) => entry.at);
    const sorted = dates.slice().sort();
    assert.deepEqual(dates, sorted, `${item.id} history is not in date order`);
    assert.equal(item.stageHistory[item.stageHistory.length - 1].stage, item.stage, `${item.id} history does not end at its stage`);
  });
  const built = buildCostTimelineRows(demo, { today: TODAY });
  assert.ok(built.rows.every((row) => row.leftPct !== null), 'a demo initiative has no bar');
  assert.ok(built.rows.some((row) => row.overdue), 'no demo initiative exercises the overdue ring');
  // A demo bar that starts after its own due date would read as a bug in the chart.
  assert.equal(
    built.rows.filter((row) => row.inverted).length,
    0,
    'a demo initiative is dated before the stage entry that generated it'
  );
});

check('the due date is edited in the timeline and saved by the app', () => {
  const part5 = readFileSync(join(ROOT, 'Part5_Modules.html'), 'utf8');
  assert.match(part5, /onUpdateDueDate\(row\.item\.id, event\.target\.value\)/, 'the timeline input is not wired to onUpdateDueDate');
  assert.match(part5, /aria-label=\{`Due date for \$\{row\.item\.title\}`\}/, 'the due date input has no label');
  assert.match(part5, /buildCostTimelineRows\(filteredItems\)/, 'the timeline does not build from the model');

  const part2 = readFileSync(join(ROOT, 'Part2_App.html'), 'utf8');
  assert.match(part2, /onUpdateDueDate=\{handleUpdateCostDueDate\}/, 'the app does not pass a due-date handler');
  assert.match(
    part2,
    /const handleUpdateCostDueDate = \(id, nextDate\) => \{[\s\S]{0,400}normalizeProductionDate\(nextDate\)/,
    'the due-date handler does not normalise the date it stores'
  );
});

console.log('');
console.log(`${checks} checks passed.`);
