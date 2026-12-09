/**
 * Duplicate build-matrix lines: a Config × Side repeated in one program.
 * Deleting one duplicate must remove exactly one row and keep the line's gate
 * records (the signatures on them are other people's), and a save must refuse
 * to land on a key another row already carries. Before this, delete filtered
 * by key — every twin and the whole gate line went — and the Sheet refused
 * the save for erasing a colleague's signature, so the duplicates could
 * neither be removed nor edited around.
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

const scriptBody = (file) => {
  const source = readFileSync(join(ROOT, file), 'utf8');
  return source.match(/<script[^>]*>([\s\S]*)<\/script>/)[1];
};

const { code } = esbuild.transformSync(scriptBody('Part1_Data.html'), {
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
    'buildMatrixLineKey: typeof buildMatrixLineKey !== "undefined" ? buildMatrixLineKey : undefined,' +
    'removeOneBuildMatrixRow: typeof removeOneBuildMatrixRow !== "undefined" ? removeOneBuildMatrixRow : undefined,' +
    'hasDuplicateBuildMatrixRow: typeof hasDuplicateBuildMatrixRow !== "undefined" ? hasDuplicateBuildMatrixRow : undefined' +
    '});'
)(moduleObj, moduleObj.exports);

const { buildMatrixLineKey, removeOneBuildMatrixRow, hasDuplicateBuildMatrixRow } =
  moduleObj.exports;

let checks = 0;
const check = (label, fn) => {
  fn();
  checks += 1;
  console.log(`PASS ${label}`);
};

const row = (config, side, code7E = '') => ({ config, side, code7E });

check('line key is the upper-cased Config × Side', () => {
  assert.equal(buildMatrixLineKey({ config: 'me11', side: 'LHS' }), 'ME11-LHS');
  assert.equal(buildMatrixLineKey({ config: 'ME11' }), 'ME11-RHS');
});

check('deleting one duplicate removes one row and keeps the line', () => {
  const twin = row('ME11', 'LHS', '7E-X4151L-11');
  const rows = [row('ME11', 'LHS'), twin, row('ME11', 'RHS')];
  const result = removeOneBuildMatrixRow(rows, twin);
  assert.equal(result.rows.length, 2);
  assert.equal(result.remainingLineCount, 1);
  assert.equal(result.lineKey, 'ME11-LHS');
  assert.equal(rows.length, 3, 'input array is not mutated');
});

check('deleting by a stale equal row still removes only the first twin', () => {
  const rows = [row('ME11', 'LHS'), row('ME11', 'LHS'), row('ME12', 'LHS')];
  const result = removeOneBuildMatrixRow(rows, row('ME11', 'LHS'));
  assert.equal(result.rows.length, 2);
  assert.equal(result.remainingLineCount, 1);
});

check('deleting the only row of a line leaves nothing behind', () => {
  const rows = [row('ME11', 'LHS'), row('ME11', 'RHS')];
  const result = removeOneBuildMatrixRow(rows, rows[0]);
  assert.equal(result.rows.length, 1);
  assert.equal(result.remainingLineCount, 0);
});

check('a missing row removes nothing', () => {
  const rows = [row('ME11', 'LHS')];
  const result = removeOneBuildMatrixRow(rows, row('ME99', 'LHS'));
  assert.equal(result.removed, null);
  assert.equal(result.rows.length, 1);
});

check('a new line may not land on an existing key', () => {
  const rows = [row('ME11', 'LHS'), row('ME11', 'RHS')];
  assert.equal(hasDuplicateBuildMatrixRow(rows, 'ME11-LHS', -1), true);
  assert.equal(hasDuplicateBuildMatrixRow(rows, 'ME12-LHS', -1), false);
});

check('editing a row in place is not a duplicate of itself', () => {
  const rows = [row('ME11', 'LHS'), row('ME11', 'RHS')];
  assert.equal(hasDuplicateBuildMatrixRow(rows, 'ME11-LHS', 0), false);
  assert.equal(hasDuplicateBuildMatrixRow(rows, 'ME11-RHS', 0), true);
});

check('an edited twin still collides with the twin that stays', () => {
  const rows = [row('ME11', 'LHS'), row('ME11', 'LHS')];
  assert.equal(hasDuplicateBuildMatrixRow(rows, 'ME11-LHS', 0), true);
});

// --- Handler wiring (static) -------------------------------------------------
const appSrc = readFileSync(join(ROOT, 'Part2_App.html'), 'utf8');
const modalSrc = readFileSync(join(ROOT, 'Part4_ViewsB.html'), 'utf8');

check('delete removes one row and keeps dossiers while a twin remains', () => {
  const handler = appSrc.slice(
    appSrc.indexOf('const handleDeleteBuildMatrixRow'),
    appSrc.indexOf('const handleSaveScheduleOverride')
  );
  assert.match(handler, /removeOneBuildMatrixRow\(p\.buildMatrix/);
  assert.match(handler, /if \(snapshot\.remainingLineCount === 0\)/);
  assert.ok(!handler.includes('.filter('), 'delete no longer filters by key');
});

check('save refuses a key another row carries and edits one instance only', () => {
  const handler = appSrc.slice(
    appSrc.indexOf('const handleSaveBuildMatrixRow'),
    appSrc.indexOf('const handleDeleteBuildMatrixRow')
  );
  assert.match(handler, /hasDuplicateBuildMatrixRow\(project\.buildMatrix, newKey, editIndex\)/);
  assert.match(handler, /rows\.map\(\(r, i\) => \(i === targetIndex \? nextRow : r\)\)/);
});

check('the delete confirmation says a duplicate keeps its gate records', () => {
  assert.match(modalSrc, /remaining line keeps its gate records/);
});

console.log(`\n${checks} checks passed.`);
