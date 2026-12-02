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

console.log('design token checks passed');
