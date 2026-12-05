/**
 * Design-token regression checks.
 *
 * `DESIGN.md` reserves the signal colours for status and keeps every functional
 * label at 11px or above. These assertions read the sources directly so a
 * category header, a KPI target, or a stray 10px label cannot drift back in
 * without a rendered-browser test.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(name, 'utf8');

// Status colours belong to status. `Partial` is graphite, not the selection
// accent, and the gate rail names how many lines are cleared.
assert.match(read('Part1_Data.html'), /Partial: 'graphite'/);
assert.match(read('Part3_ViewsA.html'), /roll\.status === 'Partial'/);
assert.match(
  read('Part3_ViewsA.html'),
  /roll\.status === 'Partial' \? ` · \$\{roll\.approvedCount\}\/\$\{roll\.totalCount\}` : ''/
);

// Build Matrix group headers share one neutral style; signal colours label
// state, not category.
const part3 = read('Part3_ViewsA.html');
// The three quantity groups (Shipment, Production, Gate) share one neutral
// style; the Part Identification group above them carries its own border. Each
// span is derived from the group's column list, not a literal to forget.
const groupHeaders = part3
  .split(/\r?\n/)
  .filter((line) =>
    /<th colSpan=\{BUILD_MATRIX_(SHIPMENT|PRODUCTION|GATE)_COLUMNS\.length\} className="py-1\.5 px-2\.5 text-center/.test(
      line
    )
  );

assert.equal(groupHeaders.length, 3, 'expected three quantity group headers');
for (const line of groupHeaders) {
  assert.match(line, /bg-slate-100\/70 dark:bg-slate-800\/60/);
  assert.match(line, /text-slate-700 dark:text-slate-200/);
  assert.match(line, /border-slate-200 dark:border-slate-700/);
  assert.doesNotMatch(line, /bg-(blue|amber|emerald)-50/);
  assert.match(
    line,
    /colSpan=\{BUILD_MATRIX_(SHIPMENT|PRODUCTION|GATE)_COLUMNS\.length\}/,
    'a quantity group colSpan drifted back to a literal'
  );
}

// The Part Identification group spans the APN/Rev column plus every part key,
// so its colSpan is derived from BUILD_MATRIX_PART_KEYS rather than a literal
// that drifts when a part is added or removed.
const partGroupHeader = part3.match(
  /<th\s+colSpan=\{BUILD_MATRIX_PART_KEYS\.length \+ 1\}[\s\S]*?>/
)?.[0];
assert.ok(partGroupHeader, 'expected the Part Identification group header to derive its colSpan');
assert.match(partGroupHeader, /border-slate-200 dark:border-slate-800/);
assert.doesNotMatch(partGroupHeader, /bg-(blue|amber|emerald)-50/);

// The sparkline target is a neutral reference, not a state colour.
const trend = part3.slice(
  part3.indexOf('function KpiMicroTrend'),
  part3.indexOf('function OverviewView')
);
assert.match(trend, /stroke="currentColor"/);
assert.match(trend, /className="text-slate-400 dark:text-slate-600"/);
assert.doesNotMatch(trend, /#f43f5e/);

assert.match(part3, /text-slate-500 dark:text-slate-400">\s*\{tile\.targetText\}/);
assert.match(read('PART4_DESIGN_INTERNAL_IDENTITY.md'), /^> \*\*Superseded/m);

// Functional text never drops below 11px; the design is dense by size, not by
// making labels unreadable.
for (const file of ['Part2_App.html', 'Part3_ViewsA.html', 'Part4_ViewsB.html']) {
  assert.doesNotMatch(read(file), /text-\[(8|9|10)px\]/, `${file} still has functional text below 11px`);
}

const design = read('DESIGN.md');
assert.doesNotMatch(design, /text-\[10px\]/);
assert.doesNotMatch(design, /10px graphite-400 subtitle/);
assert.doesNotMatch(design, /10px bold counters/);
assert.doesNotMatch(design, /between 10px and 14px/);
assert.match(design, /11px (?:tier is the|is the) functional floor/i);

// Motion honours the OS preference rather than animating through it.
const styles = read('Styles.html');
assert.match(styles, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
assert.match(styles, /animation-duration:\s*(?:0\.01ms|\.01ms)\s*!important/);
assert.match(styles, /transition-duration:\s*(?:0\.01ms|\.01ms)\s*!important/);

console.log('design token checks passed');
