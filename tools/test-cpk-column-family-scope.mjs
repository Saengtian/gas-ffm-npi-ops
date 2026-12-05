/**
 * A Cpk matrix column belongs to exactly one product family.
 *
 * Two families can share model, phase, config and side — an imported reading
 * carries its own familyGroup — and a key that ignored the family would put both
 * families' readings under one header, count them together, and let one delete
 * take the other family's readings with it.
 *
 * These tests load the real helpers from Part1_Data.html, the same ones the
 * matrix and the delete use, so the key cannot drift back to
 * model · phase · config · side.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ESBUILD_LOCAL = join(ROOT, 'node_modules', 'esbuild', 'lib', 'main.js');
if (!existsSync(ESBUILD_LOCAL)) {
  throw new Error('esbuild is missing. Run `npm install` in the project root, then re-run this test.');
}
const esbuild = await import(pathToFileURL(ESBUILD_LOCAL).href);

const html = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8');
const body = html.match(/<script[^>]*>([\s\S]*)<\/script>/)[1];
const { code } = esbuild.transformSync(body, { loader: 'jsx', format: 'cjs', target: 'es2019' });
const moduleObj = { exports: {} };
new Function(
  'module',
  'exports',
  code +
    '\nObject.assign(module.exports, {' +
    'cpkColumnFamily: typeof cpkColumnFamily !== "undefined" ? cpkColumnFamily : undefined,' +
    'cpkColumnKey: typeof cpkColumnKey !== "undefined" ? cpkColumnKey : undefined,' +
    'cpkColumnRecords: typeof cpkColumnRecords !== "undefined" ? cpkColumnRecords : undefined,' +
    'removeCpkColumnRecords: typeof removeCpkColumnRecords !== "undefined" ? removeCpkColumnRecords : undefined,' +
    'inferFamilyFromModel: typeof inferFamilyFromModel !== "undefined" ? inferFamilyFromModel : undefined' +
    '});'
)(moduleObj, moduleObj.exports);
const {
  cpkColumnFamily,
  cpkColumnKey,
  cpkColumnRecords,
  removeCpkColumnRecords,
  inferFamilyFromModel
} = moduleObj.exports;

for (const [name, value] of Object.entries({
  cpkColumnFamily,
  cpkColumnKey,
  cpkColumnRecords,
  removeCpkColumnRecords,
  inferFamilyFromModel
})) {
  assert.equal(typeof value, 'function', `${name} is missing from Part1_Data.html`);
}

let checks = 0;
const check = (label, fn) => {
  fn();
  checks += 1;
  console.log(`PASS ${label}`);
};

// Two families, identical model / phase / config / side. Only the family tells
// the columns apart, which is exactly what the production imports produce.
const reading = (overrides) =>
  Object.assign(
    {
      id: 'R',
      familyGroup: 'MB14"',
      model: 'X4152',
      phase: 'P1',
      config: 'MP12R',
      side: 'RHS',
      specId: 'SPEC-1',
      date: '2026-11-30',
      mean: 1.33,
      stdDev: 0.11,
      sampleSize: 800,
      sourceFile: 'source.xlsx'
    },
    overrides
  );

const FIXTURE = [
  reading({ id: 'A1', familyGroup: 'MB14"', specId: 'SPEC-1', date: '2026-11-29' }),
  reading({ id: 'A2', familyGroup: 'MB14"', specId: 'SPEC-2', date: '2026-11-30' }),
  reading({ id: 'A3', familyGroup: 'MB14"', specId: 'SPEC-1', date: '2026-11-30' }),
  reading({ id: 'B1', familyGroup: 'MB16"', specId: 'SPEC-1', date: '2026-11-30' }),
  reading({ id: 'B2', familyGroup: 'MB16"', specId: 'SPEC-3', date: '2026-12-01' })
];

const keyOf = (record) => cpkColumnKey(record);
const keyA = keyOf(FIXTURE[0]);
const keyB = keyOf(FIXTURE[3]);
const ids = (records) => records.map((record) => record.id);

check('the family is the record familyGroup, else the model family', () => {
  assert.equal(cpkColumnFamily(reading({ familyGroup: 'MB16"' })), 'MB16"');
  const inferred = cpkColumnFamily(reading({ familyGroup: undefined }));
  assert.equal(inferred, inferFamilyFromModel('X4152'), 'a reading without a familyGroup ignores its model family');
  assert.ok(inferred, 'a reading without a familyGroup has no family at all');
});

check('two families sharing model, phase, config and side key as two columns', () => {
  const context = (record) => [record.model, record.phase, record.config, record.side].join('\u0000');
  assert.equal(
    context(FIXTURE[0]),
    context(FIXTURE[3]),
    'the fixture is wrong: the two families no longer share model / phase / config / side'
  );
  assert.notEqual(keyA, keyB, 'the same model / phase / config / side collapsed two families into one column');
  assert.equal(new Set(FIXTURE.map(keyOf)).size, 2, 'the fixture produced more than the two expected columns');
});

check('the key carries the family alongside the four context fields', () => {
  for (const [key, record] of [
    [keyA, FIXTURE[0]],
    [keyB, FIXTURE[3]]
  ]) {
    assert.deepEqual(
      key.split('\u0000'),
      [record.familyGroup, record.model, record.phase, record.config, record.side],
      `the column key read ${JSON.stringify(key.split('\u0000'))}`
    );
  }
});

check("a column's readings are one family only, however many dates and specs it holds", () => {
  assert.deepEqual(
    ids(cpkColumnRecords(FIXTURE, keyA)),
    ['A1', 'A2', 'A3'],
    'every reading of the first family has to be counted, across dates and specs'
  );
  assert.deepEqual(ids(cpkColumnRecords(FIXTURE, keyB)), ['B1', 'B2']);
});

check("deleting one family's column leaves the other family's identical column intact", () => {
  const remaining = removeCpkColumnRecords(FIXTURE, keyA);
  assert.deepEqual(ids(remaining), ['B1', 'B2'], 'the delete took readings from the other family');
  assert.deepEqual(
    cpkColumnRecords(remaining, keyB),
    [FIXTURE[3], FIXTURE[4]],
    "the surviving family's readings changed"
  );
  assert.deepEqual(cpkColumnRecords(remaining, keyA), [], 'the deleted column still has readings');
});

check('the delete is symmetric: removing the second family keeps the first', () => {
  const remaining = removeCpkColumnRecords(FIXTURE, keyB);
  assert.deepEqual(ids(remaining), ['A1', 'A2', 'A3']);
  assert.deepEqual(cpkColumnRecords(remaining, keyA), FIXTURE.slice(0, 3));
});

check('a key taken from one family deletes nothing that belongs to the other', () => {
  const afterA = removeCpkColumnRecords(FIXTURE, keyA);
  const afterBoth = removeCpkColumnRecords(afterA, keyB);
  assert.deepEqual(afterBoth, [], 'two deletes did not clear the fixture');
});

console.log(`\n${checks} checks passed`);
