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

const STATIONS = [
  'Bearing Assy (FDB)',
  'Rotor Assembly',
  'Pillow Stator Assy',
  'Fan Assembly',
  'Fan Test & Accessory',
  'Final Inspection (OQC)'
];

const { throughputRangeStations, rollUpThroughput } = new Function(
  'PRODUCTION_STATIONS',
  `${metricsSrc}
  ${dataSrc.slice(begin, end)}
  return { throughputRangeStations, rollUpThroughput };`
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
  close(groups[0].throughputFpy, 72, '90% x 80%');
  close(groups[0].throughputFy, 72, 'fy without salvage');
});

check('salvage lifts FY only, never FPY', () => {
  const records = [rec('X4151', 'Bearing Assy (FDB)', 100, 20, 10, 8)];
  const { groups } = rollUpThroughput(records, '', '');
  close(groups[0].throughputFpy, 80, 'fpy');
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
  assert.equal(groups[0].throughputFpy, 0);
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
  close(totals.throughputFpy, 98 * (1400 / 1500), 'totals fpy');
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
    'fpy',
    'fy',
    'uph',
    'eff',
    'partial',
    'missing',
    'drift',
    'total',
    'empty',
    'rangeLabel',
    'recordsTab',
    'outOfRange',
    'noData'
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
  assert.match(viewSrc, /function ThroughputView\(\{ records \}\)/, 'ThroughputView is defined');
  assert.match(viewSrc, /const \[tab, setTab\] = useState\('records'\)/, 'records stay the default tab');
  assert.match(viewSrc, /tr\('throughput\.tab'\)/, 'the tab label is translated');
  assert.match(viewSrc, /tr\('throughput\.recordsTab'\)/, 'the records tab label is translated');
  assert.match(viewSrc, /rollUpThroughput\(records, from, to\)/, 'the table is driven by the roll-up');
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
});

console.log(`\nThroughput roll-up: ${passed} checks passed.`);
