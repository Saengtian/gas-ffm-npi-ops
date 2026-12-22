import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The throughput roll-up is a pure pair of helpers inside a marked block, so the
// test can eval it without React or the app state.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataSrc = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');

const begin = dataSrc.indexOf('// === THROUGHPUT ROLL-UP (BEGIN) ===');
const end = dataSrc.indexOf('// === THROUGHPUT ROLL-UP (END) ===');
assert.ok(begin !== -1 && end > begin, 'throughput roll-up block present');

// The roll-up reads each record through computeProductionMetrics, so the test
// evals that helper (the text just above the BEGIN marker) with the block.
const metricsStart = dataSrc.indexOf('function computeProductionMetrics(rec) {');
assert.ok(metricsStart !== -1 && metricsStart < begin, 'computeProductionMetrics present above the roll-up block');
const metricsSrc = dataSrc.slice(metricsStart, begin);

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found`);
  const end = src.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return src.slice(start, end + 2);
}

const csvTextSrc = extractFunction(dataSrc, 'csvText');
const ledgerGroupSrc = [
  extractFunction(dataSrc, 'normalizeProductionDate'),
  extractFunction(dataSrc, 'productionFieldValue'),
  extractFunction(dataSrc, 'productionDateValue'),
  extractFunction(dataSrc, 'productionLineKey'),
  extractFunction(dataSrc, 'productionProductKey'),
  extractFunction(dataSrc, 'productionSiblings'),
  extractFunction(dataSrc, 'productionIdentityChange'),
  extractFunction(dataSrc, 'restoreProductionRows'),
  extractFunction(dataSrc, 'productionRowChanged'),
  extractFunction(dataSrc, 'stampProductionRows'),
  extractFunction(dataSrc, 'productionRecordAudit'),
  extractFunction(dataSrc, 'sumProductionMetrics'),
  extractFunction(dataSrc, 'productionChainMismatches'),
  extractFunction(dataSrc, 'buildProductionLedgerCsv'),
  extractFunction(dataSrc, 'groupProductionRecords')
].join('\n');

const STATIONS = [
  'Bearing Assy (FDB)',
  'Rotor Assembly',
  'Pillow Stator Assy',
  'Fan Assembly',
  'Fan Test & Accessory',
  'Final Inspection (OQC)'
];

const { throughputRangeStations, rollUpThroughput, filterThroughputByDate, isThroughputPartial, sortThroughputGroups, worstThroughputGroup, buildThroughputCsv, throughputDefectModes, groupProductionRecords, productionSiblings, productionLineKey, productionIdentityChange, restoreProductionRows, stampProductionRows, productionRecordAudit, sumProductionMetrics, productionChainMismatches, buildProductionLedgerCsv } = new Function(
  'PRODUCTION_STATIONS',
  `${metricsSrc}
  ${csvTextSrc}
  ${ledgerGroupSrc}
  ${dataSrc.slice(begin, end)}
  return { throughputRangeStations, rollUpThroughput, filterThroughputByDate, isThroughputPartial, sortThroughputGroups, worstThroughputGroup, buildThroughputCsv, throughputDefectModes, groupProductionRecords, productionSiblings, productionLineKey, productionIdentityChange, restoreProductionRows, stampProductionRows, productionRecordAudit, sumProductionMetrics, productionChainMismatches, buildProductionLedgerCsv };`
)(STATIONS);

const rec = (model, station, input, fallout, salvage, planned, downtimeHr = 0) => ({
  id: `${model}-${station}-${input}`,
  model,
  phase: 'EVT',
  config: 'ME11',
  side: 'RHS',
  station,
  date: '2026-11-01',
  input,
  plannedTimeHr: planned,
  downtimeHr,
  defectItems: [{ id: 'd1', mode: 'Test', falloutQty: fallout, salvageQty: salvage }],
  downtimeEvents: []
});

const close = (actual, expected, label) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} != ${expected}`);

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

check('the process range follows the line order and swaps reversed bounds', () => {
  assert.deepEqual(throughputRangeStations('', ''), STATIONS);
  assert.deepEqual(throughputRangeStations('Pillow Stator Assy', 'Fan Test & Accessory'), [
    'Pillow Stator Assy',
    'Fan Assembly',
    'Fan Test & Accessory'
  ]);
  assert.deepEqual(throughputRangeStations('Fan Test & Accessory', 'Pillow Stator Assy'), [
    'Pillow Stator Assy',
    'Fan Assembly',
    'Fan Test & Accessory'
  ]);
});

check('two stations multiply into the throughput yield instead of averaging', () => {
  const records = [
    rec('X4151', 'Bearing Assy (FDB)', 100, 10, 0, 8),
    rec('X4151', 'Rotor Assembly', 100, 20, 0, 8)
  ];
  const { groups } = rollUpThroughput(records, '', '');
  close(groups[0].rty, 72, '90% x 80%');
  close(groups[0].rty, 72, 'RTY is the product of process TPY');
  close(groups[0].throughputFy, 72, 'fy without salvage');
  close(groups[0].stations[0].tpy, 90, 'TPY is one process first-pass yield');
  close(groups[0].stations[1].tpy, 80, 'TPY is one process first-pass yield');
});

check('salvage lifts FY only, never FPY', () => {
  const records = [rec('X4151', 'Bearing Assy (FDB)', 100, 20, 10, 8)];
  const { groups } = rollUpThroughput(records, '', '');
  close(groups[0].rty, 80, 'fpy');
  close(groups[0].throughputFy, 90, 'fy');
});

check('FY stays clamped at 100 even when salvage exceeds the fallout', () => {
  const records = [rec('X4151', 'Bearing Assy (FDB)', 100, 10, 50, 8)];
  const { groups } = rollUpThroughput(records, '', '');
  close(groups[0].throughputFy, 100, 'fy');
  assert.ok(groups[0].throughputFy <= 100);
});

check('integrated UPH uses the last station output over the bottleneck hours', () => {
  const records = [
    rec('X4151', 'Bearing Assy (FDB)', 800, 0, 0, 8),
    rec('X4151', 'Rotor Assembly', 200, 0, 0, 4)
  ];
  const { groups } = rollUpThroughput(records, '', '');
  close(groups[0].uph, 25, 'uph');
  close(groups[0].eff, 25, 'eff at the bottleneck input rate');
});

check('input is the first process and output is the last process in range', () => {
  const records = [
    rec('X4151', 'Bearing Assy (FDB)', 120, 12, 4, 8),
    rec('X4151', 'Rotor Assembly', 90, 9, 0, 8)
  ];
  const group = rollUpThroughput(records, '', '').groups[0];
  assert.equal(group.key, 'X4151|EVT|ME11|RHS', 'the view keys expansion rows by the group key');
  assert.equal(group.entered, 120);
  assert.equal(group.goodOut, 81, 'output is good units from the last process');
  assert.equal(group.stations[1].good, 81, 'each process reports its good output');
  const sliced = rollUpThroughput(records, 'Rotor Assembly', 'Rotor Assembly').groups[0];
  assert.equal(sliced.entered, 90);
  assert.equal(sliced.goodOut, 81);
  // A zero-input first process is still first; the next station does not become the input.
  const leadEmpty = rollUpThroughput(
    [
      rec('X4151', 'Bearing Assy (FDB)', 0, 0, 0, 8),
      rec('X4151', 'Rotor Assembly', 50, 0, 0, 8)
    ],
    '',
    ''
  ).groups[0];
  assert.equal(leadEmpty.entered, 0);
  assert.equal(leadEmpty.goodOut, 50);
});

check('downtime adds across processes in range, on each process and in the footer', () => {
  const records = [
    rec('X4151', 'Bearing Assy (FDB)', 100, 0, 0, 8, 1.5),
    rec('X4151', 'Rotor Assembly', 100, 0, 0, 8, 2),
    rec('X4151', 'Final Inspection (OQC)', 100, 0, 0, 8, 3)
  ];
  const { groups, totals } = rollUpThroughput(records, 'Bearing Assy (FDB)', 'Rotor Assembly');
  close(groups[0].downtimeHr, 3.5, 'group downtime in range');
  close(totals.downtimeHr, 3.5, 'footer downtime in range');
  close(groups[0].stations[0].downtimeHr, 1.5, 'first process downtime');
  close(rollUpThroughput(records, '', '').groups[0].downtimeHr, 6.5, 'full line downtime');
});

check('downtime rate is downtime over planned time on each process, row and total', () => {
  const records = [
    rec('X4151', 'Bearing Assy (FDB)', 100, 0, 0, 8, 1.5),
    rec('X4151', 'Rotor Assembly', 100, 0, 0, 8, 2),
    rec('X4151', 'Final Inspection (OQC)', 100, 0, 0, 8, 3)
  ];
  const { groups, totals } = rollUpThroughput(records, 'Bearing Assy (FDB)', 'Rotor Assembly');
  close(groups[0].downtimePct, (3.5 / 16) * 100, 'group downtime rate');
  close(groups[0].stations[0].downtimePct, (1.5 / 8) * 100, 'process downtime rate');
  close(totals.downtimePct, (3.5 / 16) * 100, 'total downtime rate');
  const full = rollUpThroughput(records, '', '');
  close(full.groups[0].downtimePct, (6.5 / 24) * 100, 'full line downtime rate');
  const noPlan = rollUpThroughput([rec('X4151', 'Bearing Assy (FDB)', 100, 0, 0, 0, 2)], '', '');
  assert.equal(noPlan.groups[0].downtimePct, 0, 'no planned time gives zero rate, never NaN');
  assert.ok(Number.isFinite(noPlan.totals.downtimePct));
});

check('a range that skips stations is marked partial and names them', () => {
  const records = [
    rec('X4151', 'Bearing Assy (FDB)', 100, 5, 0, 8),
    rec('X4151', 'Rotor Assembly', 100, 5, 0, 8),
    rec('X4151', 'Fan Assembly', 100, 5, 0, 8)
  ];
  const { groups } = rollUpThroughput(records, '', '');
  assert.equal(groups[0].processes.covered, 3);
  assert.equal(groups[0].processes.total, 6);
  assert.deepEqual(groups[0].processes.missing, [
    'Pillow Stator Assy',
    'Fan Test & Accessory',
    'Final Inspection (OQC)'
  ]);
});

check('count drift is reported as a percentage, not folded into the yield', () => {
  const drift = rollUpThroughput(
    [
      rec('X4151', 'Bearing Assy (FDB)', 1000, 0, 0, 8),
      rec('X4151', 'Rotor Assembly', 1020, 0, 0, 8)
    ],
    '',
    ''
  ).groups[0];
  close(drift.driftPct, 2, 'drift');
  const flat = rollUpThroughput(
    [
      rec('X4151', 'Bearing Assy (FDB)', 1000, 0, 0, 8),
      rec('X4151', 'Rotor Assembly', 1000, 0, 0, 8)
    ],
    '',
    ''
  ).groups[0];
  close(flat.driftPct, 0, 'no drift');
});

check('a group with no input stays at zero without NaN or Infinity', () => {
  const records = [
    rec('X4151', 'Bearing Assy (FDB)', 0, 0, 0, 0),
    rec('X4151', 'Rotor Assembly', 0, 0, 0, 0)
  ];
  const { groups } = rollUpThroughput(records, '', '');
  assert.equal(groups[0].rty, 0);
  assert.ok(Number.isFinite(groups[0].uph), 'uph finite');
  assert.ok(Number.isFinite(groups[0].eff), 'eff finite');
});

check('the totals sum counts before dividing, across every group', () => {
  const records = [
    rec('X4151', 'Bearing Assy (FDB)', 1000, 20, 0, 8),
    rec('X4151', 'Rotor Assembly', 1000, 70, 0, 8),
    rec('X4152', 'Bearing Assy (FDB)', 500, 10, 0, 8),
    rec('X4152', 'Rotor Assembly', 500, 30, 0, 8)
  ];
  const { groups, totals } = rollUpThroughput(records, '', '');
  assert.equal(groups.length, 2);
  assert.equal(totals.entered, 1500);
  assert.equal(totals.goodOut, 1400);
  // 98% at the first station and 1400/1500 at the last, multiplied — not the
  // average of the two groups' yields.
  close(totals.rty, 98 * (1400 / 1500), 'totals fpy');
});

check('a station outside the line is counted apart and named, never folded into a yield', () => {
  const records = [
    rec('X4151', 'Bearing Assy (FDB)', 100, 5, 0, 8),
    rec('X4151', 'Unlisted Station', 900, 900, 0, 8)
  ];
  const { groups } = rollUpThroughput(records, '', '');
  assert.equal(groups[0].processes.covered, 1);
  assert.equal(groups[0].entered, 100);
  assert.deepEqual(groups[0].processes.outOfRange, ['Unlisted Station']);
});

check('a group whose only records are off the line still appears, with no data', () => {
  const { groups } = rollUpThroughput([rec('X9999', 'OQC', 500, 10, 0, 8)], '', '');
  assert.equal(groups.length, 1, 'the program is not dropped from the tab');
  assert.equal(groups[0].hasInput, false);
  assert.deepEqual(groups[0].processes.outOfRange, ['OQC']);
});

check('a range with no records reports no data instead of a zero yield', () => {
  const records = [rec('X4151', 'Final Inspection (OQC)', 500, 10, 0, 8)];
  const empty = rollUpThroughput(records, 'Bearing Assy (FDB)', 'Rotor Assembly').groups[0];
  assert.equal(empty.hasInput, false, 'nothing in range means no data');
  assert.equal(empty.processes.covered, 0);
  const full = rollUpThroughput(records, '', '').groups[0];
  assert.equal(full.hasInput, true, 'the same group has data over the full line');
});

check('drift compares station counts, so one station never drifts', () => {
  const one = rollUpThroughput(
    [rec('X4151', 'Bearing Assy (FDB)', 1000, 50, 0, 8)],
    'Bearing Assy (FDB)',
    'Bearing Assy (FDB)'
  ).groups[0];
  close(one.driftPct, 0, 'single station drift');
});

check('the totals enter and leave with each group sum, not pooled stations', () => {
  const records = [
    rec('X4151', 'Bearing Assy (FDB)', 1000, 100, 0, 8),
    rec('X4151', 'Rotor Assembly', 1000, 0, 0, 8),
    rec('X4152', 'Rotor Assembly', 500, 0, 0, 8)
  ];
  const { groups, totals } = rollUpThroughput(records, '', '');
  const sumEntered = groups.reduce((sum, g) => sum + g.entered, 0);
  const sumGood = groups.reduce((sum, g) => sum + g.goodOut, 0);
  assert.equal(totals.entered, sumEntered);
  assert.equal(totals.goodOut, sumGood);
  assert.ok(totals.driftPct < 1, `footer drift ${totals.driftPct}`);
});

check('the date range keeps records inside both bounds, inclusive, and an empty bound is open', () => {
  const dated = (id, date) => ({ ...rec('X4151', 'Bearing Assy (FDB)', 100, 0, 0, 8), id, date });
  const records = [
    dated('a', '2026-11-01'),
    dated('b', '2026-11-15'),
    dated('c', '2026-11-30'),
    { ...rec('X4151', 'Bearing Assy (FDB)', 100, 0, 0, 8), id: 'd', date: '' }
  ];
  const ids = (list) => list.map((r) => r.id);
  assert.deepEqual(ids(filterThroughputByDate(records, '', '')), ['a', 'b', 'c', 'd'], 'no bound keeps all');
  assert.deepEqual(ids(filterThroughputByDate(records, '2026-11-15', '2026-11-30')), ['b', 'c'], 'both bounds inclusive');
  assert.deepEqual(ids(filterThroughputByDate(records, '2026-11-20', '')), ['c'], 'open end');
  assert.deepEqual(ids(filterThroughputByDate(records, '', '2026-11-10')), ['a'], 'open start');
  assert.deepEqual(ids(filterThroughputByDate(records, '2026-12-01', '')), [], 'nothing after the last date');
});

check('the date range feeds the roll-up so only records in the period reach the table', () => {
  const records = [
    { ...rec('X4151', 'Bearing Assy (FDB)', 100, 0, 0, 8), id: 'a', date: '2026-11-01' },
    { ...rec('X4151', 'Bearing Assy (FDB)', 100, 0, 0, 8), id: 'b', date: '2026-11-20' }
  ];
  const dayOne = rollUpThroughput(filterThroughputByDate(records, '2026-11-01', '2026-11-01'), '', '');
  assert.equal(dayOne.groups.length, 1);
  assert.equal(dayOne.groups[0].entered, 100);
  assert.equal(dayOne.totals.entered, 100);
  const empty = rollUpThroughput(filterThroughputByDate(records, '2026-12-01', ''), '', '');
  assert.equal(empty.groups.length, 0, 'no records in the period shows the empty state');
});

check('the complete-only option hides partial groups and totals only what remains', () => {
  const full = (model, date, input) =>
    STATIONS.map((station, index) => ({ ...rec(model, station, input, 0, 0, 8), id: `${model}-${station}-${index}`, date }));
  const records = [
    ...full('X4151', '2026-11-01', 100),
    ...STATIONS.slice(0, 2).map((station, index) => ({ ...rec('X4152', station, 50, 0, 0, 8), id: `p-${index}`, date: '2026-11-01' }))
  ];
  const all = rollUpThroughput(records, '', '');
  assert.equal(all.groups.length, 2, 'both groups appear by default');
  assert.equal(isThroughputPartial(all.groups[0].processes), false, 'full line is not partial');
  assert.equal(isThroughputPartial(all.groups[1].processes), true, 'missing stations make a group partial');
  assert.deepEqual(all.groups[1].processes.missing, STATIONS.slice(2), 'the partial group names its missing processes');

  const complete = rollUpThroughput(records, '', '', { completeOnly: true });
  assert.equal(complete.groups.length, 1, 'partial group is hidden');
  assert.equal(complete.groups[0].model, 'X4151');
  assert.equal(complete.totals.entered, 100, 'footer enters with the visible group first process');
  assert.equal(complete.totals.goodOut, 100);
  assert.equal(complete.totals.processes.covered, STATIONS.length);
  assert.equal(complete.totals.processes.missing.length, 0);

  const offLine = rollUpThroughput(
    [...full('X4151', '2026-11-01', 100), { ...rec('X4151', 'Unlisted Station', 10, 0, 0, 8), id: 'x' }],
    '',
    '',
    { completeOnly: true }
  );
  assert.equal(offLine.groups.length, 0, 'an off-line station makes the group partial too');
});

check('sorting orders groups by FPY, downtime and output, and keeps product order as tie-break', () => {
  const groups = [
    { key: 'A', model: 'X4151', phase: 'EVT', config: 'ME11', side: 'LHS', hasInput: true, rty: 95, downtimeHr: 2, goodOut: 400 },
    { key: 'B', model: 'X4151', phase: 'EVT', config: 'ME11', side: 'RHS', hasInput: true, rty: 90, downtimeHr: 5, goodOut: 300 },
    { key: 'C', model: 'X4151', phase: 'EVT', config: 'ME12', side: 'LHS', hasInput: true, rty: 90, downtimeHr: 1, goodOut: 500 },
    { key: 'D', model: 'X4151', phase: 'EVT', config: 'ME12', side: 'RHS', hasInput: false, rty: 0, downtimeHr: 0, goodOut: 0 }
  ];
  const keys = (list) => list.map((g) => g.key);
  assert.deepEqual(keys(sortThroughputGroups(groups, '', 'asc')), ['A', 'B', 'C', 'D'], 'no sort key keeps the input order');
  assert.deepEqual(keys(sortThroughputGroups(groups, 'fpy', 'asc')), ['B', 'C', 'A', 'D'], 'worst FPY first, tie in product order');
  assert.deepEqual(keys(sortThroughputGroups(groups, 'fpy', 'desc')), ['A', 'B', 'C', 'D'], 'best FPY first');
  assert.deepEqual(keys(sortThroughputGroups(groups, 'downtime', 'desc')), ['B', 'A', 'C', 'D'], 'most downtime first');
  assert.deepEqual(keys(sortThroughputGroups(groups, 'downtime', 'asc')), ['C', 'A', 'B', 'D'], 'least downtime first');
  assert.deepEqual(keys(sortThroughputGroups(groups, 'output', 'asc')), ['B', 'A', 'C', 'D'], 'lowest output first, no-data group last');
  assert.deepEqual(keys(sortThroughputGroups(groups, 'output', 'desc')), ['C', 'A', 'B', 'D'], 'highest output first');
  assert.deepEqual(keys(groups), ['A', 'B', 'C', 'D'], 'the original list is not changed');
});

check('the worst group is the lowest FPY with data; no data returns null', () => {
  const groups = [
    { key: 'A', hasInput: false, rty: 0, downtimeHr: 9 },
    { key: 'B', hasInput: true, rty: 91, downtimeHr: 1 },
    { key: 'C', hasInput: true, rty: 91, downtimeHr: 4 },
    { key: 'D', hasInput: true, rty: 96, downtimeHr: 2 }
  ];
  assert.equal(worstThroughputGroup(groups).key, 'C', 'lowest FPY, then larger downtime');
  assert.equal(worstThroughputGroup([{ key: 'A', hasInput: false, rty: 0, downtimeHr: 0 }]), null);
  assert.equal(worstThroughputGroup([]), null);
});

check('the CSV export writes combined rows then each process row, with the table figures', () => {
  const records = [
    rec('X4151', 'Bearing Assy (FDB)', 120, 12, 0, 8, 2),
    rec('X4151', 'Rotor Assembly', 100, 10, 0, 8, 1),
    rec('X4151', 'Unlisted', 5, 0, 0, 8, 0)
  ];
  const { groups } = rollUpThroughput(records, 'Bearing Assy (FDB)', 'Rotor Assembly');
  const lines = buildThroughputCsv(groups).split('\n');
  assert.equal(
    lines[0],
    'Program,Phase,Config,Side,RowType,Process,ProcessesCovered,Input,GoodOutput,FPY,FY,DowntimeHours,DowntimeRatePct,UPH,EfficiencyPct'
  );
  assert.equal(lines.length, 4, 'header + combined row + two process rows');
  const combined = lines[1].split(',');
  assert.equal(combined[0], '"X4151"');
  assert.equal(combined[4], '"Combined"');
  assert.equal(combined[5], '""');
  assert.equal(combined[6], '"2/2"');
  assert.equal(combined[7], '120', 'combined input');
  assert.equal(combined[8], '90', 'combined output from the last process');
  assert.equal(combined[9], '81.00', 'combined FPY');
  assert.equal(combined[11], '3.00', 'combined downtime hours');
  assert.equal(combined[12], '18.8', 'combined downtime rate');
  const process = lines[2].split(',');
  assert.equal(process[4], '"Process"');
  assert.equal(process[5], '"Bearing Assy (FDB)"');
  assert.equal(process[7], '120');
  assert.equal(process[8], '108');
  assert.equal(process[11], '2.00');
  assert.equal(process[12], '25.0');
  assert.ok(lines[3].startsWith('"X4151","EVT","ME11","RHS","Process","Rotor Assembly"'));
  assert.ok(!buildThroughputCsv(groups).includes('Unlisted'), 'off-line stations are not in the breakdown');
});

check('the CSV export guards a formula-like value and keeps a no-data group blank', () => {
  const groups = [
    {
      model: '=CMD()',
      phase: 'EVT',
      config: 'ME11',
      side: 'RHS',
      hasInput: false,
      entered: 0,
      goodOut: 0,
      rty: 0,
      throughputFy: 0,
      downtimeHr: 0,
      downtimePct: 0,
      uph: 0,
      eff: 0,
      processes: { covered: 0, total: 2, missing: ['A', 'B'], outOfRange: [] },
      stations: []
    }
  ];
  const row = buildThroughputCsv(groups).split('\n')[1].split(',');
  assert.equal(row[0], '"\'=CMD()"', 'formula-like text is prefixed with a quote');
  assert.equal(row[7], '');
  assert.equal(row[8], '');
  assert.equal(row[9], '');
  assert.equal(buildThroughputCsv([]).split('\n').length, 1, 'no rows gives only the header');
});

check('defect modes add fallout and salvage per mode and pick the top model for a FACA', () => {
  const withDefects = (model, station, defects) => ({
    ...rec(model, station, 1000, 0, 0, 8),
    defectItems: defects.map((d, i) => ({ id: `d${i}`, mode: d[0], falloutQty: d[1], salvageQty: d[2] }))
  });
  const records = [
    withDefects('X4151', 'Fan Test & Accessory', [
      ['Test', 20, 5],
      ['Magnet Crack', 4, 0]
    ]),
    withDefects('X4151', 'Fan Assembly', [
      ['Test', 10, 10],
      ['Zmax Over Spec', 25, 0]
    ]),
    withDefects('X3082', 'Fan Test & Accessory', [['Test', 15, 50]])
  ];
  const modes = throughputDefectModes(records, '', '');
  assert.deepEqual(modes.map((m) => m.mode), ['Test', 'Zmax Over Spec', 'Magnet Crack']);
  const test = modes[0];
  assert.equal(test.fallout, 45);
  assert.equal(test.salvage, 30, 'salvage is clamped to fallout per defect row');
  assert.equal(test.net, 15);
  close(test.sharePct, (45 / 74) * 100, 'share is fallout over all mode fallout');
  assert.equal(test.model, 'X4151', 'FACA picks the model with the most fallout for the mode');
  close(modes.reduce((sum, m) => sum + m.sharePct, 0), 100, 'shares add to 100');
  assert.equal(modes[1].model, 'X4151');
});

check('defect modes follow the process range and the top limit, and stay empty without defects', () => {
  const withDefects = (model, station, defects) => ({
    ...rec(model, station, 1000, 0, 0, 8),
    defectItems: defects.map((d, i) => ({ id: `d${i}`, mode: d[0], falloutQty: d[1], salvageQty: d[2] }))
  });
  const records = [
    withDefects('X4151', 'Bearing Assy (FDB)', [['Early Mode', 50, 0]]),
    withDefects('X4151', 'Fan Test & Accessory', [['Late Mode', 10, 2]]),
    withDefects('X4151', 'Fan Assembly', [['Mid Mode', 30, 0]]),
    withDefects('X4151', 'Packing', [['Off Line Mode', 90, 0]])
  ];
  const modes = throughputDefectModes(records, 'Fan Assembly', 'Fan Test & Accessory', { limit: 1 });
  assert.equal(modes.length, 1);
  assert.equal(modes[0].mode, 'Mid Mode', 'only stations in the chosen range count');
  close(modes[0].sharePct, (30 / 40) * 100, 'share is over the modes inside the range');
  assert.deepEqual(throughputDefectModes([], '', ''), []);
  assert.deepEqual(
    throughputDefectModes([withDefects('X4151', 'Fan Assembly', [['', 5, 0], ['Zero', 0, 0]])], '', ''),
    [],
    'blank modes and zero counts are skipped'
  );
});

check('old flat records without grouping fields still group and roll RTY across processes', () => {
  const legacy = [
    { id: 'a', model: 'X4151', phase: 'EVT', config: 'ME11', side: 'RHS', station: 'Bearing Assy (FDB)', date: '2026-11-01', input: 1000, plannedTimeHr: 8, defectItems: [{ mode: 'A', falloutQty: 10, salvageQty: 0 }] },
    { id: 'b', model: 'X4151', phase: 'EVT', config: 'ME11', side: 'RHS', station: 'Rotor Assembly', date: '2026-11-01', input: 1000, plannedTimeHr: 8, defectItems: [{ mode: 'B', falloutQty: 20, salvageQty: 5 }] },
    { id: 'c', model: 'X4151', phase: 'EVT', config: 'ME11', side: 'RHS', station: 'Fan Assembly', date: '2026-11-01', input: 1000, plannedTimeHr: 8, defectItems: [{ mode: 'C', falloutQty: 30, salvageQty: 0 }] },
    { id: 'd', model: 'X4151', phase: 'EVT', config: 'ME12', side: 'LHS', station: 'Rotor Assembly', date: '2026-11-01', input: 500, plannedTimeHr: 4, defectItems: [{ mode: 'D', falloutQty: 25, salvageQty: 0 }] }
  ];
  assert.ok(legacy.every((r) => !('processes' in r) && !('groupId' in r)), 'fixture has no new grouping fields');
  const { groups } = rollUpThroughput(legacy, '', '');
  assert.equal(groups.length, 2, 'old rows group by model, phase, config and side');
  const main = groups.find((g) => g.config === 'ME11');
  assert.deepEqual(main.stations.map((s) => Number(s.tpy.toFixed(4))), [99, 98, 97], 'TPY is one process yield');
  close(main.rty, 99 * 0.98 * 0.97, 'RTY is the product of the process TPYs');
  close(main.throughputFy, 99 * 98.5 * 97 / 10000, 'FY is the product of the process FYs');
  assert.equal(main.entered, 1000);
  assert.equal(main.goodOut, 1000 - 30, 'good output uses the last process net reject');
  const other = groups.find((g) => g.config === 'ME12');
  close(other.rty, 95, 'single-process group RTY equals its TPY');
});

check('ledger grouping keeps one record per product key in process order and isolates malformed rows', () => {
  const row = (id, station, extra = {}) => ({
    id,
    model: 'X4151',
    phase: 'EVT',
    config: 'ME11',
    side: 'RHS',
    date: '2026-11-01',
    station,
    ...extra
  });
  const grouped = groupProductionRecords([
    row('c', 'Fan Assembly'),
    row('b', 'Rotor Assembly'),
    row('a', 'Bearing Assy (FDB)'),
    row('d', 'Rotor Assembly', { config: 'ME12' }),
    { id: 'bad1', station: 'Fan Assembly' },
    { id: 'bad2', station: 'Fan Assembly' }
  ]);
  assert.equal(grouped.length, 4, 'three valid rows make two records; each malformed row stays apart');
  assert.deepEqual(
    grouped[0].rows.map((r) => r.station),
    ['Bearing Assy (FDB)', 'Rotor Assembly', 'Fan Assembly'],
    'process rows follow the line order, not the input order'
  );
  assert.equal(grouped[0].primary.id, 'a', 'the first process in the line order is the primary row');
  assert.equal(grouped[1].rows.length, 1, 'a different config stays in its own record');
  assert.deepEqual(
    grouped.slice(2).map((g) => g.rows.map((r) => r.id)),
    [['bad1'], ['bad2']],
    'malformed rows do not merge together'
  );
  const all = [...grouped[0].rows, ...grouped[1].rows, { id: 'bad1', station: 'Fan Assembly' }, { id: 'bad2', station: 'Fan Assembly' }];
  assert.equal(productionSiblings(all, grouped[0].rows[0]).length, 3, 'siblings are the rows of one product record');
  assert.deepEqual(productionSiblings(all, { id: 'bad1', station: 'Fan Assembly' }), [], 'malformed rows have no siblings');
});

check('duplicate rule includes phase and an edit merges, moves or blocks an identity change', () => {
  const row = (id, station, extra = {}) => ({
    id,
    model: 'X4151',
    phase: 'EVT',
    config: 'ME11',
    side: 'RHS',
    date: '2026-11-01',
    station,
    ...extra
  });
  const evt = row('e1', 'Bearing Assy (FDB)');
  const dvt = row('d1', 'Bearing Assy (FDB)', { phase: 'DVT' });
  assert.notEqual(
    productionLineKey(evt),
    productionLineKey(dvt),
    'the same station on the same day in another phase is not a duplicate'
  );
  assert.equal(
    productionLineKey(evt),
    productionLineKey(row('e2', 'Bearing Assy (FDB)')),
    'same date, model, phase, config, side and station is a duplicate'
  );
  const records = [
    row('a', 'Bearing Assy (FDB)'),
    row('b', 'Rotor Assembly'),
    row('x', 'Fan Assembly', { config: 'ME12' })
  ];
  const original = records[0];
  const updated = (overrides, stations = ['Bearing Assy (FDB)', 'Rotor Assembly']) =>
    stations.map((station, i) => ({ ...original, ...overrides, id: i === 0 ? 'a' : 'b', station }));

  assert.equal(productionIdentityChange(records, original, updated({})).kind, 'same');
  const moved = productionIdentityChange(records, original, updated({ date: '2026-11-02' }));
  assert.equal(moved.kind, 'move', 'a free identity just moves the record');
  assert.equal(moved.existing.length, 0);
  const merged = productionIdentityChange(records, original, updated({ config: 'ME12' }));
  assert.equal(merged.kind, 'merge', 'disjoint stations merge into the existing record');
  assert.equal(merged.existing.length, 1);
  const clash = productionIdentityChange(
    records,
    original,
    updated({ config: 'ME12' }, ['Bearing Assy (FDB)', 'Fan Assembly'])
  );
  assert.equal(clash.kind, 'clash', 'a shared station blocks the identity change');
  assert.equal(clash.existing.length, 1);
  const phaseMoved = productionIdentityChange(records, original, updated({ phase: 'DVT' }));
  assert.equal(phaseMoved.kind, 'move', 'a phase change is an identity change');
});

check('every throughput string exists in English, Thai and Japanese', () => {
  const keys = [
    'tab',
    'from',
    'to',
    'program',
    'phase',
    'config',
    'side',
    'processes',
    'input',
    'output',
    'downtime',
    'process',
    'goodOut',
    'hours',
    'showProcesses',
    'hideProcesses',
    'fy',
    'uph',
    'rty',
    'tpy',
    'eff',
    'partial',
    'missing',
    'drift',
    'total',
    'empty',
    'rangeLabel',
    'dateRange',
    'dateFrom',
    'dateTo',
    'hidePartial',
    'emptyComplete',
    'summaryInput',
    'summaryOutput',
    'summaryDowntime',
    'summaryWorst',
    'summaryWorstValue',
    'sortBy',
    'downtimeRate',
    'exportCsv',
    'recordsTab',
    'outOfRange',
    'noData',
    'defectModes',
    'defectMode',
    'defectShare',
    'action',
    'logFaca',
    'logFacaHint',
    'noDefects'
  ];
  keys.forEach((key) => {
    const hits = dataSrc.split(`'throughput.${key}':`).length - 1;
    assert.equal(hits, 3, `throughput.${key} appears in en, th and ja`);
  });

  const dictStart = dataSrc.indexOf('const LANGUAGE_MESSAGES = {');
  const dictEnd = dataSrc.indexOf('\n};', dictStart);
  const dict = dataSrc.slice(dictStart, dictEnd);
  const enBlock = dict.slice(dict.indexOf('  en: {'), dict.indexOf('  th: {'));
  const thBlock = dict.slice(dict.indexOf('  th: {'), dict.indexOf('  ja: {'));
  const jaBlock = dict.slice(dict.indexOf('  ja: {'));
  assert.ok(enBlock && thBlock && jaBlock, 'the three dictionaries are readable');

  const value = (block, key) => {
    const found = block.match(new RegExp(`'throughput\\.${key}':\\s*'([^']*)'`));
    return found ? found[1] : null;
  };
  const translated = keys.filter(
    (key) => value(enBlock, key) !== value(thBlock, key) && value(enBlock, key) !== value(jaBlock, key)
  );
  // UPH is written the same way everywhere; the rest carry their own wording.
  assert.ok(translated.length >= keys.length - 1, `Thai and Japanese wording (${translated.length}/${keys.length} keys differ from English)`);
});

check('the Throughput tab reads the roll-up and names itself in every language', () => {
  const viewSrc = readFileSync(ROOT + '/Part3_ViewsA.html', 'utf8').replace(/\r\n/g, '\n');
  assert.match(viewSrc, /function ThroughputView\(\{ records, onLogInternalFaca, masterProcesses = INITIAL_MASTER_PROCESSES \}\)/, 'ThroughputView is defined');
  assert.match(viewSrc, /const \[tab, setTab\] = useState\('records'\)/, 'records stay the default tab');
  assert.match(viewSrc, /tr\('throughput\.tab'\)/, 'the tab label is translated');
  assert.match(viewSrc, /tr\('throughput\.recordsTab'\)/, 'the records tab label is translated');
  assert.match(viewSrc, /filterThroughputByDate\(records, dateFrom, dateTo\)/, 'the date filter narrows the records first');
  assert.match(viewSrc, /rollUpThroughput\(rangedRecords, fromValue, toValue, \{ completeOnly: hidePartial, stations \}\)/, 'the table is driven by the roll-up');
  assert.match(viewSrc, /useState\(false\)/, 'the hide-partial toggle starts off');
  assert.match(viewSrc, /type="checkbox"/, 'the hide-partial filter is a checkbox');
  assert.match(viewSrc, /tr\('throughput\.hidePartial'\)/, 'the hide-partial label is translated');
  assert.match(viewSrc, /throughput\.missing/, 'each row names its missing processes');
  assert.match(viewSrc, /tr\(hidePartial \? 'throughput\.emptyComplete' : 'throughput\.empty'\)/, 'hiding every group has its own empty message');
  assert.match(viewSrc, /sortThroughputGroups\(groups, sortKey, sortDir\)/, 'the rows follow the picked sort');
  assert.match(viewSrc, /sortHead\('output'/, 'output has a sort header');
  assert.match(viewSrc, /sortHead\('fpy'/, 'FPY has a sort header');
  assert.match(viewSrc, /sortHead\('downtime'/, 'downtime has a sort header');
  assert.match(viewSrc, /aria-sort=\{ariaSort\}/, 'sortable headers expose their direction');
  assert.match(viewSrc, /worstThroughputGroup\(groups\)/, 'the summary names the worst group');
  assert.match(viewSrc, /tr\('throughput\.summaryInput'\)/, 'summary shows total input');
  assert.match(viewSrc, /tr\('throughput\.summaryOutput'\)/, 'summary shows total output');
  assert.match(viewSrc, /tr\('throughput\.summaryDowntime'\)/, 'summary shows total downtime');
  assert.match(viewSrc, /tr\('throughput\.summaryWorst'\)/, 'summary shows the worst group');
  assert.match(viewSrc, /const downtimeText = /, 'downtime rate has one render helper');
  assert.match(viewSrc, /downtimeText\(row\.downtimeHr, row\.downtimePct/, 'each row shows its downtime rate');
  assert.match(
    viewSrc,
    /downtimeText\(totals\.downtimeHr, totals\.downtimePct/,
    'the summary shows the total downtime rate'
  );
  assert.match(viewSrc, /downtimeText\(s\.downtimeHr, s\.downtimePct/, 'each process row shows its downtime rate');
  assert.match(viewSrc, /tr\('throughput\.downtimeRate'\)/, 'the downtime rate has a translated tooltip');
  assert.match(viewSrc, /buildThroughputCsv\(sortedGroups\)/, 'the export writes the visible sorted rows');
  assert.match(viewSrc, /tr\('throughput\.exportCsv'\)/, 'the export button label is translated');
  assert.match(viewSrc, /triggerCsvDownload\(/, 'the export uses the shared CSV download helper');
  assert.match(viewSrc, /disabled=\{sortedGroups\.length === 0\}/, 'the export is disabled when there are no rows');
  assert.match(viewSrc, /type="date"/, 'the date filter uses date inputs');
  assert.match(viewSrc, /tr\('throughput\.dateRange'\)/, 'the date filter has a translated heading');
  assert.match(viewSrc, /tr\('throughput\.dateFrom'\)/, 'the start date input is translated');
  assert.match(viewSrc, /tr\('throughput\.dateTo'\)/, 'the end date input is translated');
  assert.ok(!/>\s*Throughput\s*</.test(viewSrc), 'no English Throughput literal is rendered');
  assert.match(viewSrc, /row\.hasInput \?/, 'a summary row with no data in range prints a dash, not a zero yield');
  assert.equal((viewSrc.match(/summaryCells\(/g) || []).length, 2, 'group rows and the footer share the one summary-cells helper');
  assert.ok(!viewSrc.includes('⚠'), 'the drift badge uses the AlertTriangle icon, not a literal glyph');
  assert.match(viewSrc, /tr\('throughput\.noData'\)/, 'the dash is a translated placeholder');
  assert.match(viewSrc, /processes\.outOfRange/, 'off-line stations are named in the coverage tooltip');
  assert.match(viewSrc, /stationLabel\(station\)/, 'station names are translated like the records tab');
  assert.match(viewSrc, /tr\('throughput\.input'\)/, 'first-process input header is translated');
  assert.match(viewSrc, /tr\('throughput\.output'\)/, 'last-process output header is translated');
  assert.match(viewSrc, /tr\('throughput\.downtime'\)/, 'downtime header is translated');
  assert.match(viewSrc, /g\.stations\.map/, 'each combined row opens its per-process breakdown');
  assert.match(viewSrc, /aria-expanded=\{isOpen\}/, 'the process breakdown toggle exposes its state');
  assert.match(viewSrc, /s\.downtimeHr\.toFixed\(2\)/, 'each process row shows its downtime');
  assert.match(viewSrc, /function ThroughputView\(\{ records, onLogInternalFaca, masterProcesses = INITIAL_MASTER_PROCESSES \}\)/, 'the view takes the FACA handler');
  assert.match(viewSrc, /throughputDefectModes\(rangedRecords, fromValue, toValue, \{ limit: 5, stations \}\)/, 'the Pareto followed the date and process range');
  assert.match(viewSrc, /tr\('throughput\.defectModes'\)/, 'the Pareto heading is translated');
  assert.match(viewSrc, /onLogInternalFaca\(\{ model: m\.model, failure: m\.mode \}\)/, 'each mode can open a FACA for its top model');
  assert.match(viewSrc, /tr\('throughput\.logFaca'\)/, 'the FACA action is translated');
  assert.match(
    viewSrc,
    /<ThroughputView records=\{records\} masterProcesses=\{masterProcesses\} onLogInternalFaca=\{onLogInternalFaca\} \/>/,
    'the records view passes the FACA handler to the Throughput tab'
  );
});

check('the production delete toast offers Undo that puts the whole record back in place', () => {
  const rows = [
    { id: 'a', station: 'Bearing Assy (FDB)' },
    { id: 'x', station: 'Fan Assembly' },
    { id: 'b', station: 'Rotor Assembly' }
  ];
  const removed = [{ record: rows[0], index: 0 }, { record: rows[2], index: 2 }];
  const restored = restoreProductionRows([rows[1]], removed);
  assert.deepEqual(restored.map((r) => r.id), ['a', 'x', 'b'], 'rows return in their old order');
  assert.deepEqual(
    restoreProductionRows(restored, removed).map((r) => r.id),
    ['a', 'x', 'b'],
    'a second undo does not duplicate rows'
  );
  const part2 = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');
  const start = part2.indexOf('const handleDeleteProductionRecord');
  const end = part2.indexOf('\n  };', start);
  const handler = part2.slice(start, end);
  assert.match(handler, /label: toastText\('ui\.undo'\)/, 'the delete toast carries a translated Undo action');
  assert.match(handler, /restoreProductionRows\(prev, removed\)/, 'Undo restores the removed rows through the helper');
  assert.match(handler, /\.map\(\(record, index\) => \(\{ record, index \}\)\)/, 'the original positions are captured before the delete');
});

check('production records carry who logged and last updated them, with timestamps', () => {
  const added = stampProductionRows(
    [{ id: 'a', station: 'Fan Assembly', input: 100 }, { id: 'b', station: 'Rotor Assembly', input: 100 }],
    null,
    'ana@minebea.co.th',
    '2026-12-16T08:00:00.000Z'
  );
  assert.equal(added[0].createdBy, 'ana@minebea.co.th');
  assert.equal(added[0].createdAt, '2026-12-16T08:00:00.000Z');
  assert.equal(added[0].updatedBy, 'ana@minebea.co.th');
  assert.equal(added[0].updatedAt, '2026-12-16T08:00:00.000Z');

  const oldByStation = new Map(added.map((r) => [r.station, r]));
  const edited = stampProductionRows(
    [{ id: 'a', station: 'Fan Assembly', input: 100 }, { id: 'b', station: 'Rotor Assembly', input: 90 }],
    oldByStation,
    'ben@minebea.co.th',
    '2026-12-16T09:00:00.000Z'
  );
  assert.equal(edited[0].updatedBy, 'ana@minebea.co.th', 'an unchanged row keeps its update stamp');
  assert.equal(edited[0].updatedAt, '2026-12-16T08:00:00.000Z');
  assert.equal(edited[1].updatedBy, 'ben@minebea.co.th', 'a changed row names the editor');
  assert.equal(edited[1].updatedAt, '2026-12-16T09:00:00.000Z');
  assert.equal(edited[1].createdBy, 'ana@minebea.co.th', 'the creator is kept on edit');

  const addedDuringEdit = stampProductionRows(
    [{ id: 'c', station: 'Final Inspection (OQC)', input: 80 }],
    oldByStation,
    'ben@minebea.co.th',
    '2026-12-16T09:00:00.000Z'
  );
  assert.equal(addedDuringEdit[0].createdBy, 'ben@minebea.co.th', 'a new process row is created by the editor');

  const audit = productionRecordAudit([...edited, addedDuringEdit[0]]);
  assert.equal(audit.loggedBy, 'ana@minebea.co.th, ben@minebea.co.th');
  assert.equal(audit.loggedAt, '2026-12-16T08:00:00.000Z');
  assert.equal(audit.updatedBy, 'ben@minebea.co.th');
  assert.equal(audit.updatedAt, '2026-12-16T09:00:00.000Z');

  const code = readFileSync(ROOT + '/Code.js', 'utf8');
  assert.match(code, /'LoggedBy', 'LoggedAt', 'UpdatedBy', 'UpdatedAt'/, 'the ProductionRecords mirror carries the audit columns');
  assert.match(code, /r\.createdBy \|\| '', r\.createdAt \|\| ''/, 'the mirror writes the audit values');
  assert.match(code, /'DefectMode', 'DowntimeCategory', 'DowntimeReason', 'DefectItems', 'DowntimeEvents'/, 'the ProductionRecords mirror carries defect mode and downtime detail');
});

check('the Production Records ledger CSV writes one record row then one row per process', () => {
  const records = [
    rec('X4151', 'Bearing Assy (FDB)', 1000, 20, 5, 8, 1),
    rec('X4151', 'Fan Assembly', 900, 10, 0, 8, 0.5),
    { ...rec('X4151', 'Rotor Assembly', 500, 5, 0, 4, 0), config: 'ME12' }
  ];
  const lines = buildProductionLedgerCsv(groupProductionRecords(records)).split('\n');
  assert.equal(
    lines[0],
    'RowType,Date,Model,Phase,Config,Side,Process,ProcessCount,Input,Fallout,Salvage,PlannedHours,DowntimeHours,FPY,FY,UPH,EfficiencyPct,LoggedBy,LoggedAt,UpdatedBy,UpdatedAt,DefectMode,DowntimeCategory,DowntimeReason,DefectItems,DowntimeEvents'
  );
  assert.equal(lines.length, 6, 'header + record and 2 process rows + record and 1 process row');
  const sum = sumProductionMetrics(records.slice(0, 2));
  const recordRow = lines[1].split(',');
  assert.equal(recordRow[0], '"Record"');
  assert.equal(recordRow[1], '"2026-11-01"');
  assert.equal(recordRow[2], '"X4151"');
  assert.equal(recordRow[6], '""');
  assert.equal(recordRow[7], '2', 'record row carries the process count');
  assert.equal(recordRow[8], String(sum.input));
  assert.equal(recordRow[9], String(sum.fallout));
  assert.equal(recordRow[10], String(sum.salvage));
  assert.equal(recordRow[11], sum.plannedTimeHr.toFixed(2));
  assert.equal(recordRow[12], sum.downtimeHr.toFixed(2));
  assert.equal(recordRow[13], sum.fpy.toFixed(2), 'record FPY matches the ledger summary');
  assert.equal(recordRow[14], sum.fy.toFixed(2));
  assert.equal(recordRow[15], sum.uph.toFixed(1));
  assert.equal(recordRow[16], sum.efficiency.toFixed(1));
  assert.equal(recordRow[21], '""', 'summary rows leave defect mode blank');
  const firstProcess = lines[2].split(',');
  assert.equal(firstProcess[0], '"Process"');
  assert.equal(firstProcess[6], '"Bearing Assy (FDB)"');
  assert.equal(firstProcess[7], '""');
  assert.equal(firstProcess[8], '1000');
  assert.equal(firstProcess[12], '1.00');
  assert.equal(firstProcess[21], '"Test"', 'process rows carry the defect mode');
  assert.equal(lines[3].split(',')[6], '"Fan Assembly"', 'process rows follow the line order');
  assert.equal(lines[4].split(',')[4], '"ME12"', 'the next record follows its own rows');
  assert.equal(lines[5].split(',')[6], '"Rotor Assembly"');
  assert.equal(buildProductionLedgerCsv([]).split('\n').length, 1, 'no groups gives only the header');
  const view = readFileSync(ROOT + '/Part3_ViewsA.html', 'utf8').replace(/\r\n/g, '\n');
  assert.match(view, /buildProductionLedgerCsv\(groupedRecords\)/, 'the export writes the visible grouped ledger');
  assert.match(view, /tr\('ui\.exportCsv'\)/, 'the export button label is translated');
});

check('the form chain check compares each input with the previous good output in line order', () => {
  const rows = [
    { station: 'Fan Assembly', input: 900, defectItems: [] },
    { station: 'Bearing Assy (FDB)', input: 1000, defectItems: [{ mode: 'A', falloutQty: 20, salvageQty: 5 }] }
  ];
  const bad = productionChainMismatches(rows);
  assert.equal(bad.length, 1, 'one mismatch between the two processes');
  assert.equal(bad[0].from, 'Bearing Assy (FDB)');
  assert.equal(bad[0].to, 'Fan Assembly');
  assert.equal(bad[0].expected, 985, 'good output is input minus net reject');
  assert.equal(bad[0].prevIndex, 1, 'the index still points at the stored row');
  assert.equal(bad[0].nextIndex, 0);
  assert.deepEqual(productionChainMismatches([rows[1], { ...rows[0], input: 985 }]), []);
  assert.deepEqual(
    productionChainMismatches([
      { station: 'Bearing Assy (FDB)', input: '', defectItems: [] },
      { station: 'Fan Assembly', input: 0, defectItems: [] }
    ]),
    [],
    'a process with no input yet is not a mismatch'
  );
  const customOrder = productionChainMismatches(
    [
      { station: 'Laser Marking', input: 50, defectItems: [] },
      { station: 'Bearing Assy (FDB)', input: 100, defectItems: [] }
    ],
    ['Bearing Assy (FDB)', 'Laser Marking']
  );
  assert.equal(customOrder.length, 1, 'master process order drives the chain check');
  assert.equal(customOrder[0].from, 'Bearing Assy (FDB)');
  assert.equal(customOrder[0].to, 'Laser Marking');
  const formSrc = readFileSync(ROOT + '/Part4_ViewsB.html', 'utf8').replace(/\r\n/g, '\n');
  assert.match(formSrc, /productionChainMismatches\(evaluated\.map/, 'the form runs the chain check');
  assert.match(formSrc, /setProcess\(m\.nextIndex, \{ input: String\(m\.expected\) \}\)/, 'the warning can prefill the next input');
  assert.match(formSrc, /tr\('production\.chainPrefill'/, 'the prefill button is translated');
});

check('a filtered ledger record says how many of its processes are shown', () => {
  const view = readFileSync(ROOT + '/Part3_ViewsA.html', 'utf8').replace(/\r\n/g, '\n');
  assert.match(view, /groupProductionRecords\(records, processOrder\)/, 'the badge counts every process of each record');
  assert.match(view, /rows\.length < totalCount/, 'a filtered group is marked partial');
  assert.match(
    view,
    /tr\('production\.processCountOf', \{ shown: rows\.length, total: totalCount \}\)/,
    'the row reads shown of total processes'
  );
  assert.match(view, /tr\('production\.processPartialHint'\)/, 'the partial badge has a translated tooltip');
});

console.log(`\nThroughput roll-up: ${passed} checks passed.`);
