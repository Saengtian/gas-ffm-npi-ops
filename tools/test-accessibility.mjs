/**
 * The KPI card is one focus stop whose accessible name carries the whole
 * message the visual card shows: label, value, change, target, on/off target,
 * and trend direction. The sparkline itself stays decorative.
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

const read = (name) => readFileSync(join(ROOT, name), 'utf8');

const scriptBody = (file) => {
  const source = read(file);
  return source.match(/<script[^>]*>([\s\S]*)<\/script>/)[1];
};

const app = read('Part2_App.html');
const part3 = read('Part3_ViewsA.html');

// Bundle order: Part1 helpers are globals to Part3, so load them in one scope.
const combined = [scriptBody('Part1_Data.html'), scriptBody('Part3_ViewsA.html')].join('\n');
const { code } = esbuild.transformSync(combined, { loader: 'jsx', format: 'cjs', target: 'es2019' });
const moduleObj = { exports: {} };
new Function(
  'module',
  'exports',
  code +
    '\nObject.assign(module.exports, {' +
    'kpiTrendDirectionText: typeof kpiTrendDirectionText !== "undefined" ? kpiTrendDirectionText : undefined,' +
    'kpiCardAriaLabel: typeof kpiCardAriaLabel !== "undefined" ? kpiCardAriaLabel : undefined' +
    '});'
)(moduleObj, moduleObj.exports);
const { kpiTrendDirectionText, kpiCardAriaLabel } = moduleObj.exports;

assert.equal(kpiTrendDirectionText({ trendDir: 'up' }), 'trend rising');
assert.equal(kpiTrendDirectionText({ trendDir: 'down' }), 'trend falling');
assert.equal(kpiTrendDirectionText({ trendDir: 'flat' }), 'trend flat');
assert.equal(kpiTrendDirectionText({}), 'no trend data');

assert.equal(
  kpiCardAriaLabel({
    label: 'OEE', valueText: '92.0%', deltaText: '3.0 pts over target',
    targetText: '90%', onTarget: true, trendDir: 'up'
  }),
  'OEE: 92.0%, change 3.0 pts over target, target 90%, on target, trend rising. Open the KPI deep dive.'
);
assert.equal(
  kpiCardAriaLabel({
    label: 'FPY', valueText: '94.0%', deltaText: '1.0 pt under target',
    targetText: '95%', onTarget: false, trendDir: 'flat'
  }),
  'FPY: 94.0%, change 1.0 pt under target, target 95%, off target, trend flat. Open the KPI deep dive.'
);

// The card keeps one focus stop and points at the helper; the SVG stays
// decorative and never becomes a tab stop of its own.
assert.match(part3, /aria-label=\{kpiCardAriaLabel\(tile\)\}/);
const trend = part3.slice(
  part3.indexOf('function KpiMicroTrend'),
  part3.indexOf('function OverviewView')
);
assert.match(trend, /aria-hidden="true"/);
assert.doesNotMatch(trend, /tabIndex/);

// `app` is kept for the shell-level accessibility checks added in Task 10.
assert.ok(app.length > 0);

console.log('accessibility checks passed');
