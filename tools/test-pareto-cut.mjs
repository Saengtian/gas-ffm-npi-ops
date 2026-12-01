/**
 * The Pareto deep dive bounds its height by folding the long tail into "Others".
 * The rule that decides the cut lives in selectParetoRows (Part5_Modules.html):
 *   - start where the loss does;
 *   - stop once the running total passes ~80%, plus CONTEXT_ROWS of context so the
 *     reader sees the curve flattening;
 *   - never past PARETO_MAX_ROWS (8), so a flat 20-mode tail cannot make the card
 *     taller than the desktop it sits in.
 * These tests pin that rule so the deep dive can't quietly grow again.
 */
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ESBUILD_LOCAL = join(ROOT, 'node_modules', 'esbuild', 'lib', 'main.js');
if (!existsSync(ESBUILD_LOCAL)) {
  throw new Error('esbuild is missing. Run `npm install` in the project root, then re-run this test.');
}
const esbuild = await import(pathToFileURL(ESBUILD_LOCAL).href);

const source = readFileSync(join(ROOT, 'Part5_Modules.html'), 'utf8');
const script = source.match(/<script[^>]*>([\s\S]*)<\/script>/)[1];

// selectParetoRows is self-contained, but Part5_Modules.html references globals
// that only exist once the whole app is assembled, so we extract just that
// function (plus the PARETO_MAX_ROWS constant) and transform those in isolation.
function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}`);
  assert.ok(start >= 0, `${name} not found in Part5_Modules.html`);
  let depth = 0;
  let i = src.indexOf('{', start);
  assert.ok(i >= 0);
  const begin = i;
  for (; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  assert.ok(depth === 0, `unbalanced braces in ${name}`);
  return src.slice(start, i + 1);
}

const maxRowsLine = script.match(/const PARETO_MAX_ROWS = \d+;/);
assert.ok(maxRowsLine, 'PARETO_MAX_ROWS not found');
const snippet = `${maxRowsLine[0]}\n${extractFunction(script, 'selectParetoRows')}`;

const { code } = esbuild.transformSync(snippet, {
  loader: 'jsx',
  format: 'cjs',
  target: 'es2019'
});

const moduleObj = { exports: {} };
new Function(
  'module',
  'exports',
  code +
    '\nObject.assign(module.exports, {' +
    'selectParetoRows: typeof selectParetoRows !== "undefined" ? selectParetoRows : undefined,' +
    'PARETO_MAX_ROWS: typeof PARETO_MAX_ROWS !== "undefined" ? PARETO_MAX_ROWS : undefined' +
    '});'
)(moduleObj, moduleObj.exports);

const { selectParetoRows, PARETO_MAX_ROWS } = moduleObj.exports;
assert.equal(typeof selectParetoRows, 'function', 'selectParetoRows must exist in Part5_Modules.html');
assert.equal(PARETO_MAX_ROWS, 8, 'PARETO_MAX_ROWS must be 8');

let checks = 0;
const check = (label, fn) => {
  fn();
  checks += 1;
  console.log(`PASS ${label}`);
};

const mk = (values) => values.map((v, i) => ({ key: `k${i}`, label: `row ${i}`, value: v }));

check('cap: a flat long tail never exceeds PARETO_MAX_ROWS', () => {
  // 20 rows of equal value: 80% is never reached within the first 8, so the cap
  // (not the crossing) decides the cut.
  const rows = mk(Array(20).fill(5));
  const r = selectParetoRows(rows);
  assert.equal(r.cut, PARETO_MAX_ROWS);
  assert.equal(r.shown.length, PARETO_MAX_ROWS);
  assert.equal(r.tail.length, 20 - PARETO_MAX_ROWS);
  assert.equal(r.othersKeys.length, 20 - PARETO_MAX_ROWS);
});

check('80% crossing: cut is the crossing row plus CONTEXT_ROWS, clamped to the cap', () => {
  // Values 10,10,10,10,10,10,10,10: 80% reached after 8 rows (running 80 of 100
  // only at the 8th), so cut = min(8 + 2, 8) = 8.
  const rows = mk([40, 20, 15, 10, 5, 4, 3, 3]);
  // running: 40(40%), 60(60%), 75(75%), 85(85%) -> crossing at index 3
  const r = selectParetoRows(rows);
  assert.equal(r.cut, Math.min(3 + 1 + 2, PARETO_MAX_ROWS));
  assert.equal(r.shown.length, r.cut);
  assert.equal(r.tail.length, rows.length - r.cut);
});

check('80% crossing early: context rows are added but never past the cap', () => {
  const rows = mk([80, 5, 5, 5, 5]);
  // running 80/100 at index 0 -> crossing; cut = min(0 + 1 + 2, 8) = 3
  const r = selectParetoRows(rows);
  assert.equal(r.cut, 3);
  assert.deepEqual(r.shown.map((x) => x.value), [80, 5, 5]);
  assert.deepEqual(r.tail.map((x) => x.value), [5, 5]);
  assert.deepEqual(r.othersKeys, ['k3', 'k4']);
});

check('all rows shown: fewer than the cap and 80% reached before the end', () => {
  const rows = mk([50, 30, 20]);
  const r = selectParetoRows(rows);
  assert.equal(r.cut, rows.length);
  assert.equal(r.shown.length, rows.length);
  assert.equal(r.tail.length, 0);
  assert.deepEqual(r.othersKeys, []);
});

check('all rows shown: 80% never reached but fewer than the cap', () => {
  const rows = mk([1, 1, 1, 1]); // 25% each, 80% never reached within 4
  const r = selectParetoRows(rows);
  assert.equal(r.cut, rows.length);
  assert.equal(r.shown.length, rows.length);
  assert.equal(r.tail.length, 0);
});

check('empty input yields an empty selection', () => {
  const r = selectParetoRows([]);
  assert.equal(r.cut, 0);
  assert.deepEqual(r.shown, []);
  assert.deepEqual(r.tail, []);
  assert.deepEqual(r.othersKeys, []);
  assert.deepEqual(selectParetoRows(null), { cut: 0, shown: [], tail: [], othersKeys: [] });
});

check('single row is shown in full with no tail', () => {
  const rows = mk([100]);
  const r = selectParetoRows(rows);
  assert.equal(r.cut, 1);
  assert.equal(r.shown.length, 1);
  assert.equal(r.tail.length, 0);
});

check('cap is honoured even when 80% is reached after the cap', () => {
  // 10 rows, 80% reached only at index 9: not within the first 8, so the cap cuts.
  const rows = mk([5, 5, 5, 5, 5, 5, 5, 5, 5, 55]);
  const r = selectParetoRows(rows);
  assert.equal(r.cut, PARETO_MAX_ROWS);
  assert.equal(r.shown.length, PARETO_MAX_ROWS);
  assert.equal(r.tail.length, 2);
});

check('custom maxRows/contextRows/threshold are respected', () => {
  const rows = mk([60, 20, 10, 5, 5]);
  // threshold 0.5: 60/100 = 60% at index 0 crosses; cut = min(0+1+1, 3) = 2
  const r = selectParetoRows(rows, 3, 1, 0.5);
  assert.equal(r.cut, 2);
  assert.deepEqual(r.shown.map((x) => x.value), [60, 20]);
  assert.deepEqual(r.othersKeys, ['k2', 'k3', 'k4']);
});

console.log(`\n${checks} checks passed`);
