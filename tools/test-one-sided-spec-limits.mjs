/**
 * A one-sided Master Specification must keep only the limit it uses.
 *
 * Upper-only specs used to store the unused LSL as 0 (and lower-only specs the
 * unused USL), which made the UI show two limits and let capability maths treat
 * them as two-sided. These tests exercise the real pure helpers from
 * Part1_Data.html and the source of the edit form.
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
    'normalizeSpecLimits: typeof normalizeSpecLimits !== "undefined" ? normalizeSpecLimits : undefined,' +
    'cpkSpecLimitFlags: typeof cpkSpecLimitFlags !== "undefined" ? cpkSpecLimitFlags : undefined,' +
    'computeCapabilityStats: typeof computeCapabilityStats !== "undefined" ? computeCapabilityStats : undefined,' +
    'cpkNominalReference: typeof cpkNominalReference !== "undefined" ? cpkNominalReference : undefined,' +
    'specLimitsDiffer: typeof specLimitsDiffer !== "undefined" ? specLimitsDiffer : undefined' +
    '});'
)(moduleObj, moduleObj.exports);
const { normalizeSpecLimits, cpkSpecLimitFlags, computeCapabilityStats, cpkNominalReference, specLimitsDiffer } = moduleObj.exports;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

const hasFunction = (name, fn) =>
  assert.equal(typeof fn, 'function', `${name} is missing from Part1_Data.html`);

test('normalizeSpecLimits keeps only the upper limit on an upper-only spec', () => {
  hasFunction('normalizeSpecLimits', normalizeSpecLimits);
  assert.deepEqual(normalizeSpecLimits('upper', 0, '0.06'), {
    specType: 'upper',
    lsl: null,
    usl: 0.06
  });
  assert.deepEqual(normalizeSpecLimits('upper', '', 12), {
    specType: 'upper',
    lsl: null,
    usl: 12
  });
});

test('normalizeSpecLimits keeps only the lower limit on a lower-only spec', () => {
  hasFunction('normalizeSpecLimits', normalizeSpecLimits);
  assert.deepEqual(normalizeSpecLimits('lower', 8.8, 1), {
    specType: 'lower',
    lsl: 8.8,
    usl: null
  });
});

test('normalizeSpecLimits keeps both limits on a two-sided spec', () => {
  hasFunction('normalizeSpecLimits', normalizeSpecLimits);
  assert.deepEqual(normalizeSpecLimits('two-sided', '8', '12'), {
    specType: 'two-sided',
    lsl: 8,
    usl: 12
  });
});

test('normalizeSpecLimits resolves a legacy one-sided spec by the limit present', () => {
  hasFunction('normalizeSpecLimits', normalizeSpecLimits);
  assert.deepEqual(normalizeSpecLimits('one-sided', null, 0.06), {
    specType: 'upper',
    lsl: null,
    usl: 0.06
  });
  assert.deepEqual(normalizeSpecLimits('one-sided', 8.8, null), {
    specType: 'lower',
    lsl: 8.8,
    usl: null
  });
});

test('cpkSpecLimitFlags ignores a stray LSL stored on an upper-only spec', () => {
  hasFunction('cpkSpecLimitFlags', cpkSpecLimitFlags);
  const flags = cpkSpecLimitFlags({ specType: 'upper', lsl: 0, usl: 0.06 });
  assert.equal(flags.hasLsl, false, 'upper-only must not report a lower limit');
  assert.equal(flags.hasUsl, true);
  assert.equal(flags.lsl, null);
  assert.equal(flags.usl, 0.06);
});

test('cpkSpecLimitFlags ignores a stray LSL on a legacy one-sided spec', () => {
  hasFunction('cpkSpecLimitFlags', cpkSpecLimitFlags);
  const flags = cpkSpecLimitFlags({ specType: 'one-sided', lsl: 0, usl: 0.06 });
  assert.equal(flags.hasLsl, false, 'legacy one-sided must resolve to upper-only');
  assert.equal(flags.hasUsl, true);
});

test('cpkSpecLimitFlags ignores a stray USL stored on a lower-only spec', () => {
  hasFunction('cpkSpecLimitFlags', cpkSpecLimitFlags);
  const flags = cpkSpecLimitFlags({ specType: 'lower', lsl: 8.8, usl: 1 });
  assert.equal(flags.hasLsl, true);
  assert.equal(flags.hasUsl, false, 'lower-only must not report an upper limit');
  assert.equal(flags.usl, null);
});

test('upper-only capability reports no Cpl and no two-sided Cp', () => {
  hasFunction('computeCapabilityStats', computeCapabilityStats);
  const stats = computeCapabilityStats(
    { mean: 0.03, stdDev: 0.01, sampleSize: 32 },
    { specType: 'upper', lsl: 0, usl: 0.06 }
  );
  assert.equal(stats.cpl, null, 'upper-only has no Cpl');
  assert.equal(stats.cp, null, 'a one-sided spec has no two-sided Cp');
  assert.ok(Number.isFinite(stats.cpu));
});

test('a legacy one-sided spec with a stray LSL is still judged upper-only', () => {
  hasFunction('computeCapabilityStats', computeCapabilityStats);
  const stats = computeCapabilityStats(
    { mean: 0.03, stdDev: 0.01, sampleSize: 32 },
    { specType: 'one-sided', lsl: 0, usl: 0.06 }
  );
  assert.equal(stats.cpl, null);
  assert.equal(stats.cp, null);
  assert.ok(Number.isFinite(stats.cpu));
});

test('the reference line is labelled Target, not Nominal', () => {
  hasFunction('cpkNominalReference', cpkNominalReference);
  const ref = cpkNominalReference({ nominal: 10 }, 8, 12);
  assert.equal(ref.label, 'Target');
  assert.equal(ref.value, 10);
});

test('the English UI label for nominal is Target', () => {
  assert.match(
    html,
    /'ui\.nominal': 'Target'/,
    "Part1_Data.html should label 'ui.nominal' as 'Target'"
  );
});

test('the master-spec table no longer prints a fake LSL for upper-only specs', () => {
  const table = readFileSync(join(ROOT, 'Part3_ViewsA.html'), 'utf8');
  assert.doesNotMatch(table, /0 \(1-sided\)/, 'the LSL column must show a dash, not 0');
});

test('the edit form hides the limit the selected spec type does not use', () => {
  const modal = readFileSync(join(ROOT, 'Part4_ViewsB.html'), 'utf8');
  assert.match(
    modal,
    /form\.specType !== 'upper' &&/,
    'the LSL field should only render when the spec is not upper-only'
  );
  assert.match(
    modal,
    /form\.specType !== 'lower' &&/,
    'the USL field should only render when the spec is not lower-only'
  );
});

test('a lower-only spec has no target reference line', () => {
  hasFunction('cpkNominalReference', cpkNominalReference);
  const ref = cpkNominalReference({ nominal: 0, specType: 'lower', lsl: 0.15, usl: null }, 0.15, null);
  assert.equal(ref.value, null, 'lower-only must not draw a target');
  assert.equal(ref.fromSpec, false);
});

test('a lower-only spec saved without a target does not look like a limit change', () => {
  hasFunction('specLimitsDiffer', specLimitsDiffer);
  const legacy = { specType: 'lower', lsl: 0.15, nominal: 0.2, usl: null, cpkTarget: 1.33, limitsProvisional: false };
  const saved = { specType: 'lower', lsl: 0.15, nominal: null, usl: null, cpkTarget: 1.33, limitsProvisional: false };
  assert.equal(specLimitsDiffer(legacy, saved), false, 'dropping the unused nominal must not create a revision');
  assert.equal(specLimitsDiffer(legacy, { ...saved, lsl: 0.2 }), true, 'a real LSL change must still create a revision');
});

test('the edit form and chart hide Target for a lower-only spec', () => {
  const modal = readFileSync(join(ROOT, 'Part4_ViewsB.html'), 'utf8');
  assert.match(
    modal,
    /form\.specType !== 'lower' && \(\s*<div>\s*<label[^>]*>\{tr\('ui\.nominal'\)\}<\/label>/,
    'the Target field should only render when the spec is not lower-only'
  );
  assert.match(
    modal,
    /flagged\.specType !== 'lower' && \(\s*<div>\s*<span[^>]*>\{tr\('ui\.nominal'\)\}<\/span>/,
    'the chart Target block should only render when the spec is not lower-only'
  );
});
