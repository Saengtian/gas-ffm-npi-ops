import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const part5Src = readFileSync(ROOT + '/Part5_Modules.html', 'utf8').replace(/\r\n/g, '\n');
const part2Src = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');
const part1Src = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found in source`);
  const end = src.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return src.slice(start, end + 2);
}

const api = new Function(
  [
    // The fiscal-year rule is the scorecard's; a fixed window proves the filter
    // without depending on today's date.
    "function isInKpiFiscalYear(iso) { return !!iso && iso >= '2026-04-01' && iso <= '2027-03-31'; }",
    extractFunction(part5Src, 'kpiInRange'),
    extractFunction(part5Src, 'kpiVariantKey'),
    extractFunction(part5Src, 'facaDefectBreakdown'),
    extractFunction(part5Src, 'facaExistingCases'),
    'return { facaDefectBreakdown, facaExistingCases };'
  ].join('\n')
)();

const { facaDefectBreakdown, facaExistingCases } = api;

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

const records = [
  {
    model: 'X3082', config: 'ME11', side: 'RHS', date: '2026-12-01',
    defectItems: [
      { mode: 'Solder bridge', falloutQty: 10, salvageQty: 2 },
      { mode: 'Void', falloutQty: 5, salvageQty: 0 }
    ]
  },
  {
    model: 'X3082', config: 'ME11', side: 'LHS', date: '2026-12-02',
    defectItems: [{ mode: 'Solder bridge', falloutQty: 4, salvageQty: 4 }]
  },
  {
    model: 'X4152', config: 'ME13', side: 'RHS', date: '2026-12-03',
    // Salvage above fallout: the FY value clamps at zero, like the Pareto.
    defectItems: [{ mode: 'Solder bridge', falloutQty: 7, salvageQty: 10 }]
  },
  {
    model: 'X4152', config: 'ME13', side: 'RHS', date: '2026-11-01',
    defectItems: [{ mode: 'Solder bridge', falloutQty: 100, salvageQty: 0 }]
  }
];

check('FPY breakdown sums fallout per product inside the range', () => {
  const rows = facaDefectBreakdown({
    records, claims: [], defectLabel: 'Solder bridge', kpiKey: 'fpy',
    cutoffIso: '2026-12-01', endIso: null, variantKey: null
  });
  assert.deepEqual(rows, [
    { model: 'X3082', qty: 14 },
    { model: 'X4152', qty: 7 }
  ]);
});

check('FY breakdown nets salvage (clamped) and drops zero-quantity products', () => {
  const rows = facaDefectBreakdown({
    records, claims: [], defectLabel: 'Solder bridge', kpiKey: 'fy',
    cutoffIso: '2026-12-01', endIso: null, variantKey: null
  });
  assert.deepEqual(rows, [{ model: 'X3082', qty: 8 }]);
});

check('a chosen variant scopes the breakdown to that line', () => {
  const rows = facaDefectBreakdown({
    records, claims: [], defectLabel: 'Solder bridge', kpiKey: 'fpy',
    cutoffIso: null, endIso: null, variantKey: 'X3082 · ME11 RHS'
  });
  assert.deepEqual(rows, [{ model: 'X3082', qty: 10 }]);
});

check('claims breakdown groups fiscal-year claims by product, category as fallback label', () => {
  const claims = [
    { model: 'X3082', issueItem: 'Solder bridge', issueCategory: 'Function', ngQty: 3, feedbackDate: '2026-12-05' },
    { model: 'X4152', issueItem: '', issueCategory: 'Solder bridge', ngQty: 0, feedbackDate: '2026-12-06' },
    { model: 'X4152', issueItem: 'Solder bridge', issueCategory: 'Function', ngQty: 2, feedbackDate: '2025-01-01' },
    { model: 'X9999', issueItem: 'Void', issueCategory: 'Function', ngQty: 9, feedbackDate: '2026-12-07' }
  ];
  const rows = facaDefectBreakdown({
    records: [], claims, defectLabel: 'Solder bridge', kpiKey: 'claims',
    cutoffIso: null, endIso: null, variantKey: null
  });
  // X4152 counts once with max(1, 0) = 1, and the out-of-fiscal-year claim is out.
  assert.deepEqual(rows, [
    { model: 'X3082', qty: 3 },
    { model: 'X4152', qty: 1 }
  ]);
});

check('existing cases match the defect exactly, newest first', () => {
  const cases = [
    { id: 'CF-26-01', facaNo: 'FACA-2601-01', model: 'X3082', issueItem: 'Solder bridge', feedbackDate: '2026-11-02' },
    { id: 'CF-26-02', facaNo: '', model: 'X4152', issueItem: 'Void', feedbackDate: '2026-12-01' },
    { id: 'CF-26-03', facaNo: 'FACA-2612-03', model: 'X4152', issueItem: 'Solder bridge', feedbackDate: '2026-12-10' },
    { id: 'CF-26-04', facaNo: '', model: 'X3082', issueItem: 'solder bridge', feedbackDate: '2026-12-12' }
  ];
  const rows = facaExistingCases(cases, 'Solder bridge');
  assert.deepEqual(rows.map((c) => c.id), ['CF-26-03', 'CF-26-01']);
});

check('the deep dive wires pareto clicks to the FACA modal', () => {
  assert.ok(part5Src.includes('function FacaDefectModal('), 'FACA modal component is missing');
  assert.ok(part5Src.includes('setFacaDefect(row.label)'), 'pareto rows do not open the FACA modal');
  assert.ok(part5Src.includes('if (!row.isOthers)'), 'the Others row is not excluded from FACA');
  assert.ok(part5Src.includes("kpiKey === 'claims'"), 'the claims tab is not FACA-enabled');
});

check('the feedback form accepts a prefill without becoming an edit', () => {
  assert.ok(part5Src.includes('prefill = null'), 'CustomerFeedbackModal has no prefill prop');
  assert.ok(part2Src.includes('handleOpenFeedbackPrefill'), 'App cannot open the form prefilled');
  assert.ok(part2Src.includes('prefill={feedbackPrefill}'), 'App does not pass the prefill to the form');
});

check('the defect dialog logs internal FACA only, with no per-row customer FACA', () => {
  const modal = part5Src.slice(part5Src.indexOf('function FacaDefectModal('), part5Src.indexOf('function ', part5Src.indexOf('function FacaDefectModal(') + 10));
  assert.ok(!modal.includes('handleLog('), 'the dialog still logs a customer FACA');
  assert.ok(!modal.includes("faca.logFor"), 'the dialog still renders a customer FACA button');
  assert.ok(modal.includes('handleLogInternal(row.model)'), 'the internal FACA row action is gone');
});

check('every FACA key exists in English, Thai and Japanese', () => {
  for (const key of ['faca.title', 'faca.perProduct', 'faca.qty', 'faca.existing', 'faca.noCases', 'faca.noBreakdown', 'faca.logFor']) {
    const count = part1Src.split(`'${key}':`).length - 1;
    assert.equal(count, 3, `${key} found ${count} times, expected 3 (en/th/ja)`);
  }
});

console.log(`\ntest-faca-defect-modal: ${passed} checks passed`);
