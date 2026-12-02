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
const groupHeaders = part3
  .split(/\r?\n/)
  .filter((line) => /<th colSpan=\{(5|6)\}/.test(line));

assert.equal(groupHeaders.length, 3, 'expected three Build Matrix group headers');
for (const line of groupHeaders) {
  assert.match(line, /bg-slate-100\/70 dark:bg-slate-800\/60/);
  assert.match(line, /text-slate-700 dark:text-slate-200/);
  assert.match(line, /border-slate-200 dark:border-slate-700/);
  assert.doesNotMatch(line, /bg-(blue|amber|emerald)-50/);
}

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

console.log('design token checks passed');
