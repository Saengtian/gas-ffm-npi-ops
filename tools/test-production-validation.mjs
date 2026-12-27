import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Production record validation, import rules and load sanitising.
 *
 * The helpers in Part1_Data.html are plain functions, so the test evaluates
 * them with a stub translator. Every assertion on an issue message checks the
 * translation key and its parameters, not English copy, so a hard-coded
 * sentence fails this test.
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found`);
  const end = src.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return src.slice(start, end + 2);
}

function extractConst(src, name, endToken) {
  const start = src.indexOf(`const ${name} =`);
  assert.ok(start !== -1, `${name} not found`);
  const end = src.indexOf(endToken, start);
  assert.ok(end !== -1, `${name} has no closing token`);
  return src.slice(start, end + endToken.length);
}

function stubTranslate(key, params) {
  const pairs = Object.keys(params || {})
    .sort()
    .map((name) => `${name}=${params[name]}`);
  return pairs.length ? `[[${key}|${pairs.join(',')}]]` : `[[${key}]]`;
}

const harness = `
${extractConst(source, 'PRODUCTION_STATIONS', '];')}
${extractConst(source, 'DOWNTIME_CATEGORIES', '];')}
${extractConst(source, 'PRODUCTION_RECORD_ISSUES', '};')}
const todayIso = () => '2026-12-19';
${extractFunction(source, 'computeProductionMetrics')}
${extractFunction(source, 'parseIsoDate')}
${extractFunction(source, 'isoDateParts')}
${extractFunction(source, 'normalizeProductionDate')}
${extractFunction(source, 'createColumnFinder')}
${extractFunction(source, 'productionFieldValue')}
${extractFunction(source, 'productionDateValue')}
${extractFunction(source, 'productionLineKey')}
${extractFunction(source, 'productionProductKey')}
${extractFunction(source, 'productionRecordGoodUnits')}
${extractFunction(source, 'productionRecordIssues')}
${extractFunction(source, 'productionRecordBlockingIssues')}
${extractFunction(source, 'clampProductionDowntime')}
${extractFunction(source, 'sanitizeProductionRecords')}
${extractFunction(source, 'productionRecordImportPlan')}
${extractFunction(source, 'productionRecordAudit')}
${extractFunction(source, 'sumProductionMetrics')}
${extractFunction(source, 'csvText')}
${extractFunction(source, 'groupProductionRecords')}
${extractFunction(source, 'buildProductionLedgerCsv')}
${extractFunction(source, 'parseCsvText')}
return {
  PRODUCTION_STATIONS,
  PRODUCTION_RECORD_ISSUES,
  computeProductionMetrics,
  productionRecordIssues,
  productionRecordBlockingIssues,
  sanitizeProductionRecords,
  productionRecordImportPlan,
  parseCsvText,
  groupProductionRecords,
  buildProductionLedgerCsv
};
`;

const api = new Function('tr', harness)(stubTranslate);

// The real Thai table, so wording fixes are checked on what users actually read.
const tableSource = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');
const tableStart = tableSource.indexOf('const LANGUAGE_MESSAGES = {');
const tableEnd = tableSource.indexOf('\n};', tableStart);
assert.ok(tableStart !== -1 && tableEnd !== -1, 'LANGUAGE_MESSAGES table not found');
const LANGUAGE_MESSAGES = new Function(
  `return ${tableSource.slice(tableStart + 'const LANGUAGE_MESSAGES = '.length, tableEnd + 2)}`
)();

function translateFrom(language, key, params) {
  const template = (LANGUAGE_MESSAGES[language] || {})[key] || key;
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    params && name in params ? String(params[name]) : match
  );
}

const thaiTranslate = (key, params) => translateFrom('th', key, params);
const japaneseTranslate = (key, params) => translateFrom('ja', key, params);
const englishTranslate = (key, params) => translateFrom('en', key, params);

function makeDropApi(translate) {
  return new Function(
    'tr',
    `${extractConst(source, 'STATION_MESSAGE_KEYS', '};')}
${extractFunction(source, 'stationLabel')}
${extractFunction(source, 'parseIsoDate')}
${extractFunction(source, 'isoDateParts')}
${extractFunction(source, 'formatMonthDay')}
${extractFunction(source, 'productionDropReport')}
${extractFunction(source, 'productionDropRowLines')}
${extractFunction(source, 'productionDropMessage')}
return { productionDropReport, productionDropMessage };`
  )(translate);
}

const dropApi = makeDropApi(thaiTranslate);
const jaDropApi = makeDropApi(japaneseTranslate);

let passed = 0;
let failed = 0;
function check(label, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS ${label}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL ${label}: ${error.message}`);
    process.exitCode = 1;
  }
}

const baseRecord = (overrides = {}) => ({
  id: 'REC-1',
  model: 'X4151',
  phase: 'EVT',
  config: 'ME11',
  side: 'RHS',
  station: 'Fan Assembly',
  date: '2026-11-20',
  input: 100,
  plannedTimeHr: 4,
  defectItems: [],
  downtimeEvents: [],
  ...overrides
});

const importHeaders = [
  'Model', 'Date', 'Phase', 'Config', 'Side', 'Station',
  'Input', 'PlannedHr', 'Fallout', 'Salvage', 'DefectMode'
];

const importRow = (overrides = {}) => ({
  Model: 'X4151',
  Date: '2026-11-20',
  Phase: 'EVT',
  Config: 'ME11',
  Side: 'RHS',
  Station: 'Fan Assembly',
  Input: '100',
  PlannedHr: '4',
  Fallout: '0',
  Salvage: '0',
  DefectMode: '',
  ...overrides
});

// ---------------------------------------------------------------------------
// productionRecordIssues
// ---------------------------------------------------------------------------

check('a valid production record has no issues', () => {
  assert.deepEqual(api.productionRecordIssues(baseRecord()), []);
  assert.deepEqual(api.productionRecordBlockingIssues(baseRecord()), []);
});

check('non-object records are refused through the translation stub', () => {
  for (const bad of [null, 42]) {
    const issues = api.productionRecordIssues(bad);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].field, 'record');
    assert.equal(issues[0].code, api.PRODUCTION_RECORD_ISSUES.NOT_A_RECORD);
    assert.equal(issues[0].severity, 'block');
    assert.equal(issues[0].message, '[[production.issue.notRecord]]');
  }
});

check('a missing or impossible date is a blocking translated issue', () => {
  const missing = api.productionRecordIssues(baseRecord({ date: '' }));
  assert.equal(missing.length, 1);
  assert.equal(missing[0].field, 'date');
  assert.equal(missing[0].code, api.PRODUCTION_RECORD_ISSUES.DATE_MISSING);
  assert.equal(missing[0].severity, 'block');
  assert.equal(missing[0].message, '[[production.issue.dateMissing]]');

  const impossible = api.productionRecordIssues(baseRecord({ date: '2026-02-30' }));
  assert.equal(impossible.length, 1);
  assert.equal(impossible[0].code, api.PRODUCTION_RECORD_ISSUES.DATE_MISSING);
});

check('input quantity must be above zero', () => {
  for (const input of [0, -5, '']) {
    const issues = api.productionRecordIssues(baseRecord({ input }));
    assert.equal(issues.length, 1);
    assert.equal(issues[0].field, 'input');
    assert.equal(issues[0].code, api.PRODUCTION_RECORD_ISSUES.INPUT_NOT_POSITIVE);
    assert.equal(issues[0].severity, 'block');
    assert.equal(issues[0].message, '[[production.issue.inputNotPositive]]');
  }
});

check('planned time must be greater than zero', () => {
  for (const plannedTimeHr of [0, -1, '']) {
    const issues = api.productionRecordIssues(baseRecord({ plannedTimeHr }));
    assert.equal(issues.length, 1);
    assert.equal(issues[0].field, 'plannedTimeHr');
    assert.equal(issues[0].code, api.PRODUCTION_RECORD_ISSUES.PLANNED_HOURS_MISSING);
    assert.equal(issues[0].severity, 'block');
    assert.equal(issues[0].message, '[[production.issue.plannedHoursMissing]]');
  }
});

check('claimed good units cannot be negative or exceed input', () => {
  const negative = api.productionRecordIssues(baseRecord({ goodQty: -2 }));
  assert.equal(negative.length, 1);
  assert.equal(negative[0].field, 'good');
  assert.equal(negative[0].code, api.PRODUCTION_RECORD_ISSUES.GOOD_NEGATIVE);
  assert.equal(negative[0].message, '[[production.issue.goodNegative|good=-2]]');

  for (const field of ['goodQty', 'goodUnits', 'good', 'finalGood']) {
    const tooHigh = api.productionRecordIssues(baseRecord({ [field]: 120 }));
    assert.equal(tooHigh.length, 1);
    assert.equal(tooHigh[0].field, 'good');
    assert.equal(tooHigh[0].code, api.PRODUCTION_RECORD_ISSUES.GOOD_EXCEEDS_INPUT);
    assert.equal(tooHigh[0].message, '[[production.issue.goodExceedsInput|good=120,input=100]]');
  }
  assert.deepEqual(api.productionRecordIssues(baseRecord({ goodQty: 100 })), []);
});

check('derived rejects above input are refused through the translated message', () => {
  const issues = api.productionRecordIssues(baseRecord({
    input: 10,
    defectItems: [{ id: 'd1', mode: 'Scratch', falloutQty: 12, salvageQty: 0 }]
  }));
  assert.equal(issues.length, 1);
  assert.equal(issues[0].field, 'defectItems');
  assert.equal(issues[0].code, api.PRODUCTION_RECORD_ISSUES.GOOD_EXCEEDS_INPUT);
  assert.equal(issues[0].message, '[[production.issue.rejectsExceedInput|input=10,rejects=12]]');

  const ok = api.productionRecordIssues(baseRecord({
    input: 10,
    defectItems: [{ id: 'd1', mode: 'Scratch', falloutQty: 10, salvageQty: 3 }]
  }));
  assert.deepEqual(ok, []);
});

check('negative downtime is a clamp issue with singular and plural messages', () => {
  const one = api.productionRecordIssues(baseRecord({
    downtimeEvents: [{ id: 'dt1', category: 'Other', reason: 'stop', durationMin: -5 }]
  }));
  assert.equal(one.length, 1);
  assert.equal(one[0].field, 'downtimeEvents');
  assert.equal(one[0].code, api.PRODUCTION_RECORD_ISSUES.DOWNTIME_NEGATIVE);
  assert.equal(one[0].severity, 'clamp');
  assert.equal(one[0].message, '[[production.issue.downtimeNegativeOne|count=1,worst=-5]]');
  assert.deepEqual(api.productionRecordBlockingIssues(baseRecord({
    downtimeEvents: [{ id: 'dt1', category: 'Other', reason: 'stop', durationMin: -5 }]
  })), []);

  const many = api.productionRecordIssues(baseRecord({
    downtimeEvents: [
      { id: 'dt1', category: 'Other', reason: 'a', durationMin: -5 },
      { id: 'dt2', category: 'Other', reason: 'b', durationMin: -2 }
    ]
  }));
  assert.equal(many.length, 1);
  assert.equal(many[0].severity, 'clamp');
  assert.equal(many[0].message, '[[production.issue.downtimeNegativeMany|count=2,worst=-5]]');

  const legacy = api.productionRecordIssues(baseRecord({ downtimeHr: -1, downtimeEvents: [] }));
  assert.equal(legacy.length, 1);
  assert.equal(legacy[0].code, api.PRODUCTION_RECORD_ISSUES.DOWNTIME_NEGATIVE);
  assert.equal(legacy[0].severity, 'clamp');
  assert.equal(legacy[0].message, '[[production.issue.downtimeNegativeLegacy]]');
});

check('blocking issues keep blocks and drop clamp repairs', () => {
  const issues = api.productionRecordBlockingIssues(baseRecord({
    input: 0,
    downtimeEvents: [{ id: 'dt1', category: 'Other', reason: 'stop', durationMin: -1 }]
  }));
  assert.equal(issues.length, 1);
  assert.equal(issues[0].code, api.PRODUCTION_RECORD_ISSUES.INPUT_NOT_POSITIVE);
});

check('duplicate lines are refused and identity ignores case and the edited row id', () => {
  const rec = baseRecord({ id: 'REC-1' });
  const peer = baseRecord({
    id: 'REC-2',
    model: ' x4151 ',
    phase: 'evt',
    config: 'me11',
    side: 'rhs',
    date: '2026/11/20'
  });
  const duplicate = api.productionRecordIssues(rec, [peer]);
  assert.equal(duplicate.length, 1);
  assert.equal(duplicate[0].field, 'date');
  assert.equal(duplicate[0].code, api.PRODUCTION_RECORD_ISSUES.DUPLICATE_LINE);
  assert.equal(duplicate[0].severity, 'block');
  assert.equal(duplicate[0].message, '[[production.issue.duplicateLine]]');

  assert.deepEqual(api.productionRecordIssues(rec, [peer], 'REC-2'), []);
  assert.deepEqual(api.productionRecordIssues(rec, [baseRecord({ id: 'REC-1' })]), []);
  assert.deepEqual(api.productionRecordIssues(rec, [baseRecord({ id: 'REC-2', station: 'Rotor Assembly' })]), []);
  assert.deepEqual(api.productionRecordIssues(rec, [baseRecord({ id: 'REC-2', phase: 'DVT' })]), []);
});

// ---------------------------------------------------------------------------
// productionRecordImportPlan
// ---------------------------------------------------------------------------

check('import refuses a file that lacks required columns', () => {
  const plan = api.productionRecordImportPlan(
    ['Model', 'Date'],
    [{ Model: 'X4151', Date: '2026-11-20' }],
    { existing: [] }
  );
  assert.deepEqual(plan.missing, ['Input', 'Planned (h)']);
  assert.deepEqual(plan.accepted, []);
  assert.deepEqual(plan.rejected, []);
  assert.equal(plan.rows, 1);
});

check('import of an empty row list returns an empty plan', () => {
  const plan = api.productionRecordImportPlan(importHeaders, [], { existing: [] });
  assert.deepEqual(plan.missing, []);
  assert.deepEqual(plan.accepted, []);
  assert.deepEqual(plan.rejected, []);
  assert.equal(plan.rows, 0);
});

check('import maps a valid row with normalized fields and parsed numbers', () => {
  const plan = api.productionRecordImportPlan(importHeaders, [importRow({
    Model: ' x4152 ',
    Date: '2026/11/20',
    Phase: 'evt',
    Config: ' me12 ',
    Side: 'lhs',
    Station: 'Fan Assembly',
    Input: '1,200 pcs',
    PlannedHr: '8.5',
    Fallout: '12',
    Salvage: '3',
    DefectMode: 'Scratch'
  })], { existing: [] });

  assert.deepEqual(plan.missing, []);
  assert.equal(plan.rejected.length, 0);
  assert.equal(plan.rows, 1);
  assert.equal(plan.accepted.length, 1);
  const rec = plan.accepted[0];
  assert.match(rec.id, /^REC-IMP-\d+-\d+$/);
  assert.equal(rec.model, 'X4152');
  assert.equal(rec.date, '2026-11-20');
  assert.equal(rec.phase, 'EVT');
  assert.equal(rec.config, 'ME12');
  assert.equal(rec.side, 'LHS');
  assert.equal(rec.station, 'Fan Assembly');
  assert.equal(rec.input, 1200);
  assert.equal(rec.plannedTimeHr, 8.5);
  assert.equal(rec.defectItems.length, 1);
  assert.equal(rec.defectItems[0].mode, 'Scratch');
  assert.equal(rec.defectItems[0].falloutQty, 12);
  assert.equal(rec.defectItems[0].salvageQty, 3);
  assert.deepEqual(rec.downtimeEvents, []);
});

check('import defaults omitted optional fields like the form does', () => {
  const plan = api.productionRecordImportPlan(
    ['Model', 'Date', 'Input', 'Planned'],
    [{ Model: 'X4152', Date: '2026-11-21', Input: '50', Planned: '2' }],
    { existing: [] }
  );
  assert.deepEqual(plan.missing, []);
  assert.equal(plan.accepted.length, 1);
  const rec = plan.accepted[0];
  assert.equal(rec.phase, 'EVT');
  assert.equal(rec.config, 'ME11');
  assert.equal(rec.side, 'RHS');
  assert.equal(rec.station, api.PRODUCTION_STATIONS[3]);
  assert.equal(rec.familyGroup, 'MB14"');
  assert.deepEqual(rec.defectItems, []);
  assert.deepEqual(rec.downtimeEvents, []);
});

check('import rejects invalid rows with file line numbers and translated reasons', () => {
  const rows = [
    importRow({ Station: 'Rotor Assembly' }),
    importRow({ Station: 'Pillow Stator Assy', Date: '2026-02-30' }),
    importRow({ Station: 'Bearing Assy (FDB)', Input: '0' }),
    importRow({ Station: 'Fan Test & Accessory', PlannedHr: '0' }),
    importRow({ Station: 'Final Inspection (OQC)', Input: '10', Fallout: '12', Salvage: '0' })
  ];
  const plan = api.productionRecordImportPlan(importHeaders, rows, { existing: [] });

  assert.equal(plan.accepted.length, 1);
  assert.equal(plan.rejected.length, 4);
  assert.deepEqual(plan.rejected.map((r) => r.lineNumber), [3, 4, 5, 6]);
  assert.equal(plan.rejected[0].issues[0].code, api.PRODUCTION_RECORD_ISSUES.DATE_MISSING);
  assert.equal(plan.rejected[0].reason, '[[production.issue.dateMissing]]');
  assert.equal(plan.rejected[1].issues[0].code, api.PRODUCTION_RECORD_ISSUES.INPUT_NOT_POSITIVE);
  assert.equal(plan.rejected[1].reason, '[[production.issue.inputNotPositive]]');
  assert.equal(plan.rejected[2].issues[0].code, api.PRODUCTION_RECORD_ISSUES.PLANNED_HOURS_MISSING);
  assert.equal(plan.rejected[2].reason, '[[production.issue.plannedHoursMissing]]');
  assert.equal(plan.rejected[3].issues[0].code, api.PRODUCTION_RECORD_ISSUES.GOOD_EXCEEDS_INPUT);
  assert.equal(plan.rejected[3].reason, '[[production.issue.rejectsExceedInput|input=10,rejects=12]]');
});

check('import refuses duplicate lines against existing records and earlier file rows', () => {
  const existing = [baseRecord({ id: 'REC-EXIST', phase: 'EVT', station: 'Fan Assembly' })];
  const rows = [
    importRow({ Phase: 'EVT', Station: 'Fan Assembly' }),
    importRow({ Phase: 'DVT', Station: 'Fan Assembly' }),
    importRow({ Phase: 'DVT', Station: 'Fan Assembly' }),
    importRow({ Phase: 'DVT', Station: 'Rotor Assembly' })
  ];
  const plan = api.productionRecordImportPlan(importHeaders, rows, { existing });

  assert.equal(plan.accepted.length, 2);
  assert.equal(plan.rejected.length, 2);
  assert.deepEqual(plan.rejected.map((r) => r.lineNumber), [2, 4]);
  assert.ok(plan.rejected.every((r) => r.issues.some((i) => i.code === api.PRODUCTION_RECORD_ISSUES.DUPLICATE_LINE)));
  assert.ok(plan.rejected.every((r) => r.reason.includes('[[production.issue.duplicateLine]]')));
  assert.deepEqual(plan.accepted.map((r) => r.phase), ['DVT', 'DVT']);
  assert.deepEqual(plan.accepted.map((r) => r.station), ['Fan Assembly', 'Rotor Assembly']);
});

check('re-importing the ledger CSV skips Record rows and keeps every Process row', () => {
  const records = [
    baseRecord({
      id: 'REC-A',
      station: 'Fan Assembly',
      input: 100,
      plannedTimeHr: 4,
      defectItems: [
        { id: 'd1', mode: 'Scratch', falloutQty: 6, salvageQty: 1 },
        { id: 'd2', mode: 'Void', falloutQty: 2, salvageQty: 0 }
      ],
      downtimeEvents: [
        { id: 't1', category: 'Equipment / Machine', reason: 'Fixture stop', durationMin: 12 },
        { id: 't2', category: 'Other', reason: 'Wait material', durationMin: 8 }
      ]
    }),
    baseRecord({
      id: 'REC-B',
      station: 'Bearing Assy (FDB)',
      input: 100,
      plannedTimeHr: 4,
      defectItems: [],
      downtimeEvents: []
    }),
    baseRecord({
      id: 'REC-C',
      station: 'Rotor Assembly',
      date: '2026-11-21',
      input: 50,
      plannedTimeHr: 2,
      defectItems: [{ id: 'd3', mode: 'Burr', falloutQty: 5, salvageQty: 0 }],
      downtimeHr: 0.5,
      downtimeEvents: []
    })
  ];
  const csv = api.buildProductionLedgerCsv(api.groupProductionRecords(records));
  const { headers, rows } = api.parseCsvText(csv);
  assert.ok(headers.includes('DefectMode'));
  assert.ok(headers.includes('DowntimeCategory'));
  assert.ok(headers.includes('DowntimeReason'));
  const manual = rows.find((row) => row.RowType === 'Process' && row.Process === 'Fan Assembly');
  assert.equal(manual.DefectMode, 'Scratch; Void');
  assert.equal(manual.DowntimeCategory, 'Equipment / Machine; Other');
  assert.equal(manual.DowntimeReason, 'Fixture stop; Wait material');

  const plan = api.productionRecordImportPlan(headers, rows, { existing: [] });
  assert.deepEqual(plan.missing, []);
  assert.equal(plan.rows, 3, 'only the three process rows count');
  assert.equal(plan.accepted.length, 3);
  assert.equal(plan.rejected.length, 0, 'no process row is refused as a duplicate of a summary row');
  assert.deepEqual(
    plan.accepted.map((r) => r.station).sort(),
    ['Bearing Assy (FDB)', 'Fan Assembly', 'Rotor Assembly']
  );

  const fan = plan.accepted.find((r) => r.station === 'Fan Assembly');
  assert.deepEqual(
    fan.defectItems.map((d) => ({ mode: d.mode, falloutQty: d.falloutQty, salvageQty: d.salvageQty })),
    [
      { mode: 'Scratch', falloutQty: 6, salvageQty: 1 },
      { mode: 'Void', falloutQty: 2, salvageQty: 0 }
    ]
  );
  assert.deepEqual(
    fan.downtimeEvents.map((e) => ({ category: e.category, reason: e.reason, durationMin: e.durationMin })),
    [
      { category: 'Equipment / Machine', reason: 'Fixture stop', durationMin: 12 },
      { category: 'Other', reason: 'Wait material', durationMin: 8 }
    ]
  );
  assert.equal(api.computeProductionMetrics(fan).downtimeHr, 20 / 60);

  const bearing = plan.accepted.find((r) => r.station === 'Bearing Assy (FDB)');
  assert.deepEqual(bearing.defectItems, []);
  assert.deepEqual(bearing.downtimeEvents, []);

  const rotor = plan.accepted.find((r) => r.station === 'Rotor Assembly');
  assert.equal(rotor.defectItems[0].mode, 'Burr');
  assert.equal(rotor.downtimeHr, 0.5);
  assert.equal(api.computeProductionMetrics(rotor).downtimeHr, 0.5);
});

check('defect mode never maps to the Model column', () => {
  const plan = api.productionRecordImportPlan(
    ['Model', 'Date', 'Station', 'Input', 'PlannedHours', 'Fallout', 'Salvage'],
    [{
      Model: 'X4151',
      Date: '2026-11-20',
      Station: 'Fan Assembly',
      Input: '100',
      PlannedHours: '4',
      Fallout: '5',
      Salvage: '0'
    }],
    { existing: [] }
  );
  assert.equal(plan.columns.defect, null);
  assert.equal(plan.accepted.length, 1);
  assert.equal(plan.accepted[0].defectItems[0].mode, 'Imported fallout');
  assert.notEqual(plan.accepted[0].defectItems[0].mode, 'X4151');

  const withMode = api.productionRecordImportPlan(
    ['Product', 'Model', 'Date', 'Station', 'Input', 'PlannedHours', 'Fallout', 'Mode'],
    [{
      Product: 'X4151',
      Model: 'ModelName',
      Date: '2026-11-20',
      Station: 'Fan Assembly',
      Input: '100',
      PlannedHours: '4',
      Fallout: '5',
      Mode: 'Scratch'
    }],
    { existing: [] }
  );
  assert.equal(withMode.columns.defect, 'Mode');
  assert.equal(withMode.accepted[0].defectItems[0].mode, 'Scratch');
});

check('import maps hand-made defect and downtime columns', () => {
  const headers = [
    'Model', 'Date', 'Station', 'Input', 'PlannedHours', 'Fallout', 'Salvage',
    'DefectMode', 'DowntimeHours', 'DowntimeCategory', 'DowntimeReason'
  ];
  const plan = api.productionRecordImportPlan(headers, [{
    Model: 'X4151',
    Date: '2026-11-20',
    Station: 'Fan Assembly',
    Input: '100',
    PlannedHours: '4',
    Fallout: '7',
    Salvage: '2',
    DefectMode: 'Void',
    DowntimeHours: '0.5',
    DowntimeCategory: 'Tester / Calibration',
    DowntimeReason: 'Probe swap'
  }], { existing: [] });
  assert.equal(plan.accepted.length, 1);
  const rec = plan.accepted[0];
  assert.equal(rec.defectItems.length, 1);
  assert.equal(rec.defectItems[0].mode, 'Void');
  assert.equal(rec.defectItems[0].falloutQty, 7);
  assert.equal(rec.defectItems[0].salvageQty, 2);
  assert.equal(rec.downtimeEvents.length, 1);
  assert.equal(rec.downtimeEvents[0].category, 'Tester / Calibration');
  assert.equal(rec.downtimeEvents[0].reason, 'Probe swap');
  assert.equal(rec.downtimeEvents[0].durationMin, 30);
  assert.equal(api.computeProductionMetrics(rec).downtimeHr, 0.5);

  const legacy = api.productionRecordImportPlan(
    ['Model', 'Date', 'Station', 'Input', 'PlannedHr', 'Fallout', 'Salvage', 'DowntimeHr'],
    [{
      Model: 'X4151',
      Date: '2026-11-20',
      Station: 'Fan Assembly',
      Input: '100',
      PlannedHr: '4',
      Fallout: '0',
      Salvage: '0',
      DowntimeHr: '0.25'
    }],
    { existing: [] }
  );
  assert.equal(legacy.accepted[0].downtimeHr, 0.25);
  assert.equal(api.computeProductionMetrics(legacy.accepted[0]).downtimeHr, 0.25);
});

// ---------------------------------------------------------------------------
// sanitizeProductionRecords
// ---------------------------------------------------------------------------

check('sanitize keeps valid records in order and handles an empty list', () => {
  assert.deepEqual(api.sanitizeProductionRecords([]), { records: [], dropped: [], repaired: 0 });
  assert.deepEqual(api.sanitizeProductionRecords(null), { records: [], dropped: [], repaired: 0 });

  const a = baseRecord({ id: 'REC-A' });
  const b = baseRecord({ id: 'REC-B', station: 'Rotor Assembly', input: 80 });
  const cleaned = api.sanitizeProductionRecords([a, b]);
  assert.deepEqual(cleaned.records.map((r) => r.id), ['REC-A', 'REC-B']);
  assert.equal(cleaned.records[0], a);
  assert.equal(cleaned.records[1], b);
  assert.deepEqual(cleaned.dropped, []);
  assert.equal(cleaned.repaired, 0);
});

check('sanitize drops blocking rows and later duplicates with translated issues', () => {
  const valid = baseRecord({ id: 'REC-A' });
  const duplicate = baseRecord({ id: 'REC-B', model: 'x4151', phase: 'evt', config: 'me11', side: 'rhs' });
  const badDate = baseRecord({ id: 'REC-C', station: 'Rotor Assembly', date: '2026-02-30' });
  const zeroInput = baseRecord({ id: 'REC-D', station: 'Pillow Stator Assy', input: 0 });
  const cleaned = api.sanitizeProductionRecords([valid, duplicate, badDate, zeroInput]);

  assert.deepEqual(cleaned.records.map((r) => r.id), ['REC-A']);
  assert.deepEqual(cleaned.dropped.map((d) => d.index), [1, 2, 3]);
  assert.equal(cleaned.dropped[0].record.id, 'REC-B');
  assert.equal(cleaned.dropped[0].issues[0].code, api.PRODUCTION_RECORD_ISSUES.DUPLICATE_LINE);
  assert.equal(cleaned.dropped[0].issues[0].message, '[[production.issue.duplicateLine]]');
  assert.equal(cleaned.dropped[1].record.id, 'REC-C');
  assert.equal(cleaned.dropped[1].issues[0].code, api.PRODUCTION_RECORD_ISSUES.DATE_MISSING);
  assert.equal(cleaned.dropped[1].issues[0].message, '[[production.issue.dateMissing]]');
  assert.equal(cleaned.dropped[2].record.id, 'REC-D');
  assert.equal(cleaned.dropped[2].issues[0].code, api.PRODUCTION_RECORD_ISSUES.INPUT_NOT_POSITIVE);
  assert.equal(cleaned.dropped[2].issues[0].message, '[[production.issue.inputNotPositive]]');
  assert.equal(cleaned.repaired, 0);
});

check('sanitize clamps negative downtime instead of dropping the record', () => {
  const events = baseRecord({
    id: 'REC-E',
    downtimeEvents: [
      { id: 'dt1', category: 'Other', reason: 'stop', durationMin: -15 },
      { id: 'dt2', category: 'Other', reason: 'run', durationMin: 20 }
    ]
  });
  const legacy = baseRecord({
    id: 'REC-F',
    station: 'Rotor Assembly',
    downtimeHr: -2,
    downtimeEvents: []
  });
  const blocked = baseRecord({
    id: 'REC-G',
    station: 'Pillow Stator Assy',
    input: 0,
    downtimeEvents: [{ id: 'dt3', category: 'Other', reason: 'stop', durationMin: -5 }]
  });
  const cleaned = api.sanitizeProductionRecords([events, legacy, blocked]);

  assert.equal(cleaned.repaired, 2);
  assert.deepEqual(cleaned.records.map((r) => r.id), ['REC-E', 'REC-F']);
  assert.equal(cleaned.records[0].downtimeEvents[0].durationMin, 0);
  assert.equal(cleaned.records[0].downtimeEvents[1].durationMin, 20);
  assert.equal(cleaned.records[1].downtimeHr, 0);
  assert.equal(events.downtimeEvents[0].durationMin, -15);
  assert.equal(cleaned.dropped.length, 1);
  assert.equal(cleaned.dropped[0].record.id, 'REC-G');
  assert.equal(cleaned.dropped[0].issues[0].code, api.PRODUCTION_RECORD_ISSUES.INPUT_NOT_POSITIVE);
});


// ---------------------------------------------------------------------------
// Thai production wording
// ---------------------------------------------------------------------------

check('Thai production issue copy names this date and the yield rate', () => {
  const dateText = LANGUAGE_MESSAGES.th['production.issue.dateMissing'];
  assert.ok(dateText.includes('อ้างอิงจากวันที่นี้'), dateText);
  assert.ok(!dateText.includes('อ้างอิงจากวันนี้'), dateText);
  const inputText = LANGUAGE_MESSAGES.th['production.issue.inputNotPositive'];
  assert.ok(inputText.includes('อัตราผลได้'), inputText);
  assert.ok(!inputText.includes('อัตราผลตอบแทน'), inputText);
});

check('Thai partial import toast names the file without a second จาก', () => {
  const text = thaiTranslate('production.toastImportedPartial', {
    accepted: 1,
    total: 2,
    file: 'partial-th.csv'
  });
  assert.equal(text, 'นำเข้า 1 จาก 2 แถวใน partial-th.csv');
  assert.equal((text.match(/จาก/g) || []).length, 1);
});

check('Thai drop message joins count and place without แถวการผลิต', () => {
  const report = [{
    lineNumber: 3,
    dateText: '20/11',
    line: 'X4151 EVT',
    station: 'Fan Assembly',
    reason: thaiTranslate('production.issue.inputNotPositive')
  }];
  const inFile = dropApi.productionDropMessage(report, 4, 'ใน partial-th.csv');
  assert.equal(
    inFile.split('\n')[0],
    'ปฏิเสธ 1 แถวใน partial-th.csv — ไม่นำไปคำนวณ KPI ใดๆ:'
  );
  assert.ok(!inFile.includes('แถวการผลิต'), inFile);
  assert.equal(
    inFile.split('\n')[1],
    'แถว 3 · 20/11 · X4151 EVT · ประกอบพัดลม: ' + report[0].reason
  );

  const onLoad = dropApi.productionDropMessage(report);
  assert.equal(onLoad.split('\n')[0], 'ปฏิเสธ 1 แถวเมื่อโหลด — ไม่นำไปคำนวณ KPI ใดๆ:');

  const many = dropApi.productionDropMessage(
    [report[0], { ...report[0], lineNumber: 4 }],
    4,
    'ใน partial-th.csv'
  );
  assert.equal(many.split('\n')[0], 'ปฏิเสธ 2 แถวใน partial-th.csv — ไม่นำไปคำนวณ KPI ใดๆ:');
});


// ---------------------------------------------------------------------------
// Japanese production wording
// ---------------------------------------------------------------------------

check('Japanese duplicate warning uses the 側 field label, not 側面', () => {
  const text = LANGUAGE_MESSAGES.ja['production.issue.duplicateLine'];
  assert.ok(text.includes('構成・側の'), text);
  assert.ok(!text.includes('側面'), text);
});

check('Japanese drop message has no extra で after 内', () => {
  const report = {
    lineNumber: 3,
    dateText: '11/20',
    line: 'X4152 EVT',
    station: 'Fan Assembly',
    reason: japaneseTranslate('production.issue.duplicateLine')
  };
  const inFile = jaDropApi.productionDropMessage(
    [report],
    4,
    japaneseTranslate('production.dropInFile', { file: 'partial-th.csv' })
  );
  const head = inFile.split('\n')[0];
  assert.equal(head, 'partial-th.csv 内、生産行 1 件を拒否しました。すべての KPI から除外します:');
  assert.ok(!/内\s*で/.test(head), head);
  assert.equal(
    inFile.split('\n')[1],
    '行 3 · 11/20 · X4152 EVT · ファン組立: ' + report.reason
  );

  const onLoad = jaDropApi.productionDropMessage([report]);
  assert.equal(onLoad.split('\n')[0], '読み込み時、生産行 1 件を拒否しました。すべての KPI から除外します:');
});

check('drop report translates known station names and reasons in every language', () => {
  const dropped = [{
    record: {
      id: 'REC-X',
      model: 'X4152',
      config: 'ME11',
      side: 'RHS',
      station: 'Fan Assembly',
      date: '2026-11-20'
    },
    issues: [{
      code: 'INPUT_NOT_POSITIVE',
      key: 'production.issue.inputNotPositive',
      params: null,
      message: 'bad'
    }]
  }];
  // One report built in Thai, then rendered through each translator: a visible
  // toast must follow a language switch without rebuilding the report.
  const [entry] = dropApi.productionDropReport(dropped);
  assert.equal(entry.station, 'Fan Assembly', 'the report keeps the raw stored station');
  assert.deepEqual(entry.reasonKeys, [{ key: 'production.issue.inputNotPositive', params: null }]);
  for (const [language, translate, expectedStation] of [
    ['en', englishTranslate, 'Fan Assembly'],
    ['th', thaiTranslate, LANGUAGE_MESSAGES.th['station.fan']],
    ['ja', japaneseTranslate, 'ファン組立']
  ]) {
    const message = dropApi.productionDropMessage(
      [entry],
      4,
      translate('production.dropInFile', { file: 'partial-th.csv' }),
      translate
    );
    assert.ok(message.includes(expectedStation), `${language} station: ${message}`);
    assert.ok(message.includes(translate('production.issue.inputNotPositive')), `${language} reason: ${message}`);
  }
  const [unknown] = jaDropApi.productionDropReport([
    { record: { station: 'Station Z', date: '2026-11-20' }, issues: [] }
  ]);
  assert.equal(unknown.station, 'Station Z', 'unknown station stays as stored');
  const missing = jaDropApi.productionDropMessage(jaDropApi.productionDropReport([
    { record: { date: '2026-11-20' }, issues: [] }
  ]));
  assert.ok(missing.includes(LANGUAGE_MESSAGES.ja['production.dropNoStation']), missing);
});

console.log('');
console.log(`Production validation: ${passed} checks passed${failed ? `, ${failed} failed` : ''}.`);
