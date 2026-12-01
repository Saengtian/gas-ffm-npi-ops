/**
 * Readings taken before a CTQ's current limits took effect must not be silently
 * judged against those limits. The spec model already records effectiveFrom; the
 * Cpk path (identifyCpkDistribution) now honours it, so a reading dated before
 * the limits were in force comes back as no_fit instead of a capability number.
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
    'identifyCpkDistribution: typeof identifyCpkDistribution !== "undefined" ? identifyCpkDistribution : undefined,' +
    'cpkSkippedReason: typeof cpkSkippedReason !== "undefined" ? cpkSkippedReason : undefined' +
    '});'
)(moduleObj, moduleObj.exports);

const { identifyCpkDistribution, cpkSkippedReason } = moduleObj.exports;
assert.equal(typeof identifyCpkDistribution, 'function', 'identifyCpkDistribution is missing');

let checks = 0;
const check = (label, fn) => {
  fn();
  checks += 1;
  console.log(`PASS ${label}`);
};

function normalish(seed, n) {
  // Deterministic normal-ish sample around 10 with small spread.
  const out = [];
  let s = seed;
  for (let i = 0; i < n; i += 1) {
    s = (s * 9301 + 49297) % 233280;
    out.push(10 + (s / 233280 - 0.5) * 0.4);
  }
  return out;
}

const values = normalish(1, 40);

check('a reading predating the limits is not judged against them', () => {
  const record = {
    id: 'ROW-OLD',
    model: 'MODEL-TEST',
    phase: 'P1',
    config: 'CFG-TEST',
    side: 'RHS',
    specId: 'SPEC-TEST',
    date: '2024-03-01',
    mean: 10,
    stdDev: 0.1,
    sampleSize: values.length,
    rawValues: values.slice()
  };
  const spec = {
    id: 'SPEC-TEST',
    specType: 'two-sided',
    lsl: 8,
    usl: 12,
    cpkTarget: 1.33,
    limitsProvisional: false,
    effectiveFrom: '2024-06-01'
  };
  const out = identifyCpkDistribution(record, spec);
  assert.equal(out.status, 'no_fit', 'predating reading must not be scored');
  assert.equal(out.cpk, null, 'no capability number for a predating reading');
  assert.equal(out.cp, null);
  assert.equal(out.ppm, null);
  assert.match(out.reason, /predates the limits in force/, 'reason must explain the predating');
  assert.equal(cpkSkippedReason(out), 'no acceptable fit');
});

check('a reading on or after the effective date is judged normally', () => {
  const record = {
    id: 'ROW-NEW',
    model: 'MODEL-TEST',
    phase: 'P1',
    config: 'CFG-TEST',
    side: 'RHS',
    specId: 'SPEC-TEST',
    date: '2024-07-01',
    mean: 10,
    stdDev: 0.1,
    sampleSize: values.length,
    rawValues: values.slice()
  };
  const spec = {
    id: 'SPEC-TEST',
    specType: 'two-sided',
    lsl: 8,
    usl: 12,
    cpkTarget: 1.33,
    limitsProvisional: false,
    effectiveFrom: '2024-06-01'
  };
  const out = identifyCpkDistribution(record, spec);
  assert.equal(out.status, 'ok', 'a post-effective reading should be scored');
  assert.ok(Number.isFinite(out.cpk), 'capability number must be present');
});

check('mid-program limit change: old readings use the old limits, not the new ones', () => {
  // Revision 1: effective 2024-01-01, loose limits (8..12).
  // Revision 2: effective 2024-06-01, tight limits (9.5..10.5).
  // A reading from March (before rev 2) with values straddling 9.5..10.5 must
  // NOT be silently judged against rev 2's tight limits.
  const tightValues = normalish(2, 40).map((v) => 9.8 + (v - 10) * 0.5); // ~9.8 ± small
  const record = {
    id: 'ROW-MID',
    model: 'MODEL-TEST',
    phase: 'P1',
    config: 'CFG-TEST',
    side: 'RHS',
    specId: 'SPEC-TEST',
    date: '2024-03-15',
    mean: 9.8,
    stdDev: 0.1,
    sampleSize: tightValues.length,
    rawValues: tightValues.slice()
  };
  // Passing the raw spec (current = rev 2 tight limits) without resolving by
  // date: the Cpk path must refuse to score against limits not yet in force.
  const spec = {
    id: 'SPEC-TEST',
    specType: 'two-sided',
    lsl: 9.5,
    usl: 10.5,
    cpkTarget: 1.33,
    limitsProvisional: false,
    effectiveFrom: '2024-06-01'
  };
  const out = identifyCpkDistribution(record, spec);
  assert.equal(out.cpk, null, 'must not score against limits not yet in force');
  assert.equal(out.status, 'no_fit');
});

check('no effectiveFrom on the spec: behaviour is unchanged (no spurious refusal)', () => {
  const record = {
    id: 'ROW-LEGACY',
    model: 'MODEL-TEST',
    phase: 'P1',
    config: 'CFG-TEST',
    side: 'RHS',
    specId: 'SPEC-TEST',
    date: '2024-03-01',
    mean: 10,
    stdDev: 0.1,
    sampleSize: values.length,
    rawValues: values.slice()
  };
  const spec = {
    id: 'SPEC-TEST',
    specType: 'two-sided',
    lsl: 8,
    usl: 12,
    cpkTarget: 1.33,
    limitsProvisional: false
  };
  const out = identifyCpkDistribution(record, spec);
  assert.equal(out.status, 'ok', 'legacy specs without effectiveFrom must still score');
  assert.ok(Number.isFinite(out.cpk));
});

console.log(`\n${checks} checks passed`);
