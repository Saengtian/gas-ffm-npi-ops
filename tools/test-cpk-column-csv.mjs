/**
 * The delete dialog hands over a CSV of exactly the readings it is about to
 * remove. That file is the only copy an operator keeps of a permanent delete, so
 * its shape has to be pinned by a test rather than by a throwaway script: one row
 * per reading (not one per spec, which is what the matrix shows), the raw
 * measurements, and nothing from another product family that happens to share
 * model, phase, config and side.
 *
 * The builder and the selection are the real ones from Part1_Data.html and the
 * same call the dialog makes: cpkColumnRecords(records, column.key) then
 * buildCpkColumnCsv(readings, specs).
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
    'cpkColumnKey: typeof cpkColumnKey !== "undefined" ? cpkColumnKey : undefined,' +
    'cpkColumnRecords: typeof cpkColumnRecords !== "undefined" ? cpkColumnRecords : undefined,' +
    'buildCpkColumnCsv: typeof buildCpkColumnCsv !== "undefined" ? buildCpkColumnCsv : undefined' +
    '});'
)(moduleObj, moduleObj.exports);
const { cpkColumnKey, cpkColumnRecords, buildCpkColumnCsv } = moduleObj.exports;

assert.equal(typeof cpkColumnKey, 'function', 'cpkColumnKey is missing from Part1_Data.html');
assert.equal(typeof cpkColumnRecords, 'function', 'cpkColumnRecords is missing from Part1_Data.html');
assert.equal(typeof buildCpkColumnCsv, 'function', 'buildCpkColumnCsv is missing from Part1_Data.html');

let checks = 0;
const check = (label, fn) => {
  fn();
  checks += 1;
  console.log(`PASS ${label}`);
};

const HEADER = [
  'ReadingID',
  'Date',
  'Family',
  'Model',
  'Phase',
  'Config',
  'Side',
  'SpecCode',
  'SpecName',
  'Mean',
  'StdDev',
  'SampleSize',
  'SourceFile',
  'RawValues'
];

const SPECS = [
  { id: 'SPEC-1', code: 'MAG_HT1', name: 'Magnet height 1' },
  { id: 'SPEC-2', code: 'NRRO_A', name: 'NRRO Axial Probe A' },
  { id: 'SPEC-3', code: 'DYN_Z1', name: 'Impeller height Z1' }
];

// Two families, one shared model / phase / config / side. Only the family tells
// their columns apart, which is the case the delete guard exists for.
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
      mean: 3.5821,
      stdDev: 0.0114,
      sampleSize: 800,
      sourceFile: 'MB14-X4152-P1-MP12R.xlsx',
      rawValues: [3.58, 3.6, 3.57]
    },
    overrides
  );

const FIXTURE = [
  reading({ id: 'A1', specId: 'SPEC-1', date: '2026-11-29', rawValues: [3.58, 3.6, 3.57] }),
  reading({ id: 'A2', specId: 'SPEC-2', date: '2026-11-30', rawValues: [0.31, 0.33] }),
  reading({ id: 'A3', specId: 'SPEC-1', date: '2026-11-30', rawValues: [3.59, 3.61, 3.58] }),
  reading({
    id: 'B1',
    familyGroup: 'MB16"',
    specId: 'SPEC-1',
    date: '2026-11-30',
    sourceFile: 'MB16-X4152-P1-MP12R.xlsx',
    rawValues: [9.11, 9.13]
  }),
  reading({
    id: 'B2',
    familyGroup: 'MB16"',
    specId: 'SPEC-3',
    date: '2026-12-01',
    sourceFile: 'MB16-X4152-P1-MP12R.xlsx',
    rawValues: [4.79, 4.81]
  })
];

const keyA = cpkColumnKey(FIXTURE[0]);
const keyB = cpkColumnKey(FIXTURE[3]);

/** Honours the doubled-quote escaping csvText emits. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  row.push(field);
  rows.push(row);
  return rows;
}

/** The export the dialog builds: the column's readings, then the CSV. */
const exportColumn = (records, key) => parseCsv(buildCpkColumnCsv(cpkColumnRecords(records, key), SPECS));

const familyA = exportColumn(FIXTURE, keyA);
const familyB = exportColumn(FIXTURE, keyB);
const allRows = parseCsv(buildCpkColumnCsv(FIXTURE, SPECS));

check('the header names every column in order', () => {
  assert.deepEqual(familyA[0], HEADER, `the header read ${JSON.stringify(familyA[0])}`);
});

check('one row per reading, not one per spec or per context', () => {
  assert.equal(
    cpkColumnRecords(FIXTURE, keyA).length,
    3,
    'the fixture is wrong: the first family no longer has three readings'
  );
  assert.equal(familyA.length, 4, `the export wrote ${familyA.length - 1} row(s) for 3 readings`);
  assert.equal(familyB.length, 3, `the second family wrote ${familyB.length - 1} row(s) for 2 readings`);
  assert.equal(allRows.length, 6, 'the builder dropped readings from the full record set');
});

check('each row carries its reading identity and context', () => {
  const byId = new Map(familyA.slice(1).map((row) => [row[0], row]));
  const a2 = byId.get('A2');
  assert.ok(a2, 'reading A2 is missing from the export');
  assert.equal(a2[1], '2026-11-30');
  assert.equal(a2[2], 'MB14"', 'the family column does not name the reading family');
  assert.equal(a2[3], 'X4152');
  assert.equal(a2[4], 'P1');
  assert.equal(a2[5], 'MP12R');
  assert.equal(a2[6], 'RHS');
});

check('each row carries the measured values and the raw measurements', () => {
  const row = familyA.find((cells) => cells[0] === 'A1');
  assert.ok(row, 'reading A1 is missing from the export');
  assert.equal(row[9], '3.5821');
  assert.equal(row[10], '0.0114');
  assert.equal(row[11], '800');
  assert.equal(row[12], 'MB14-X4152-P1-MP12R.xlsx');
  assert.equal(row[13], '3.58 3.6 3.57', 'the raw values are not in the row');
  const a2 = familyA.find((cells) => cells[0] === 'A2');
  assert.equal(a2[13], '0.31 0.33');
});

check('the spec code and name come from the Master Spec, and a missing spec leaves blanks', () => {
  const row = familyA.find((cells) => cells[0] === 'A2');
  assert.equal(row[7], 'NRRO_A');
  assert.equal(row[8], 'NRRO Axial Probe A');
  const orphan = parseCsv(
    buildCpkColumnCsv([reading({ id: 'ORPHAN', specId: 'SPEC-GONE', rawValues: [] })], SPECS)
  )[1];
  assert.equal(orphan[7], '', 'an unknown spec printed something in SpecCode');
  assert.equal(orphan[8], '', 'an unknown spec printed something in SpecName');
  assert.equal(orphan[13], '', 'a reading without raw values printed something in RawValues');
});

check("the export holds no reading from the other family that shares the context", () => {
  const rows = familyA.slice(1);
  assert.deepEqual(
    rows.map((cells) => cells[0]),
    ['A1', 'A2', 'A3'],
    `the export wrote ${JSON.stringify(rows.map((cells) => cells[0]))}`
  );
  for (const other of FIXTURE.filter((record) => record.id.startsWith('B'))) {
    assert.ok(
      !rows.some((cells) => cells[0] === other.id),
      `the export includes a row for ${other.id} from ${other.familyGroup}`
    );
    assert.ok(
      !rows.some((cells) => cells[13] === other.rawValues.join(' ')),
      `the export includes the raw values of ${other.id}`
    );
    assert.ok(
      !rows.some((cells) => cells[12] === other.sourceFile),
      `the export names ${other.id}'s source file`
    );
  }
});

check("the other family's own export is that family only", () => {
  assert.deepEqual(
    familyB.slice(1).map((cells) => cells[0]),
    ['B1', 'B2']
  );
  const rowsB = familyB.slice(1);
  FIXTURE.filter((record) => record.familyGroup === 'MB14"').forEach((record) => {
    assert.ok(
      !rowsB.some((cells) => cells[0] === record.id),
      `the MB16" export includes a row for ${record.id} from MB14"`
    );
    assert.ok(
      !rowsB.some((cells) => cells[13] === record.rawValues.join(' ')),
      `the MB16" export includes the raw values of ${record.id}`
    );
  });
});

check('every row of a column export names the same family', () => {
  const families = new Set(familyA.slice(1).map((cells) => cells[2]));
  assert.deepEqual(Array.from(families), ['MB14"'], `the export mixed families: ${JSON.stringify(Array.from(families))}`);
});

console.log(`\n${checks} checks passed`);
