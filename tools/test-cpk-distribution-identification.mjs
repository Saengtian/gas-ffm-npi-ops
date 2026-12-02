/**
 * Capability must be identified from the raw readings of the referenced record.
 *
 * A summary-only upload has no distribution to identify, a small sample cannot
 * support a fit, and data that fails normality must never get a normal-formula
 * Cpk. These tests exercise the real pure helper from Part1_Data.html.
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
const viewsBSource = readFileSync(join(ROOT, 'Part4_ViewsB.html'), 'utf8');
const viewsASource = readFileSync(join(ROOT, 'Part3_ViewsA.html'), 'utf8');
const appSource = readFileSync(join(ROOT, 'Part2_App.html'), 'utf8');
const chartModalSource = viewsBSource.slice(
  viewsBSource.indexOf('function ProcessCapabilityChartModal('),
  viewsBSource.indexOf('function MasterSpecModal(')
);
const compareModalSource = viewsBSource.slice(
  viewsBSource.indexOf('function CpkDistributionCompareModal('),
  viewsBSource.indexOf('function ProcessCapabilityChartModal(')
);
/** The `{ … }` literal that starts at the first `{` after `marker`, braces matched. */
function objectLiteralAfter(text, marker) {
  const start = text.indexOf(marker);
  if (start === -1) throw new Error(`literal not found: ${marker}`);
  const open = text.indexOf('{', start);
  let depth = 0;
  let inString = null;
  for (let i = open; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (char === '\\') i += 1;
      else if (char === inString) inString = null;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') inString = char;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(open, i + 1);
    }
  }
  throw new Error(`unclosed literal: ${marker}`);
}

// Each compare-chart row is painted from CPK_CHART_COLORS[row.tone.key], so a
// tone without an entry throws on `.stroke` and takes the whole chart down. The
// tone table is assignments of palette shades, so it is read with the palette in
// scope rather than by matching hex pairs in the text.
const chartPaletteLiteral = objectLiteralAfter(viewsBSource, 'const CPK_CHART_PALETTE = {');
const chartColorsBlock = objectLiteralAfter(viewsBSource, 'const CPK_CHART_COLORS = {');
const chartInkBlock = objectLiteralAfter(viewsBSource, 'const CPK_CHART_INK = {');
const chartPalette = new Function(`return ${chartPaletteLiteral}`)();
const chartColors = new Function('CPK_CHART_PALETTE', `return ${chartColorsBlock}`)(chartPalette);
const chartInk = new Function(`return ${chartInkBlock}`)();
const chartColorKeys = Object.keys(chartColors);

// Bundle order: Part1 helpers are globals to Part3, so load them in one scope.
const combined = [scriptBody('Part1_Data.html'), scriptBody('Part3_ViewsA.html')].join('\n');
const { code } = esbuild.transformSync(combined, { loader: 'jsx', format: 'cjs', target: 'es2019' });
const moduleObj = { exports: {} };
new Function(
  'module',
  'exports',
  code +
    '\nObject.assign(module.exports, {' +
    'identifyCpkDistribution: typeof identifyCpkDistribution !== "undefined" ? identifyCpkDistribution : undefined,' +
    'computeCapabilityStats: typeof computeCapabilityStats !== "undefined" ? computeCapabilityStats : undefined,' +
    'summarizeCpkCapability: typeof summarizeCpkCapability !== "undefined" ? summarizeCpkCapability : undefined,' +
    'hasProvisionalLimits: typeof hasProvisionalLimits !== "undefined" ? hasProvisionalLimits : undefined,' +
    'buildCpkCell: typeof buildCpkCell !== "undefined" ? buildCpkCell : undefined,' +
    'summarizeCpkCells: typeof summarizeCpkCells !== "undefined" ? summarizeCpkCells : undefined,' +
    'cpkSkippedReason: typeof cpkSkippedReason !== "undefined" ? cpkSkippedReason : undefined,' +
    'cpkSkippedReasons: typeof cpkSkippedReasons !== "undefined" ? cpkSkippedReasons : undefined,' +
    'getCpkNoResultTone: typeof getCpkNoResultTone !== "undefined" ? getCpkNoResultTone : undefined,' +
    'getProvisionalLimitTone: typeof getProvisionalLimitTone !== "undefined" ? getProvisionalLimitTone : undefined,' +
    'getReferenceCpkTone: typeof getReferenceCpkTone !== "undefined" ? getReferenceCpkTone : undefined,' +
    'cpkDisplayState: typeof cpkDisplayState !== "undefined" ? cpkDisplayState : undefined,' +
    'getCpkTone: typeof getCpkTone !== "undefined" ? getCpkTone : undefined,' +
    'formatCpkSkippedReasons: typeof formatCpkSkippedReasons !== "undefined" ? formatCpkSkippedReasons : undefined,' +
    'cleanCpkRawValues: typeof cleanCpkRawValues !== "undefined" ? cleanCpkRawValues : undefined,' +
    'cpkSampleQuantile: typeof cpkSampleQuantile !== "undefined" ? cpkSampleQuantile : undefined' +
    '});'
)(moduleObj, moduleObj.exports);
const {
  identifyCpkDistribution,
  computeCapabilityStats,
  hasProvisionalLimits,
  buildCpkCell,
  summarizeCpkCells,
  cpkSkippedReason,
  cpkSkippedReasons,
  getCpkNoResultTone,
  getProvisionalLimitTone,
  getReferenceCpkTone,
  cpkDisplayState,
  getCpkTone,
  formatCpkSkippedReasons,
  cleanCpkRawValues,
  cpkSampleQuantile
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

// Deterministic pseudo-random generator so the statistical cases are stable.
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalish(seed, n, mean = 0, sd = 1) {
  const rand = seededRandom(seed);
  const out = [];
  while (out.length < n) {
    const u1 = Math.max(rand(), Number.MIN_VALUE);
    const u2 = rand();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    out.push(mean + sd * z);
  }
  return out;
}

function lognormalish(seed, n, sigma = 0.8) {
  return normalish(seed, n, 0, 1).map((z) => Math.exp(sigma * z));
}

function recordWith(values, overrides = {}) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, values.length - 1);
  return Object.assign(
    {
      id: 'ROW',
      model: 'MODEL-TEST',
      phase: 'P1',
      config: 'CFG-TEST',
      side: 'RHS',
      specId: 'SPEC-TEST',
      date: '2026-11-30',
      mean,
      stdDev: Math.sqrt(variance),
      sampleSize: values.length,
      rawValues: values.slice()
    },
    overrides
  );
}

const spec = (overrides = {}) =>
  Object.assign(
    {
      id: 'SPEC-TEST',
      specType: 'two-sided',
      lsl: 8,
      usl: 12,
      cpkTarget: 1.33,
      limitsProvisional: false
    },
    overrides
  );

function assertInterface(out) {
  for (const key of [
    'status', 'reason', 'method', 'distribution', 'normality', 'fit',
    'cpk', 'cp', 'ppm', 'mean', 'stdDev', 'sampleSize', 'values', 'curve', 'counted'
  ]) {
    assert.ok(Object.hasOwn(out, key), `missing result field ${key}`);
  }
  assert.equal(out.normality.test, 'Anderson-Darling');
  assert.equal(out.normality.alpha, 0.05);
}

test('normal raw data is identified as Normal and uses normal-formula Cpk', () => {
  assert.equal(typeof identifyCpkDistribution, 'function', 'identifyCpkDistribution is missing');
  const values = normalish(103, 200, 10, 0.4);
  const out = identifyCpkDistribution(recordWith(values), spec());
  assertInterface(out);
  assert.equal(out.status, 'ok');
  assert.equal(out.distribution, 'Normal');
  assert.equal(out.method, 'normal');
  assert.equal(out.normality.isNormal, true);
  assert.equal(out.originalSampleSize, 200, 'original sample size unchanged');
  assert.ok(out.sampleSize <= 200, `sample size after cleaning <= original (got ${out.sampleSize})`);
  assert.equal(out.values.length, out.sampleSize);
  assert.ok(out.cpk > 1.33, `expected capable Cpk, got ${out.cpk}`);
  assert.ok(out.ppm !== null);
  assert.equal(out.counted, true);
  assert.equal(typeof out.curve.pdf, 'function');
});

test('cleanCpkRawValues applies the Tukey inner fence and reports what it removed', () => {
  const cleaned = cleanCpkRawValues([10, 10.1, 9.9, 10.2, 10.05, 100]);
  assert.equal(cleaned.originalSize, 6);
  assert.equal(cleaned.removedCount, 1, 'extreme outlier removed');
  assert.deepEqual(cleaned.removedValues, [100]);
  assert.equal(cleaned.values.length, 5);
});

test('cleanCpkRawValues keeps all values for tiny samples and degenerate spreads', () => {
  assert.deepEqual(cleanCpkRawValues([1, 2, 3]).values, [1, 2, 3]);
  assert.equal(cleanCpkRawValues([1, 2, 3]).removedCount, 0);
  assert.deepEqual(cleanCpkRawValues([5, 5, 5, 5]).values, [5, 5, 5, 5]);
  assert.equal(cleanCpkRawValues([5, 5, 5, 5]).removedCount, 0);
  assert.deepEqual(cleanCpkRawValues([]).values, []);
});

test('cleanCpkRawValues keeps all values when removal would leave fewer than four', () => {
  // Removing the extreme value would leave only three readings: keep everything.
  const cleaned = cleanCpkRawValues([1, 2, 3, 1000]);
  assert.equal(cleaned.removedCount, 0, 'removal skipped — kept sample would fall below four');
  assert.deepEqual(cleaned.values, [1, 2, 3, 1000]);
});

test('identifyCpkDistribution removes Tukey outliers before fitting and reports both sizes', () => {
  const noisy = normalish(505, 40, 10, 0.4);
  const values = noisy.concat([5000]);
  const out = identifyCpkDistribution(recordWith(values), spec());
  assertInterface(out);
  assert.equal(out.status, 'ok', 'cleaned data must still identify a distribution');
  assert.equal(out.originalSampleSize, 41, 'original uploaded size is reported');
  assert.equal(out.cleanedCount, 1, 'single extreme outlier removed');
  assert.equal(out.values.length, 40, 'capability is computed from cleaned readings');
  assert.ok(out.values.every((v) => Math.abs(v - 10) < 20), 'outlier excluded from plotted values');
  assert.ok(out.cpk > 1, 'cleaned-normal data should be capable');
});

test('right-skewed raw data is not reported as normal-formula capability', () => {
  const values = lognormalish(202, 240, 0.8);
  const record = recordWith(values);
  const upperSpec = spec({ lsl: null, usl: 4, specType: 'one-sided' });
  const out = identifyCpkDistribution(record, upperSpec);
  assertInterface(out);
  assert.equal(out.status, 'ok');
  assert.equal(out.normality.isNormal, false, 'skewed data must fail the normality check');
  assert.notEqual(out.distribution, 'Normal');
  assert.equal(out.method, 'percentile');
  assert.ok(['Lognormal', 'Weibull', 'Gamma', 'Exponential'].includes(out.distribution));

  const naive = computeCapabilityStats(record, upperSpec);
  assert.ok(Number.isFinite(naive.cpk));
  assert.ok(
    Math.abs(out.cpk - naive.cpk) > 0.01,
    `percentile Cpk ${out.cpk} must differ from naive normal Cpk ${naive.cpk}`
  );
  assert.ok(out.ppm !== null);
  assert.equal(out.counted, true);
});

test('a lower one-sided spec reports capability from the lower tail only', () => {
  const values = normalish(203, 200, 10, 0.4);
  const lowerSpec = spec({ lsl: 8.8, usl: null, specType: 'lower' });
  const out = identifyCpkDistribution(recordWith(values), lowerSpec);
  assertInterface(out);
  assert.equal(out.status, 'ok');
  assert.equal(out.distribution, 'Normal');
  assert.equal(out.method, 'normal');
  assert.ok(Number.isFinite(out.cpk));
  assert.equal(out.cp, null, 'a one-sided spec has no two-sided Cp');
  assert.ok(out.ppm !== null);
});

test('positive data can still fail every candidate distribution', () => {
  // A positive two-point mixture: normality fails and every positive-support
  // candidate is rejected by Anderson-Darling. We still select the best
  // (least unsuitable) fit and report capability as unverified.
  const values = [...Array(35).fill(1), ...Array(35).fill(10)];
  const out = identifyCpkDistribution(recordWith(values), spec({ lsl: 0.1, usl: 200 }));
  assertInterface(out);
  assert.equal(out.status, 'ok');
  assert.notEqual(out.distribution, null, 'best distribution must still be identified');
  assert.equal(out.method, 'percentile');
  assert.ok(out.fit.candidates.length > 0, 'candidate evidence must be reported');
  assert.ok(out.fit.candidates.every((candidate) => !candidate.passed), 'all candidates rejected');
  assert.equal(out.counted, true, 'a least-unsuitable percentile fit is still counted');
  assert.match(out.reason, /least unsuitable/i, 'reason must say the fit was the least unsuitable');
  assert.doesNotMatch(out.reason, /reference only/i, 'a counted fit must not claim it is reference only');
  assert.ok(out.remark, 'remark must explain the rejected candidates');
});

test('an unverified fallback shows in the matrix with no warning styling or wording', () => {
  const values = [
    ...normalish(404, 35, -12, 0.4),
    ...normalish(405, 35, 12, 0.4)
  ];
  const record = recordWith(values, { id: 'UNVERIFIED', config: 'CFG-UV' });
  const limits = spec({ lsl: -20, usl: 20 });
  const cell = buildCpkCell(record, limits);

  assert.equal(cell.counted, false, 'an unverified number must not be counted');
  assert.equal(cell.referenceOnly, true, 'the cell marks itself as shown-but-not-counted');
  assert.equal(cell.identification.fit.passed, false, 'the fit behind it was rejected');
  assert.ok(Number.isFinite(cell.displayCpk), 'the number is still shown');
  assert.equal(
    cell.tone.key,
    getCpkTone(cell.displayCpk).key,
    'the cell takes the ordinary Cpk tone, not a warning tone'
  );
  assert.notEqual(cell.tone.key, 'reference', 'the matrix keeps the value tone, not the reference tone');
  assert.match(cell.identification.reason, /shown for reference/i);
  assert.ok(cell.identification.remark, 'the reason must still be available to the chart');
  assert.equal(cell.stats.cpk, null, 'exported stats stay empty for an uncounted row');
  assert.doesNotMatch(viewsASource, /⚠ unverified/, 'the matrix must not render an unverified badge');

  const rollup = summarizeCpkCells([cell]);
  assert.equal(rollup.total, 0, 'an unverified row must not enter the pass-rate total');
  assert.equal(rollup.reference, 1, 'it is counted as a reference row, matching the colour in the grid');
  assert.equal(rollup.skipped, 0, 'it must not be reported as a row with no distribution');
  const refReason = formatCpkSkippedReasons(rollup.referenceReasons);
  assert.match(refReason, /shown for reference/i, 'the rollup must say why the row is excluded');
  assert.doesNotMatch(refReason, /unverified/i, 'the matrix footer must not use the unverified wording');

  const header = moduleObj.exports.summarizeCpkCapability([record], [limits]);
  assert.equal(header.reference, 1, 'the landing card reports it as reference, not as unidentified');
  assert.equal(header.skipped, 0);
  assert.equal(header.total, 0);
});

test('the fallback with provisional limits reports no number and stays uncounted', () => {
  const values = [
    ...normalish(404, 35, -12, 0.4),
    ...normalish(405, 35, 12, 0.4)
  ];
  const out = identifyCpkDistribution(
    recordWith(values),
    spec({ lsl: -20, usl: 20, limitsProvisional: true })
  );
  assertInterface(out);
  assert.equal(out.status, 'ok');
  assert.equal(out.distribution, 'Normal');
  assert.equal(out.cpk, null, 'provisional limits suppress the number');
  assert.equal(out.cp, null);
  assert.equal(out.ppm, null);
  assert.equal(out.counted, false);
  assert.match(out.reason, /provisional/i);
  assert.ok(out.remark, 'the rejected fit is still explained');
});

test('the fallback honours a one-sided limit', () => {
  const values = [
    ...normalish(404, 35, -12, 0.4),
    ...normalish(405, 35, 12, 0.4)
  ];
  const out = identifyCpkDistribution(
    recordWith(values),
    spec({ lsl: null, usl: 20, specType: 'upper' })
  );
  assertInterface(out);
  assert.equal(out.status, 'ok');
  assert.equal(out.distribution, 'Normal');
  assert.ok(Number.isFinite(out.cpk), 'the single limit still yields a Cpk');
  assert.equal(out.cp, null, 'a one-sided spec has no two-sided Cp');
  assert.equal(out.ppm, null, 'the fallout is not quoted even though the tail is known');
  assert.equal(out.counted, false, 'still informational');
});

test('summary-only record needs raw data and reports no capability', () => {
  const out = identifyCpkDistribution(
    { id: 'SUMMARY', specId: 'SPEC-TEST', mean: 10, stdDev: 0.4, sampleSize: 200 },
    spec()
  );
  assertInterface(out);
  assert.equal(out.status, 'needs_raw_data');
  assert.match(out.reason, /raw/i);
  assert.equal(out.cpk, null);
  assert.equal(out.cp, null);
  assert.equal(out.ppm, null);
  assert.equal(out.method, null);
  assert.equal(out.counted, false);
});

test('small raw sample is insufficient and reports no capability', () => {
  const values = normalish(303, 12, 10, 0.4);
  const out = identifyCpkDistribution(recordWith(values), spec());
  assertInterface(out);
  assert.equal(out.status, 'insufficient_data');
  assert.equal(out.originalSampleSize, 12, 'original sample size preserved');
  assert.equal(out.sampleSize, 10, 'cleaned sample size after outlier removal');
  assert.equal(out.cpk, null);
  assert.equal(out.ppm, null);
  assert.equal(out.counted, false);
  assert.equal(out.cleanedCount, 2, '2 outlier values removed');
});

test('no acceptable fit still reports a capability from the least unsuitable option', () => {
  // Bimodal values spanning negative and positive numbers: normality fails and
  // all positive-support families are skipped, so the normal approximation is the
  // only fit left. A number is still reported, flagged unverified.
  const values = [
    ...normalish(404, 35, -12, 0.4),
    ...normalish(405, 35, 12, 0.4)
  ];
  const out = identifyCpkDistribution(recordWith(values), spec({ lsl: -20, usl: 20 }));
  assertInterface(out);
  assert.equal(out.status, 'ok');
  assert.equal(out.normality.isNormal, false);
  assert.equal(out.distribution, 'Normal');
  assert.equal(out.method, 'normal');
  assert.ok(Number.isFinite(out.cpk), 'a capability must still be reported');
  assert.equal(out.cp, null, 'no Cp is quoted from an unverified approximation');
  assert.equal(out.ppm, null, 'no fallout figure is quoted from an unverified approximation');
  assert.equal(out.counted, false, 'a reference number must not be counted');
  assert.equal(out.fit.passed, false, 'the fit is reported, not accepted');
  assert.match(out.reason, /shown for reference/i);
  assert.ok(out.remark, 'the fallback must be explained');
  assert.ok(out.fit.candidates.every((candidate) => !candidate.passed));
  assert.ok(out.curve && typeof out.curve.pdf === 'function', 'the chart still gets a curve');
});

test('provisional limits identify a distribution but keep capability uncounted', () => {
  assert.equal(typeof hasProvisionalLimits, 'function', 'hasProvisionalLimits is missing');
  const out = identifyCpkDistribution(
    recordWith(normalish(103, 200, 10, 0.4)),
    spec({ limitsProvisional: true })
  );
  assertInterface(out);
  assert.equal(out.status, 'ok');
  assert.equal(out.distribution, 'Normal');
  assert.equal(out.counted, false);
  assert.equal(out.cpk, null, 'provisional limits must not expose a capability number');
  assert.equal(out.ppm, null);
  assert.equal(hasProvisionalLimits(spec({ limitsProvisional: true })), true);
});

test('existing capability and rollup helpers stay accessible for the caller', () => {
  assert.equal(typeof computeCapabilityStats, 'function');
  assert.equal(typeof moduleObj.exports.summarizeCpkCapability, 'function');
});

test('a non-normal raw record contributes a counted percentile capability', () => {
  assert.equal(typeof buildCpkCell, 'function', 'buildCpkCell is missing');
  assert.equal(typeof summarizeCpkCells, 'function', 'summarizeCpkCells is missing');
  const values = lognormalish(202, 240, 0.8);
  const record = recordWith(values, { id: 'NON-NORMAL', config: 'CFG-NN' });
  const limits = spec({ lsl: null, usl: 4, specType: 'one-sided' });
  const identified = identifyCpkDistribution(record, limits);

  const summary = moduleObj.exports.summarizeCpkCapability([record], [limits]);
  assert.equal(summary.skipped, 0, 'identified raw data must not be skipped');
  assert.equal(summary.total, 1);
  assert.equal(summary.green + summary.yellow + summary.orange, 1);

  const cell = buildCpkCell(record, limits);
  assert.equal(cell.counted, true);
  assert.equal(cell.identification.method, 'percentile');
  assert.equal(cell.displayCpk, identified.cpk);
  assert.equal(cell.identification.method, 'percentile', 'a non-normal cell is identified by percentile');
  assert.equal(cell.skippedReason, '');

  const rollup = summarizeCpkCells([cell]);
  assert.equal(rollup.total, 1);
  assert.equal(rollup.skipped, 0);
  assert.equal(rollup.green + rollup.yellow + rollup.orange, 1);
});

test('a summary-only row is skipped, not counted in any capability bucket or total', () => {
  const capable = recordWith(normalish(103, 200, 10, 0.4), { id: 'RAW', config: 'CFG-RAW' });
  const summaryOnly = Object.assign(recordWith([], { id: 'SUMMARY', config: 'CFG-SUM' }), {
    rawValues: undefined,
    mean: 10,
    stdDev: 0.4,
    sampleSize: 200
  });
  const limits = spec();

  const summary = moduleObj.exports.summarizeCpkCapability([capable, summaryOnly], [limits]);
  assert.equal(summary.total, 1, 'skipped rows must not enter the pass-rate denominator');
  assert.equal(summary.skipped, 1);
  assert.match(formatCpkSkippedReasons(summary.skippedReasons), /needs raw data/i);
  assert.equal(summary.green + summary.yellow + summary.orange, 1);

  const cells = [buildCpkCell(capable, limits), buildCpkCell(summaryOnly, limits)];
  const rollup = summarizeCpkCells(cells);
  assert.equal(rollup.total, 1);
  assert.equal(rollup.skipped, 1);
  assert.equal(rollup.provisional, 0);

  const skippedCell = cells[1];
  assert.equal(skippedCell.counted, false);
  assert.equal(skippedCell.displayCpk, null, 'no capability number may be shown');
  assert.match(skippedCell.skippedReason, /needs raw data/i);
  assert.equal(skippedCell.tone.key, 'skipped', 'skipped cells stay neutral');
});

test('provisional limits stay provisional and excluded from counted totals', () => {
  const record = recordWith(normalish(103, 200, 10, 0.4), { id: 'PROVISIONAL' });
  const limits = spec({ limitsProvisional: true });

  const summary = moduleObj.exports.summarizeCpkCapability([record], [limits]);
  assert.equal(summary.provisional, 1);
  assert.equal(summary.total, 0);
  assert.equal(summary.skipped, 0);

  const cell = buildCpkCell(record, limits);
  assert.equal(cell.provisional, true);
  assert.equal(cell.counted, false);
  assert.equal(cell.displayCpk, null);
  assert.equal(cell.skippedReason, '');

  const rollup = summarizeCpkCells([cell]);
  assert.equal(rollup.provisional, 1);
  assert.equal(rollup.total, 0);
  assert.equal(rollup.skipped, 0);
});

test('provisional limits do not turn a no-result row into a provisional bucket', () => {
  const summaryOnly = Object.assign(recordWith([], { id: 'PROV-SUMMARY' }), {
    rawValues: undefined,
    mean: 10,
    stdDev: 0.4,
    sampleSize: 200
  });
  const limits = spec({ limitsProvisional: true });

  const summary = moduleObj.exports.summarizeCpkCapability([summaryOnly], [limits]);
  assert.equal(summary.provisional, 0);
  assert.equal(summary.skipped, 1);
  assert.match(formatCpkSkippedReasons(summary.skippedReasons), /needs raw data/i);

  const cell = buildCpkCell(summaryOnly, limits);
  assert.equal(cell.provisional, true, 'the limits are still provisional on the record');
  assert.equal(cell.counted, false);
  assert.equal(cell.tone.key, 'skipped');
  assert.match(cell.skippedReason, /needs raw data/i);

  const rollup = summarizeCpkCells([cell]);
  assert.equal(rollup.provisional, 0);
  assert.equal(rollup.skipped, 1);
  assert.equal(rollup.total, 0);
});

test('the chart modal is read-only and identifies the distribution before reporting capability', () => {
  assert.ok(chartModalSource.length > 1000, 'ProcessCapabilityChartModal source was not found');
  assert.doesNotMatch(chartModalSource, /onUpdateMeasurement/, 'chart must not accept measurement updates');
  assert.doesNotMatch(chartModalSource, /Save Telemetry Update/, 'chart must not offer a save button');
  assert.doesNotMatch(chartModalSource, /meanInput|stdInput|nInput/, 'chart must not hold editable telemetry state');
  assert.doesNotMatch(chartModalSource, /aria-label="Mean"|aria-label="StdDev|aria-label="Sample/, 'chart must not render telemetry inputs');
  assert.match(chartModalSource, /identifyCpkDistribution\(/, 'chart must identify the distribution itself');
  assert.match(chartModalSource, /Raw Data · Read-only/, 'chart must label the data basis as read-only');
  assert.match(chartModalSource, /SPC stability is not checked here/, 'chart must note the stability limit');
  assert.match(chartModalSource, /identification\.values/, 'histogram must use the identified raw readings');
  assert.match(chartModalSource, /curve\.pdf/, 'overlay must use the identified distribution');
  assert.match(chartModalSource, /noResult|needs_raw_data/, 'chart must render an explicit no-result state');
  assert.doesNotMatch(chartModalSource, /jitter|expectedProb \*/, 'chart must not synthesize histogram bins');
});

test('the chart sampling line reports the full uploaded dataset, not the lot plan', () => {
  assert.doesNotMatch(
    chartModalSource,
    /spec\.samplingPlan/,
    'the per-record chart must not show the master spec lot-sampling plan as its sample size'
  );
  assert.match(
    chartModalSource,
    /full uploaded data/,
    'the chart must state that the full upload is analysed'
  );
  assert.match(
    chartModalSource,
    /const uploadSize = identification\.sampleSize \|\| Number\(record\.sampleSize\)/,
    'the label must come from the analysed readings'
  );
});

test('compare modal identifies each group and plots the identified fit', () => {
  assert.ok(compareModalSource.length > 1000, 'CpkDistributionCompareModal source was not found');
  assert.match(
    compareModalSource,
    /identifyCpkDistribution\(g\.record, limits\)/,
    'each row must identify its own raw readings with its effective limits'
  );
  assert.match(compareModalSource, /identification\.values/, 'boxes and points must use identified raw readings');
  assert.match(compareModalSource, /curve\.pdf/, 'ridges must use the identified distribution pdf');
  assert.match(compareModalSource, /identification\.distribution/, 'rows must show the identified family');
  assert.match(
    compareModalSource,
    /cpkDisplayState\(identification/,
    'capability must come from the identification result via the shared helper'
  );
  assert.doesNotMatch(
    compareModalSource,
    /computeCapabilityStats\(g\.record/,
    'rows must not compute capability from record mean/σ'
  );
  assert.doesNotMatch(
    compareModalSource,
    /cpkBoxSummary\(g\.record/,
    'rows must not use the summary-only ±σ box fallback'
  );
  assert.doesNotMatch(compareModalSource, /pdfAt\(|curveFor\(/, 'ridges must not be normal-only placeholders');
  assert.doesNotMatch(compareModalSource, /mean ± 1σ|mean ± 3σ/, 'no summary-only box wording may remain');
});

test('compare modal shows explicit reasons and no capability for no-result rows', () => {
  assert.match(
    compareModalSource,
    /cpkDisplayState\(identification/,
    'row display (number, tone, label) must come from the shared helper'
  );
  assert.match(compareModalSource, /cpkSkippedReason\(/, 'per-row reasons must come from the shared helper');
  assert.match(
    compareModalSource,
    /formatCpkSkippedReasons\(cpkSkippedReasons\(/,
    'the modal must report how many rows were skipped and why'
  );
  assert.match(compareModalSource, /displayLabel: display\.label/, 'the row label must be the helper label');
  assert.match(compareModalSource, /displayPpm === null \? '—'/, 'no PPM estimate may be shown for skipped rows');
  assert.doesNotMatch(compareModalSource, /stats\.cpk\.toFixed\(/, 'no mean/σ Cpk display path may remain');
  assert.doesNotMatch(compareModalSource, /stats\.ppm\.toLocaleString\(/, 'no mean/σ PPM display path may remain');

  assert.equal(cpkSkippedReason({ status: 'needs_raw_data' }), 'needs raw data');
  assert.equal(cpkSkippedReason({ status: 'insufficient_data' }), 'insufficient data');
  assert.equal(cpkSkippedReason({ status: 'no_fit' }), 'no acceptable fit');
  assert.equal(getCpkNoResultTone().key, 'skipped', 'no-result rows stay outside the capability buckets');
});

test('compare modal keeps provisional rows neutral and uncounted', () => {
  assert.match(compareModalSource, /hasProvisionalLimits\(limits\)/, 'row limits must be checked individually');
  assert.match(
    compareModalSource,
    /cpkDisplayState\(identification, \{\s*provisional,/,
    'provisional rows must be handed to the shared helper'
  );
  assert.doesNotMatch(
    compareModalSource,
    /Cpk is shown for reference only/,
    'provisional limits must not expose a reference Cpk'
  );
});

test('compare modal and matrix share one identification result per record', () => {
  const nonNormal = recordWith(lognormalish(202, 240, 0.8), { id: 'COMPARE-NP' });
  const limits = spec({ lsl: null, usl: 4, specType: 'one-sided' });
  const identified = identifyCpkDistribution(nonNormal, limits);
  const cell = buildCpkCell(nonNormal, limits);
  assert.equal(cell.displayCpk, identified.cpk);
  assert.equal(cell.identification.distribution, identified.distribution);
  assert.equal(cell.identification.method, 'percentile');

  const summaryOnly = Object.assign(recordWith([], { id: 'COMPARE-SUMMARY' }), {
    rawValues: undefined,
    mean: 10,
    stdDev: 0.4,
    sampleSize: 200
  });
  const skippedCell = buildCpkCell(summaryOnly, spec());
  assert.equal(skippedCell.displayCpk, null);
  assert.equal(skippedCell.identification.curve, null);
  assert.match(skippedCell.skippedReason, /needs raw data/i);
});

test('every Cpk surface takes its display decision from one helper', () => {
  // counted:false must not blank the value, and no surface may pick its own tone.
  const previewSource = viewsBSource.slice(viewsBSource.indexOf('function CpkImportPipelineModal('));
  for (const [name, source] of [
    ['compare modal', compareModalSource],
    ['chart modal', chartModalSource],
    ['import preview', previewSource]
  ]) {
    assert.match(source, /cpkDisplayState\(identification/, `${name} must read the shared display helper`);
    for (const local of ['getUnverifiedFitTone\\(', 'getProvisionalLimitTone\\(', 'getCpkNoResultTone\\(']) {
      assert.doesNotMatch(source, new RegExp(local), `${name} must not choose tones itself`);
    }
  }
  assert.doesNotMatch(compareModalSource, /const hasNumber =/, 'compare rows must not rebuild the rule');
  assert.doesNotMatch(chartModalSource, /const hasNumber =/, 'the chart modal must not rebuild the rule');
  assert.doesNotMatch(
    chartModalSource,
    /hasCapability \? identification\.cpk\.toFixed/,
    'the chart card must not blank an unverified number'
  );
});

test('the charts use the matrix wording for a reference-only Cpk', () => {
  assert.doesNotMatch(viewsBSource, /Unverified fit|⚠ unverified/, 'no user-facing "unverified" wording may remain');
  assert.match(
    chartModalSource,
    /display\.reference && identification\.remark/,
    'the banner follows the counted flag, so a counted least-unsuitable fit is not banner-flagged'
  );
  assert.match(chartModalSource, /<strong>For reference\.<\/strong>/, 'the banner uses the matrix wording');
  assert.match(viewsBSource, /† for reference/, 'the import preview marks reference rows like the matrix');
  assert.doesNotMatch(compareModalSource, /\(unverified\)/, 'the compare label uses the reference wording');
});

test('no surface prints the Cpk_np token; a percentile Cpk is named in words', () => {
  for (const file of ['Part1_Data.html', 'Part3_ViewsA.html', 'Part4_ViewsB.html']) {
    assert.doesNotMatch(
      readFileSync(join(ROOT, file), 'utf8'),
      /Cpk_np/,
      `${file} still renders the Cpk_np token`
    );
  }
  assert.match(
    viewsASource,
    /percentile fit/,
    'the matrix cell tooltip names the percentile fit in words'
  );
  assert.match(
    chartModalSource,
    /'Cpk \(percentile\)' : 'Cpk'/,
    'the chart summary card names a percentile Cpk in words, not as Cpk_np'
  );
  assert.match(
    compareModalSource,
    /row\.percentile \? ' · percentile' : ''/,
    'the compare Fit column names the percentile method instead of a (np) suffix'
  );
});

test('the import preview identifies each parsed row instead of quoting a mean/σ Cpk', () => {
  const previewSource = viewsBSource.slice(viewsBSource.indexOf('function CpkImportPipelineModal('));
  assert.ok(previewSource.length > 1000, 'the import pipeline modal source was not found');
  assert.match(
    previewSource,
    /identifyCpkDistribution\(rec, limits\)/,
    'each parsed row must be identified the way the matrix identifies it'
  );
  assert.match(previewSource, /cpkDisplayState\(identification/, 'rows must read the shared display helper');
  assert.match(previewSource, /display\.counted && display\.displayPpm/, 'only a counted capability may show PPM');
  assert.doesNotMatch(
    previewSource,
    /computeCapabilityStats\(/,
    'no mean/σ capability may be shown in the import preview'
  );
  assert.doesNotMatch(previewSource, /stats\.cpk|stats\.ppm/, 'no raw stat display path may remain');
});

test('matrix colours follow the Cpk value against the spec target', () => {
  // Bands: green above target, yellow within 0.33 below it, orange beyond that.
  assert.equal(getCpkTone(1.5, 1.33).key, 'green');
  assert.equal(getCpkTone(1.5, 1.67).key, 'yellow', 'a stricter target demotes a 1.5 Cpk');
  assert.equal(getCpkTone(1.35, 1.67).key, 'yellow', 'inside 0.33 below target');
  assert.equal(getCpkTone(1.33, 1.67).key, 'orange', 'more than 0.33 below target');
  assert.equal(getCpkTone(1.2, 1.67).key, 'orange');
  assert.equal(getCpkTone(1.1).key, 'yellow', 'no target falls back to the 1.33 floor');
  assert.equal(getCpkTone(0.9).key, 'orange');

  const values = normalish(103, 200, 10, 0.4);
  const standard = buildCpkCell(recordWith(values), spec());
  assert.ok(Number.isFinite(standard.displayCpk));
  assert.equal(standard.tone.key, getCpkTone(standard.displayCpk, 1.33).key);

  // The same reading under a target above its Cpk must not stay green.
  const strict = buildCpkCell(recordWith(values), spec({ cpkTarget: standard.displayCpk + 0.05 }));
  assert.equal(strict.tone.key, 'yellow');
  assert.notEqual(strict.tone.key, standard.tone.key);
});

test('every tone cpkDisplayState can return has a compare-chart colour', () => {
  assert.ok(chartColorsBlock, 'CPK_CHART_COLORS was not found in Part4_ViewsB.html');
  // The tone keys Part1 can emit, read from its own cpkTone(...) calls rather
  // than from a copy here that could drift away from them.
  const declared = [...new Set([...scriptBody('Part1_Data.html').matchAll(/cpkTone\('([a-z]+)'/g)].map((match) => match[1]))].sort();
  assert.deepEqual(declared, ['green', 'orange', 'provisional', 'reference', 'skipped', 'yellow']);

  // A reference-only fit is the case that used to throw: the number is shown but
  // not counted, so it takes the reference tone rather than a capability one.
  const bimodal = [...normalish(404, 35, -12, 0.4), ...normalish(405, 35, 12, 0.4)];
  const states = [
    cpkDisplayState(identifyCpkDistribution(recordWith(normalish(103, 200, 10, 0.4)), spec())),
    cpkDisplayState(identifyCpkDistribution(recordWith(normalish(103, 200, 10, 0.4)), spec()), {
      provisional: true
    }),
    cpkDisplayState(identifyCpkDistribution(recordWith(bimodal), spec({ lsl: -20, usl: 20 }))),
    cpkDisplayState(
      identifyCpkDistribution({ id: 'P', specId: 'S', mean: 10, stdDev: 0.4, sampleSize: 200 }, spec())
    )
  ];
  const returned = new Set(states.map((state) => state.tone.key));
  assert.ok(returned.has('reference'), 'the reference-only branch must be exercised here');
  for (const toneKey of returned) {
    assert.ok(declared.includes(toneKey), `cpkDisplayState returned an undeclared tone "${toneKey}"`);
  }

  // The colour table and the tones are checked in both directions, so neither a
  // new band nor a removed one can leave a row without a colour.
  assert.deepEqual(
    [...new Set(chartColorKeys)].sort(),
    declared,
    'CPK_CHART_COLORS and the tones cpkDisplayState can return have drifted apart'
  );
  for (const toneKey of returned) {
    const color = chartColors[toneKey];
    assert.ok(color, `CPK_CHART_COLORS has no "${toneKey}" entry, so that row throws on .stroke`);
    assert.equal(typeof color.fill, 'string');
    assert.equal(typeof color.stroke, 'string');
  }
  // The three neutral tones are separate colours, so a row's state is readable
  // without reading its label.
  assert.equal(
    new Set([
      chartColors.provisional.fill + chartColors.provisional.stroke,
      chartColors.reference.fill + chartColors.reference.stroke,
      chartColors.skipped.fill + chartColors.skipped.stroke
    ]).size,
    3,
    'provisional, reference and skipped must paint differently'
  );
  // The palette's own helpers agree with the table they feed.
  assert.equal(getReferenceCpkTone().key, 'reference');
  assert.equal(getProvisionalLimitTone().key, 'provisional');
});

test('the compare chart colours are drawn from the chart palette', () => {
  // The palette holds shades only; row ink is a theme class pair and lives in
  // CPK_CHART_INK, so nothing here has to reason about two kinds of value.
  for (const [family, shades] of Object.entries(chartPalette)) {
    for (const [shade, hex] of Object.entries(shades)) {
      assert.match(hex, /^#[0-9a-f]{3}([0-9a-f]{3})?$/i, `CPK_CHART_PALETTE.${family}.${shade} is not a hex shade`);
    }
  }

  // No hex may live in the tone table: every colour is a palette reference, so a
  // palette edit reaches the charts without touching the table.
  assert.doesNotMatch(
    chartColorsBlock,
    /#[0-9a-f]{6}/i,
    'CPK_CHART_COLORS still carries a hex literal instead of a palette shade'
  );

  // A shade can be shared (amber and orange both use #b45309), so a painted value
  // maps to every palette entry that holds it.
  const entriesFor = {};
  for (const [family, shades] of Object.entries(chartPalette)) {
    for (const [shade, hex] of Object.entries(shades)) {
      (entriesFor[hex] = entriesFor[hex] || []).push({ family, shade });
    }
  }
  const familiesOf = (hex) => [...new Set((entriesFor[hex] || []).map((entry) => entry.family))];

  // Nothing is painted that the palette does not declare, and a tone takes both
  // of its colours from one family, so a row never mixes a capability fill with
  // a neutral stroke.
  for (const [tone, colour] of Object.entries(chartColors)) {
    for (const value of [colour.fill, colour.stroke]) {
      assert.ok(entriesFor[value], `${tone} paints ${value}, which the palette does not declare`);
    }
    const fillFamilies = familiesOf(colour.fill);
    const strokeFamilies = familiesOf(colour.stroke);
    assert.ok(
      fillFamilies.some((family) => strokeFamilies.includes(family)),
      `${tone} paints its fill and stroke from different families`
    );
  }

  // The neutral rows share one family and no capability row may borrow it, so a
  // row's state is readable from its colour without reading the label.
  const NEUTRAL = ['provisional', 'reference', 'skipped'];
  const CAPABILITY = ['green', 'yellow', 'orange'];
  const neutral = new Set(NEUTRAL.flatMap((tone) => familiesOf(chartColors[tone].fill)));
  assert.equal(neutral.size, 1, 'the neutral tones must share one family');
  for (const tone of CAPABILITY) {
    assert.ok(!neutral.has(familiesOf(chartColors[tone].fill)[0]), `${tone} must not look neutral`);
  }
  assert.equal(
    new Set(CAPABILITY.map((tone) => familiesOf(chartColors[tone].fill)[0])).size,
    CAPABILITY.length,
    'the capability tones must be told apart by family'
  );

  // Repaint with a palette whose every shade is a distinct sentinel. A value
  // written into the table instead of read from the palette would survive the
  // swap, so this proves derivation for every painted colour without restating
  // which family or shade a tone uses.
  const families = Object.keys(chartPalette);
  const swapped = Object.fromEntries(
    families.map((family, f) => [
      family,
      Object.fromEntries(
        Object.keys(chartPalette[family]).map((shade, s) => [
          shade,
          `#${String(f).padStart(2, '0')}${String(s).padStart(2, '0')}00`
        ])
      )
    ])
  );
  const repainted = new Function('CPK_CHART_PALETTE', `return ${chartColorsBlock}`)(swapped);
  for (const [tone, colour] of Object.entries(chartColors)) {
    for (const slot of ['fill', 'stroke']) {
      assert.ok(
        entriesFor[colour[slot]].some(
          ({ family, shade }) => repainted[tone][slot] === swapped[family][shade]
        ),
        `${tone}.${slot} ignored the palette shade it paints today`
      );
    }
  }
});

// Row text is not a mark. Painting a 9px model line in the row's dark emerald or
// amber stroke fails on the dark panel, and no single hex clears AA on both panels
// the chart can draw on, so CPK_CHART_INK holds a theme class pair. These checks
// read the colour the browser will use: the class names from the source, the
// channel values from the compiled stylesheet.
test('the Cpk row inks clear AA on both chart panels', () => {
  const styles = readFileSync(join(ROOT, 'Styles.html'), 'utf8');
  const PANELS = { light: [255, 255, 255], dark: [15, 23, 42] };
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  // A class reaches the stylesheet as `.text-x`, or as `.dark\:text-x` plus
  // whatever dark-mode selector the build emits, so match the selector prefix
  // rather than one exact rule.
  const ruleColor = (className) => {
    const selector = `.${className.split(':').join('\\:')}`;
    for (let at = styles.indexOf(selector); at !== -1; at = styles.indexOf(selector, at + 1)) {
      const open = styles.indexOf('{', at);
      const suffix = styles.slice(at + selector.length, open);
      if (suffix && !/^:(is\(|where\(|hover)/.test(suffix)) continue;
      const body = styles.slice(open, styles.indexOf('}', open));
      const rgb = body.match(/color:rgb\((\d+) (\d+) (\d+)/);
      if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    }
    assert.fail(`${className} does not set a colour in Styles.html`);
  };

  const inks = Object.entries(chartInk);
  assert.ok(inks.length > 0, 'CPK_CHART_INK names no row ink');
  for (const [name, pair] of inks) {
    const [base, dark, extra] = String(pair).split(/\s+/);
    assert.ok(base && dark && !extra, `CPK_CHART_INK.${name} must be one light class and one dark class`);
    assert.ok(!/^#/.test(base), `CPK_CHART_INK.${name} must follow the theme, not fix a shade`);
    assert.match(dark, /^dark:/, `CPK_CHART_INK.${name} needs a dark-mode class`);
    const lightRatio = contrast(ruleColor(base), PANELS.light);
    const darkRatio = contrast(ruleColor(dark), PANELS.dark);
    // 4.5:1 is the AA floor for text below 18pt, which every row label is.
    assert.ok(lightRatio >= 4.5, `CPK_CHART_INK.${name} light is ${lightRatio.toFixed(2)}:1 on white, below AA`);
    assert.ok(darkRatio >= 4.5, `CPK_CHART_INK.${name} dark is ${darkRatio.toFixed(2)}:1 on slate-900, below AA`);
  }

  // The failure this replaced: row text inherited the mark's stroke, so a capable
  // row painted dark green or amber 9px type.
  assert.doesNotMatch(
    compareModalSource,
    /fill=\{stroke\}/,
    'row text must not borrow the row mark colour'
  );

  // A text that names an ink must read its colour from the theme class — a fixed
  // fill beside one would silently win — and every declared ink must be painted.
  const inkTexts = (compareModalSource.match(/<text\b[^>]*>/g) || []).filter((tag) =>
    tag.includes('CPK_CHART_INK.')
  );
  for (const tag of inkTexts) {
    assert.match(tag, /fill="currentColor"/, `ink text lost its theme fill: ${tag}`);
  }
  for (const [name] of inks) {
    assert.ok(
      inkTexts.some((tag) => tag.includes(`CPK_CHART_INK.${name}`)),
      `CPK_CHART_INK.${name} is never painted`
    );
  }
});

test('cpkDisplayState is the one place that decides what a Cpk surface shows', () => {
  const bimodal = [...normalish(404, 35, -12, 0.4), ...normalish(405, 35, 12, 0.4)];
  const limits = spec({ lsl: -20, usl: 20 });
  const identified = identifyCpkDistribution(recordWith(bimodal), limits);

  const reference = cpkDisplayState(identified);
  assert.equal(reference.hasNumber, true, 'the number is still shown');
  assert.equal(reference.counted, false, 'a reference number is never counted');
  assert.equal(reference.reference, true);
  assert.equal(reference.displayPpm, null, 'no fallout figure from a reference-only fit');
  assert.equal(reference.tone.key, 'reference');
  assert.equal(reference.tone.label, 'For reference');
  assert.equal(reference.label, `${identified.cpk.toFixed(2)} Cpk (for reference)`);

  const counted = cpkDisplayState(
    identifyCpkDistribution(recordWith(normalish(103, 200, 10, 0.4)), spec())
  );
  assert.equal(counted.reference, false, 'a counted fit is not reference-only');

  const percentile = cpkDisplayState(
    identifyCpkDistribution(
      recordWith(lognormalish(202, 240, 0.8)),
      spec({ lsl: null, usl: 4, specType: 'one-sided' })
    )
  );
  assert.equal(percentile.percentile, true, 'a percentile fit is flagged as such');
  assert.equal(percentile.counted, true, 'a percentile fit that passed is counted');
  assert.equal(
    percentile.label,
    `${percentile.displayCpk.toFixed(2)} Cpk (percentile)`,
    'the helper label names the method in words'
  );
  assert.equal(percentile.capLabel, undefined, 'the opaque capLabel is gone from the display state');

  const provisional = cpkDisplayState(identified, { provisional: true });
  assert.equal(provisional.hasNumber, false, 'provisional limits withhold the number');
  assert.equal(provisional.reference, false, 'provisional limits are not reference-only');
  assert.equal(provisional.tone.key, 'provisional');
  assert.equal(provisional.label, '—');

  const summaryOnly = identifyCpkDistribution(
    { id: 'P', specId: 'S', mean: 10, stdDev: 0.4, sampleSize: 200 },
    limits
  );
  const noRaw = cpkDisplayState(summaryOnly);
  assert.equal(noRaw.noResult, true);
  assert.equal(noRaw.tone.key, 'skipped');
  assert.match(noRaw.label, /raw data/i, 'the label carries the reason, not a number');
});

test('the app no longer wires measurement updates into the chart modal', () => {
  const chartProps = appSource.match(/<ProcessCapabilityChartModal[\s\S]*?\/>/);
  assert.ok(chartProps, 'ProcessCapabilityChartModal invocation was not found');
  assert.match(chartProps[0], /onEditMasterSpec/, 'spec editing must stay available');
  assert.match(chartProps[0], /onClose=/, 'the modal must still be closable');
  assert.doesNotMatch(chartProps[0], /onUpdateMeasurement/);
  assert.doesNotMatch(appSource, /handleUpdateCpkMeasurement/, 'unused update handler must be removed');
});

test('generated clients carry the read-only identification build', () => {
  for (const file of ['Bundle.html', 'LocalPreview.html']) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    assert.doesNotMatch(source, /Cpk_np/, `${file} still prints the Cpk_np token`);
    assert.match(source, /needs raw data/i, `${file} is missing the no-result reason`);
    assert.match(source, /SPC stability/i, `${file} is missing the identification-strip caveat`);
    assert.doesNotMatch(source, /Save Telemetry Update/, `${file} still has the removed save action`);
    assert.doesNotMatch(source, /onUpdateMeasurement/, `${file} still wires measurement updates`);
  }
});

test('no-result identifications give the chart no curve and no capability number', () => {
  const summary = identifyCpkDistribution(
    { id: 'SUMMARY', specId: 'SPEC-TEST', mean: 10, stdDev: 0.4, sampleSize: 200 },
    spec()
  );
  assert.equal(summary.status, 'needs_raw_data');
  assert.equal(summary.curve, null);
  assert.equal(summary.values.length, 0);
  assert.equal(summary.cpk, null);
  assert.equal(summary.cp, null);
  assert.equal(summary.ppm, null);

  const small = identifyCpkDistribution(recordWith(normalish(303, 12, 10, 0.4)), spec());
  assert.equal(small.status, 'insufficient_data');
  assert.equal(small.curve, null);
  assert.equal(small.cpk, null);
});

test('insufficient and no-fit rows are skipped with their own reasons', () => {
  const small = recordWith(normalish(303, 12, 10, 0.4), { id: 'SMALL', config: 'CFG-SMALL' });
  // No usable limits means the row cannot be assessed at all, so it is skipped.
  const noFit = recordWith(normalish(404, 35, 10, 0.4), {
    id: 'NO-FIT',
    config: 'CFG-NOFIT',
    specId: 'SPEC-NOLIMITS'
  });
  const limits = spec({ lsl: -20, usl: 20 });
  const noLimits = spec({ id: 'SPEC-NOLIMITS', lsl: null, usl: null });

  const summary = moduleObj.exports.summarizeCpkCapability([small, noFit], [limits, noLimits]);
  assert.equal(summary.total, 0);
  assert.equal(summary.skipped, 2);
  const summaryReasons = formatCpkSkippedReasons(summary.skippedReasons);
  assert.match(summaryReasons, /insufficient data/i);
  assert.match(summaryReasons, /no acceptable fit/i);

  const rollup = summarizeCpkCells([
    buildCpkCell(small, limits),
    buildCpkCell(noFit, noLimits)
  ]);
  assert.equal(rollup.total, 0);
  assert.equal(rollup.skipped, 2);
  assert.equal(rollup.green + rollup.yellow + rollup.orange + rollup.provisional, 0);
  assert.match(formatCpkSkippedReasons(rollup.skippedReasons), /insufficient data/i);
  assert.match(formatCpkSkippedReasons(rollup.skippedReasons), /no acceptable fit/i);
});
