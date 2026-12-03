/**
 * computeProgramGateDependency rolls a program's per-line gate dossiers into the one
 * status its rail, the gate centre and the sign-off flow print. These tests pin every
 * branch, with the `Partial` case first among them: a gate where some lines are cleared
 * and the rest untouched used to read `In Review`, which reported review work nobody
 * had started, and the status it now returns has to keep its own deliberate badge
 * colour rather than falling through to the neutral fallback.
 *
 * Order of precedence, as the function implements it: an all-cleared gate is Approved,
 * any blocked line makes the gate Blocked, any line actually in review (or conditional)
 * makes it In Review, some-but-not-all cleared with nothing in review is Partial, and a
 * gate nobody has touched is Pending. A status string the gate dossiers do not use is
 * treated as untouched.
 */
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ESBUILD_LOCAL = join(ROOT, 'node_modules', 'esbuild', 'lib', 'main.js');
const there = (path) => existsSync(path);
if (!there(ESBUILD_LOCAL)) {
  throw new Error('esbuild is missing. Run `npm install` in the project root, then re-run this test.');
}
const esbuild = await import(pathToFileURL(ESBUILD_LOCAL).href);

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
    'computeProgramGateDependency: typeof computeProgramGateDependency !== "undefined" ? computeProgramGateDependency : undefined,' +
    'STATUS_BADGE_CLASSES: typeof STATUS_BADGE_CLASSES !== "undefined" ? STATUS_BADGE_CLASSES : undefined,' +
    'STATUS_BADGE_FALLBACK: typeof STATUS_BADGE_FALLBACK !== "undefined" ? STATUS_BADGE_FALLBACK : undefined' +
    '});'
)(moduleObj, moduleObj.exports);

const { computeProgramGateDependency, STATUS_BADGE_CLASSES, STATUS_BADGE_FALLBACK } = moduleObj.exports;

let checks = 0;
const check = (label, fn) => {
  fn();
  checks += 1;
  console.log(`PASS ${label}`);
};

const GATE = 'MBO';

/** Four Config × Side lines, each named by the key the gate dossiers are filed under. */
const project = (rows = ['ME11', 'ME12', 'ME13', 'ME14']) => ({
  id: 'PRG-X4151',
  model: 'X4151',
  side: 'RHS',
  buildMatrix: rows.map((config) => ({ config, side: 'RHS' }))
});

const dossiers = (statuses) =>
  Object.keys(statuses).reduce((map, key) => {
    map[key] = { [GATE]: { status: statuses[key] } };
    return map;
  }, {});

const roll = (statuses, rows) =>
  computeProgramGateDependency(project(rows), GATE, statuses ? dossiers(statuses) : {});

check('Partial: two of four lines cleared, nothing in review (the case the rail got wrong)', () => {
  const result = roll({ 'ME11-RHS': 'Approved', 'ME12-RHS': 'Approved' });
  assert.equal(result.status, 'Partial');
  assert.equal(result.approvedCount, 2);
  assert.equal(result.totalCount, 4);
  assert.deepEqual(result.blockedLines, []);
  assert.deepEqual(result.activeLines, []);
});

check('Partial: one cleared line of four is still Partial, not In Review', () => {
  assert.equal(roll({ 'ME11-RHS': 'Approved' }).status, 'Partial');
});

check('Partial: a status the dossiers do not use counts as untouched', () => {
  const result = roll({ 'ME11-RHS': 'Approved', 'ME12-RHS': 'Signed some other way' });
  assert.equal(result.status, 'Partial');
  assert.equal(result.approvedCount, 1);
});

check('Approved: every line cleared', () => {
  const result = roll({
    'ME11-RHS': 'Approved',
    'ME12-RHS': 'Approved',
    'ME13-RHS': 'Approved',
    'ME14-RHS': 'Approved'
  });
  assert.equal(result.status, 'Approved');
  assert.equal(result.approvedCount, 4);
  assert.equal(result.totalCount, 4);
});

check('In Review outranks Partial: one line under review, two cleared', () => {
  const result = roll({
    'ME11-RHS': 'Approved',
    'ME12-RHS': 'Approved',
    'ME13-RHS': 'In Review'
  });
  assert.equal(result.status, 'In Review');
  assert.deepEqual(result.activeLines, ['ME13-RHS']);
});

check('Conditional counts as review work, so the gate reads In Review', () => {
  const result = roll({ 'ME11-RHS': 'Conditional' });
  assert.equal(result.status, 'In Review');
  assert.deepEqual(result.activeLines, ['ME11-RHS']);
});

check('Blocked outranks everything except a fully cleared gate', () => {
  const result = roll({
    'ME11-RHS': 'Approved',
    'ME12-RHS': 'Approved',
    'ME13-RHS': 'Approved',
    'ME14-RHS': 'Blocked'
  });
  assert.equal(result.status, 'Blocked');
  assert.deepEqual(result.blockedLines, ['ME14-RHS']);
  assert.equal(result.approvedCount, 3);
});

check('Pending: no dossier signed on any line', () => {
  const result = roll({});
  assert.equal(result.status, 'Pending');
  assert.equal(result.approvedCount, 0);
  assert.equal(result.totalCount, 4);
});

check('Pending: a program with no Config × Side lines at all', () => {
  const result = computeProgramGateDependency(project([]), GATE, {});
  assert.deepEqual(result, {
    status: 'Pending',
    approvedCount: 0,
    totalCount: 0,
    blockedLines: [],
    activeLines: []
  });
});

check('A line list filtered to one side still counts only that side', () => {
  const sidesProject = {
    id: 'PRG-X4151',
    model: 'X4151',
    side: 'RHS',
    buildMatrix: [
      { config: 'ME11', side: 'RHS' },
      { config: 'ME11', side: 'LHS' }
    ]
  };
  const result = computeProgramGateDependency(sidesProject, GATE, {
    'ME11-RHS': { [GATE]: { status: 'Approved' } },
    'ME11-LHS': { [GATE]: { status: 'Pending' } }
  });
  assert.equal(result.status, 'Partial');
  assert.equal(result.approvedCount, 1);
  assert.equal(result.totalCount, 2);
});

/**
 * A status with no badge entry renders in the neutral fallback, which reads as
 * "no status" instead of as the status itself — exactly what `Partial` did when it
 * first landed. Every status the rollup can return therefore has to have a colour of
 * its own, and that colour has to be one a reader can tell apart from its neighbours.
 */
check('Every status the rollup can return has its own badge colour', () => {
  const produced = ['Pending', 'Approved', 'Blocked', 'In Review', 'Partial'];
  produced.forEach((status) => {
    assert.ok(
      STATUS_BADGE_CLASSES[status],
      `${status} has no STATUS_BADGE_CLASSES entry and would render in the fallback`
    );
  });
});

check('Partial badges as the graphite tone', () => {
  const partial = STATUS_BADGE_CLASSES.Partial;
  assert.notEqual(partial, STATUS_BADGE_FALLBACK);
  assert.notEqual(partial, STATUS_BADGE_CLASSES['In Review']);
  assert.notEqual(partial, STATUS_BADGE_CLASSES.Pending);
  assert.notEqual(partial, STATUS_BADGE_CLASSES.Approved);
  // Graphite: under way, nothing waiting on a reviewer. Green says done, amber says review.
  assert.doesNotMatch(partial, /bg-blue-50/, 'state must not wear the selection accent');
  assert.match(partial, /bg-slate-200/, 'Partial wears the graphite tone');
});

check('An unknown status still falls back rather than printing unstyled', () => {
  assert.equal(STATUS_BADGE_CLASSES['Not a status'], undefined);
  assert.match(STATUS_BADGE_FALLBACK, /bg-slate-100/);
});

console.log(`\n${checks} checks passed`);
