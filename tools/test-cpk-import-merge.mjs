/**
 * Cpk uploads must never erase readings from another config, side or date.
 *
 * The production bug was a merge key of Model×Phase×Side×SpecId (config and
 * date omitted), plus a "replace" mode that deleted every row in the model×phase.
 * These tests run the real helper from Part1_Data.html so the regression is
 * caught at the same boundary the app uses.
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
    '\nObject.assign(module.exports, {' +
    'mergeImportedCpkRecords: typeof mergeImportedCpkRecords !== "undefined" ? mergeImportedCpkRecords : undefined' +
    '});'
)(moduleObj, moduleObj.exports);
const { mergeImportedCpkRecords } = moduleObj.exports;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

const row = (overrides) =>
  Object.assign(
    {
      id: 'ROW',
      model: 'X4152',
      phase: 'P1',
      side: 'RHS',
      config: 'MP12R',
      specId: 'SPEC-1',
      date: '2026-11-30',
      sampleSize: 800,
      sourceFile: 'source.xlsx'
    },
    overrides
  );

test('upsert keeps readings from other configs in the same model and phase', () => {
  assert.equal(typeof mergeImportedCpkRecords, 'function', 'mergeImportedCpkRecords is missing');
  const previous = [
    row({ id: 'L', side: 'LHS', config: 'MP12L', sourceFile: 'X4152MP12L.xlsx' }),
    row({ id: 'R', config: 'MP12R', sourceFile: 'X4152MP12R.xlsx' })
  ];
  const imported = [row({ id: 'N', config: 'MP11R', sampleSize: 804, sourceFile: 'X4152MP11R.xlsx' })];
  const result = mergeImportedCpkRecords(previous, imported, 'upsert');
  assert.deepEqual(
    result.map((r) => r.sourceFile).sort(),
    ['X4152MP11R.xlsx', 'X4152MP12L.xlsx', 'X4152MP12R.xlsx']
  );
});

test('replace updates only exact matches and leaves other configs and sides intact', () => {
  assert.equal(typeof mergeImportedCpkRecords, 'function', 'mergeImportedCpkRecords is missing');
  const previous = [
    row({ id: 'L11', config: 'MP11L', side: 'LHS', sourceFile: 'X4152MP11L.xlsx' }),
    row({ id: 'L12', config: 'MP12L', side: 'LHS', sourceFile: 'X4152MP12L.xlsx' }),
    row({ id: 'R12', config: 'MP12R', sampleSize: 819, sourceFile: 'old.xlsx' })
  ];
  const imported = [row({ id: 'NEW', config: 'MP12R', sampleSize: 850, sourceFile: 'new.xlsx' })];
  const result = mergeImportedCpkRecords(previous, imported, 'replace');
  assert.equal(result.length, 3);
  assert.deepEqual(
    result.map((r) => r.sourceFile).sort(),
    ['X4152MP11L.xlsx', 'X4152MP12L.xlsx', 'new.xlsx']
  );
  assert.equal(result.find((r) => r.sourceFile === 'new.xlsx').sampleSize, 850);
});

test('an exact duplicate is updated in place instead of appended', () => {
  assert.equal(typeof mergeImportedCpkRecords, 'function', 'mergeImportedCpkRecords is missing');
  const previous = [row({ id: 'EXISTING', config: 'MP11R', sampleSize: 804, sourceFile: 'old.xlsx' })];
  const imported = [row({ id: 'NEW', config: 'MP11R', sampleSize: 900, sourceFile: 'new.xlsx' })];
  const result = mergeImportedCpkRecords(previous, imported, 'upsert');
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'EXISTING');
  assert.equal(result[0].sampleSize, 900);
  assert.equal(result[0].sourceFile, 'new.xlsx');
});

test('readings from a different date stay in the workspace on upsert', () => {
  assert.equal(typeof mergeImportedCpkRecords, 'function', 'mergeImportedCpkRecords is missing');
  const previous = [row({ id: 'OLD', date: '2026-11-29', sampleSize: 700, sourceFile: 'old.xlsx' })];
  const imported = [row({ id: 'NEW', date: '2026-11-30', sourceFile: 'new.xlsx' })];
  const result = mergeImportedCpkRecords(previous, imported, 'upsert');
  assert.equal(result.length, 2);
  assert.deepEqual(
    result.map((r) => r.date).sort(),
    ['2026-11-29', '2026-11-30']
  );
});

test('replace clears earlier dates only inside the uploaded config', () => {
  assert.equal(typeof mergeImportedCpkRecords, 'function', 'mergeImportedCpkRecords is missing');
  const previous = [
    row({ id: 'OLD', date: '2026-11-29', sampleSize: 700, sourceFile: 'old.xlsx' }),
    row({ id: 'OTHER', side: 'LHS', config: 'MP12L', sourceFile: 'other.xlsx' })
  ];
  const imported = [row({ id: 'NEW', date: '2026-11-30', sampleSize: 800, sourceFile: 'new.xlsx' })];
  const result = mergeImportedCpkRecords(previous, imported, 'replace');
  assert.equal(result.length, 2);
  assert.deepEqual(
    result.map((r) => r.sourceFile).sort(),
    ['new.xlsx', 'other.xlsx']
  );
});
