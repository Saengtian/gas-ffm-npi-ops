/**
 * Tests for the Master Specifications CSV/Excel importer.
 *
 * Part1_Data.html is the source of truth for the pure import helpers, but it is
 * an Apps Script HTML file with JSX in it. We compile just that script block
 * with esbuild (the same dependency tools/build.mjs uses) and evaluate it in
 * Node so the tests run against the real functions, not a copy.
 */
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ESBUILD_LOCAL = join(ROOT, 'node_modules', 'esbuild', 'lib', 'main.js');
const ESBUILD_FALLBACK = 'D:/@DEV Projects/GAS_FFMEC_FB/node_modules/esbuild/lib/main.js';
const esbuildPath = existsSync(ESBUILD_LOCAL) ? ESBUILD_LOCAL : ESBUILD_FALLBACK;
const esbuild = await import(pathToFileURL(esbuildPath).href);

const html = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8');
const body = html.match(/<script[^>]*>([\s\S]*)<\/script>/)[1];
const { code } = esbuild.transformSync(body, { loader: 'jsx', format: 'cjs', target: 'es2019' });
const moduleObj = { exports: {} };
new Function(
  'module',
  'exports',
  code +
    // Guarded so each task can run RED→GREEN before the next task's helper exists.
    '\nObject.assign(module.exports, {' +
    'parseCsvText: typeof parseCsvText !== "undefined" ? parseCsvText : undefined,' +
    'parseMasterSpecImportRows: typeof parseMasterSpecImportRows !== "undefined" ? parseMasterSpecImportRows : undefined,' +
    'planMasterSpecImport: typeof planMasterSpecImport !== "undefined" ? planMasterSpecImport : undefined,' +
    'applyMasterSpecImportDraft: typeof applyMasterSpecImportDraft !== "undefined" ? applyMasterSpecImportDraft : undefined,' +
    'INITIAL_MASTER_SPECS: typeof INITIAL_MASTER_SPECS !== "undefined" ? INITIAL_MASTER_SPECS : undefined,' +
    'getSpecRevisions: typeof getSpecRevisions !== "undefined" ? getSpecRevisions : undefined,' +
    'describeSpecLimits: typeof describeSpecLimits !== "undefined" ? describeSpecLimits : undefined' +
    '});'
)(moduleObj, moduleObj.exports);
const {
  parseCsvText,
  parseMasterSpecImportRows,
  planMasterSpecImport,
  applyMasterSpecImportDraft,
  INITIAL_MASTER_SPECS
} = moduleObj.exports;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

const providedCsv = () => parseCsvText(readFileSync(join(ROOT, 'FFM_Master_Specifications.csv'), 'utf8'));

test('parses the provided 11-column master spec CSV', () => {
  const { headers, rows } = providedCsv();
  const { records, rejected } = parseMasterSpecImportRows(headers, rows);
  assert.equal(records.length, 61);
  assert.equal(rejected.length, 0);
  assert.equal(records[0].effectiveFrom, '2000-01-01');
  assert.equal(records[0].specType, 'two-sided');
  assert.equal(records.find((r) => r.code === 'MAG_PAR').specType, 'upper');
  assert.equal(records[0].station, 'Rotor assembly');
});

test('plans the provided file as metadata updates with no adds', () => {
  const { headers, rows } = providedCsv();
  const draft = planMasterSpecImport(headers, rows, INITIAL_MASTER_SPECS, 'FFM_Master_Specifications.csv');
  assert.equal(draft.kind, 'spec');
  assert.equal(draft.adds.length, 0);
  assert.equal(draft.duplicateCount, 0);
  assert.equal(draft.rejected.length, 0);
  assert.equal(new Set(draft.updates.map((u) => u.id)).size, draft.updates.length);
  assert.deepEqual(draft.models, ['X4152']);
});

test('rejects a limit change on an existing effective date', () => {
  const headers = ['Code', 'ParameterName', 'Model', 'LSL', 'Nominal', 'USL', 'Unit', 'SpecType'];
  const rows = [
    {
      Code: 'ZAVG',
      ParameterName: 'Zavg',
      Model: 'X4152',
      LSL: '9.00',
      Nominal: '9.75',
      USL: '10.05',
      Unit: 'mm',
      SpecType: 'two-sided'
    }
  ];
  const spec = INITIAL_MASTER_SPECS.find((s) => s.code === 'ZAVG');
  const draft = planMasterSpecImport(headers, rows, [spec], 'limits.csv');
  assert.equal(draft.updates.length, 0);
  assert.equal(draft.rejected.length, 1);
  assert.match(draft.rejected[0].reason, /effective date|correction/i);
});

test('rejects malformed rows with row numbers', () => {
  const headers = ['Code', 'ParameterName', 'Model', 'LSL', 'Nominal', 'USL', 'SpecType'];
  const rows = [
    { Code: '', ParameterName: 'No code', Model: 'X4152', LSL: '1', Nominal: '2', USL: '3', SpecType: 'two-sided' },
    { Code: 'BAD_NUM', ParameterName: 'Bad number', Model: 'X4152', LSL: 'oops', Nominal: '2', USL: '3', SpecType: 'two-sided' },
    { Code: 'REVERSED', ParameterName: 'Reversed', Model: 'X4152', LSL: '5', Nominal: '2', USL: '3', SpecType: 'two-sided' }
  ];
  const { records, rejected } = parseMasterSpecImportRows(headers, rows);
  assert.equal(records.length, 0);
  assert.deepEqual(rejected.map((r) => r.row), [2, 3, 4]);
});

test('reads the 17-column export shape including provisional status', () => {
  const headers = [
    'Code', 'CTQ', 'ParameterName', 'Model', 'Station', 'SpecType', 'LSL', 'Nominal', 'USL',
    'Unit', 'TargetCpk', 'Metrology', 'ControlPlanDoc', 'SamplingPlan', 'LimitsEffectiveFrom',
    'LimitRevisionCount', 'LimitsStatus'
  ];
  const rows = [
    {
      Code: 'ZAVG', CTQ: 'Yes', ParameterName: 'Zavg', Model: 'X4152', Station: 'Fan Test & Accessory',
      SpecType: 'two-sided', LSL: '9.45', Nominal: '9.75', USL: '10.05', Unit: 'mm', TargetCpk: '1.33',
      Metrology: '', ControlPlanDoc: '', SamplingPlan: '', LimitsEffectiveFrom: '2026-01-01',
      LimitRevisionCount: '2', LimitsStatus: 'Provisional'
    }
  ];
  const { records } = parseMasterSpecImportRows(headers, rows);
  assert.equal(records[0].effectiveFrom, '2026-01-01');
  assert.equal(records[0].limitsProvisional, true);
});

test('matches a legacy spec with no model and accepts its one-sided limit', () => {
  const legacy = {
    id: 'SPEC-MAG_PAR', code: 'MAG_PAR', model: '', specType: 'one-sided',
    lsl: null, nominal: 0, usl: 0.06, cpkTarget: 1.33, ctq: true,
    effectiveFrom: '2000-01-01'
  };
  const headers = ['Code', 'ParameterName', 'Model', 'SpecType', 'LSL', 'Nominal', 'USL', 'Unit'];
  const rows = [
    { Code: 'MAG_PAR', ParameterName: 'Magnet parallelism', Model: 'X4152', SpecType: 'one-sided', LSL: '', Nominal: '0', USL: '0.06', Unit: 'mm' }
  ];
  const draft = planMasterSpecImport(headers, rows, [legacy], 'legacy.csv');
  assert.equal(draft.adds.length, 0);
  assert.equal(draft.rejected.length, 0);
  assert.deepEqual(draft.keptIds, ['SPEC-MAG_PAR']);
});

test('merge commit updates and adds without duplicating rows', () => {
  const base = [{ id: 'SPEC-ZAVG', code: 'ZAVG', model: 'X4152', station: 'Old', lsl: 9.45, nominal: 9.75, usl: 10.05 }];
  const draft = {
    adds: [{ code: 'NEW', name: 'New', model: 'X4152', effectiveFrom: '2000-01-01', provided: {} }],
    updates: [{ id: 'SPEC-ZAVG', provided: { station: 'New' }, changed: ['station'] }],
    keptIds: ['SPEC-ZAVG'], removed: [], unchangedCount: 0, duplicateCount: 0, rejected: []
  };
  const result = applyMasterSpecImportDraft(base, draft, 'merge', '2026-11-30T00:00:00.000Z');
  assert.equal(result.specs.length, 2);
  assert.equal(result.specs.filter((s) => s.id === 'SPEC-ZAVG').length, 1);
  assert.equal(result.specs.find((s) => s.id === 'SPEC-ZAVG').station, 'New');
  assert.equal(result.specs.filter((s) => s.code === 'NEW').length, 1);
  assert.match(result.specs.find((s) => s.code === 'NEW').id, /^SPEC-\d+$/);
});

test('replace commit only removes unmatched specs for file models', () => {
  const base = [
    { id: 'SPEC-A', code: 'A', model: 'X4152' },
    { id: 'SPEC-B', code: 'B', model: 'X4152' },
    { id: 'SPEC-C', code: 'C', model: 'X3784' }
  ];
  const draft = {
    adds: [], updates: [], keptIds: ['SPEC-A'], removed: [base[1]],
    unchangedCount: 1, duplicateCount: 0, rejected: [], models: ['X4152']
  };
  const result = applyMasterSpecImportDraft(base, draft, 'replace', '2026-11-30T00:00:00.000Z');
  assert.deepEqual(result.specs.map((s) => s.id), ['SPEC-A', 'SPEC-C']);
  assert.equal(result.removed, 1);
});

test('replace commit deletes nothing when the file has no model', () => {
  const base = [{ id: 'SPEC-A', code: 'A', model: 'X4152' }];
  const draft = { adds: [], updates: [], keptIds: [], removed: [], unchangedCount: 0, duplicateCount: 0, rejected: [], models: [] };
  const result = applyMasterSpecImportDraft(base, draft, 'replace', '2026-11-30T00:00:00.000Z');
  assert.deepEqual(result.specs.map((s) => s.id), ['SPEC-A']);
  assert.equal(result.removed, 0);
});

test('replace preview counts exactly the specs that a replace removes', () => {
  const base = [
    { id: 'SPEC-KEEP', code: 'KEEP', name: 'Keep', model: 'X4152', lsl: 1, nominal: 2, usl: 3, cpkTarget: 1.33 },
    { id: 'SPEC-DROP', code: 'DROP', name: 'Drop', model: 'X4152', lsl: 1, nominal: 2, usl: 3, cpkTarget: 1.33 },
    { id: 'SPEC-OTHER', code: 'OTHER', name: 'Other', model: 'X3784', lsl: 1, nominal: 2, usl: 3, cpkTarget: 1.33 }
  ];
  const headers = ['Code', 'ParameterName', 'Model', 'LSL', 'Nominal', 'USL', 'TargetCpk'];
  const rows = [{ Code: 'KEEP', ParameterName: 'Keep', Model: 'X4152', LSL: '1', Nominal: '2', USL: '3', TargetCpk: '1.33' }];
  const draft = planMasterSpecImport(headers, rows, base, 'subset.csv');
  assert.equal(draft.removed.length, 1);
  assert.deepEqual(draft.removed.map((s) => s.id), ['SPEC-DROP']);
  const result = applyMasterSpecImportDraft(base, draft, 'replace', '2026-11-30T00:00:00.000Z');
  assert.deepEqual(result.specs.map((s) => s.id), ['SPEC-KEEP', 'SPEC-OTHER']);
  assert.equal(result.removed, 1);
});

test('accepts Target as the nominal limit alias', () => {
  const headers = ['Code', 'ParameterName', 'Model', 'Target', 'USL'];
  const rows = [{ Code: 'TGT', ParameterName: 'Target limit', Model: 'X4152', Target: '2', USL: '3' }];
  const { records, rejected } = parseMasterSpecImportRows(headers, rows);
  assert.equal(rejected.length, 0);
  assert.equal(records[0].nominal, 2);
});

test('rejects a non-numeric TargetCpk', () => {
  const headers = ['Code', 'ParameterName', 'Model', 'LSL', 'USL', 'TargetCpk'];
  const rows = [{ Code: 'BAD_CPK', ParameterName: 'Bad Cpk', Model: 'X4152', LSL: '1', USL: '3', TargetCpk: 'oops' }];
  const { records, rejected } = parseMasterSpecImportRows(headers, rows);
  assert.equal(records.length, 0);
  assert.equal(rejected.length, 1);
  assert.match(rejected[0].reason, /TargetCpk/i);
});

test('a missing TargetCpk column does not change an existing spec limit', () => {
  const spec = {
    id: 'SPEC-CUSTOM', code: 'CUSTOM', name: 'Custom', model: 'X4152',
    lsl: 1, nominal: 2, usl: 3, cpkTarget: 1.2,
    effectiveFrom: '2000-01-01',
    revisions: [{ id: 'SPEC-CUSTOM-R1', effectiveFrom: '2000-01-01', specType: 'two-sided', lsl: 1, nominal: 2, usl: 3, cpkTarget: 1.2 }]
  };
  const headers = ['Code', 'ParameterName', 'Model', 'LSL', 'Nominal', 'USL'];
  const rows = [{ Code: 'CUSTOM', ParameterName: 'Custom', Model: 'X4152', LSL: '1', Nominal: '2', USL: '3' }];
  const draft = planMasterSpecImport(headers, rows, [spec], 'no-cpk.csv');
  assert.equal(draft.rejected.length, 0);
  assert.equal(draft.unchangedCount, 1);
});

test('rejects an impossible effective date', () => {
  const headers = ['Code', 'ParameterName', 'Model', 'LSL', 'USL', 'LimitsEffectiveFrom'];
  const rows = [{ Code: 'DATE', ParameterName: 'Bad date', Model: 'X4152', LSL: '1', USL: '3', LimitsEffectiveFrom: '2026-99-99' }];
  const { records, rejected } = parseMasterSpecImportRows(headers, rows);
  assert.equal(records.length, 0);
  assert.equal(rejected.length, 1);
  assert.match(rejected[0].reason, /effective date/i);
});

test('business key wins over canonical ID, with ID as fallback', () => {
  const base = [
    { id: 'SPEC-A', code: 'A', name: 'By key', model: 'X4152', specType: 'two-sided', lsl: 1, nominal: 1.5, usl: 2, cpkTarget: 1.33, effectiveFrom: '2000-01-01' },
    { id: 'SPEC-B', code: 'B', name: 'By id', model: 'X4152', specType: 'two-sided', lsl: 1, nominal: 1.5, usl: 2, cpkTarget: 1.33, effectiveFrom: '2000-01-01' }
  ];
  const headers = ['ID', 'Code', 'ParameterName', 'Model', 'LSL', 'Nominal', 'USL', 'TargetCpk'];
  const rows = [
    { ID: 'SPEC-B', Code: 'A', ParameterName: 'Updated by key', Model: 'X4152', LSL: '1', Nominal: '1.5', USL: '2', TargetCpk: '1.33' },
    { ID: 'SPEC-B', Code: 'UNKNOWN', ParameterName: 'Updated by id', Model: 'X4152', LSL: '1', Nominal: '1.5', USL: '2', TargetCpk: '1.33' }
  ];
  const draft = planMasterSpecImport(headers, rows, base, 'conflict.csv');
  assert.equal(draft.rejected.length, 0);
  assert.equal(draft.adds.length, 0);
  assert.deepEqual(draft.updates.map((u) => u.id).sort(), ['SPEC-A', 'SPEC-B']);
  const result = applyMasterSpecImportDraft(base, draft, 'merge', '2026-11-30T00:00:00.000Z');
  assert.equal(result.specs.find((s) => s.id === 'SPEC-A').name, 'Updated by key');
  assert.equal(result.specs.find((s) => s.id === 'SPEC-B').name, 'Updated by id');
});

test('derived specType is not marked as provided', () => {
  const headers = ['Code', 'ParameterName', 'Model', 'LSL', 'Nominal', 'USL'];
  const rows = [{ Code: 'DERIVED', ParameterName: 'Derived', Model: 'X4152', LSL: '1', Nominal: '1.5', USL: '2' }];
  const { records, rejected } = parseMasterSpecImportRows(headers, rows);
  assert.equal(rejected.length, 0);
  assert.equal(records[0].specType, 'two-sided');
  assert.equal(Object.prototype.hasOwnProperty.call(records[0].provided, 'specType'), false);
});

test('an explicitly stated specType is marked as provided', () => {
  const headers = ['Code', 'ParameterName', 'Model', 'SpecType', 'USL'];
  const rows = [{ Code: 'STATED', ParameterName: 'Stated', Model: 'X4152', SpecType: 'upper', USL: '2' }];
  const { records, rejected } = parseMasterSpecImportRows(headers, rows);
  assert.equal(rejected.length, 0);
  assert.equal(records[0].provided.specType, 'upper');
});

test('master spec import commit uses the latest state', () => {
  const app = readFileSync(join(ROOT, 'Part2_App.html'), 'utf8');
  const start = app.indexOf('const handleConfirmMasterSpecImport');
  const end = app.indexOf('\n  };', start);
  assert.ok(start >= 0 && end > start);
  const handler = app.slice(start, end);
  assert.match(handler, /setMasterSpecs\(\(prev\) => applyMasterSpecImportDraft\(prev, draft, mode, stamp\)/);
  assert.doesNotMatch(handler, /applyMasterSpecImportDraft\(\s*masterSpecs/);
});

test('SpecCorrectionModal calls useModalA11y once', () => {
  const modules = readFileSync(join(ROOT, 'Part5_Modules.html'), 'utf8');
  const start = modules.indexOf('function SpecCorrectionModal');
  assert.ok(start >= 0);
  const segment = modules.slice(start, start + 2000);
  assert.equal((segment.match(/useModalA11y\(onCancel\)/g) || []).length, 1);
});

test('commit carries no Cpk records and does not mutate input specs', () => {
  const base = [Object.freeze({
    id: 'SPEC-CPK', code: 'CPK', name: 'Original', model: 'X4152',
    specType: 'two-sided', lsl: 1, nominal: 1.5, usl: 2, cpkTarget: 1.33,
    effectiveFrom: '2000-01-01'
  })];
  const headers = ['Code', 'ParameterName', 'Model', 'LSL', 'Nominal', 'USL', 'TargetCpk'];
  const rows = [{ Code: 'CPK', ParameterName: 'Updated', Model: 'X4152', LSL: '1', Nominal: '1.5', USL: '2', TargetCpk: '1.33' }];
  const draft = planMasterSpecImport(headers, rows, base, 'cpk-safe.csv');
  const result = applyMasterSpecImportDraft(base, draft, 'merge', '2026-11-30T00:00:00.000Z');
  assert.deepEqual(Object.keys(result).sort(), ['added', 'removed', 'specs', 'updated']);
  assert.doesNotMatch(JSON.stringify(result), /cpkRecords|cpkReadings|cpkData/);
  assert.equal(base[0].name, 'Original');
});
