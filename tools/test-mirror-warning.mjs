import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('Code.js', 'utf8');

assert.match(src, /MIRROR_WARNING_TEXT\s*=\s*'DERIVED VIEW/);
assert.match(src, /edits here are not saved back to the web app/i);
assert.match(src, /_FFM_STATE_STORE/);
assert.match(src, /Refresh Mirror Tabs/);
assert.match(src, /getRange\(1, 1, 1, headers\.length\)/);
assert.match(src, /getRange\(2, 1, 1, headers\.length\)/);
assert.match(src, /offset \+ 3/);
assert.match(src, /setFrozenRows\(2\)/);
assert.ok(
  src.indexOf('if (dataRows.length === 0) return;') >
    src.indexOf('getRange(2, 1, 1, headers.length)')
);
assert.match(src, /dataRows\.map\(safeSheetRow_\)/);

for (const tab of [
  'Projects',
  'Tasks',
  'ProductionRecords',
  'MasterSpecs',
  'CpkRecords',
  'CostProjects',
  'CustomerFeedback'
]) {
  assert.match(src, new RegExp("writeTable\\(\\s*'" + tab + "'"));
}

assert.match(src, /indexOf\(['"]DERIVED VIEW['"]\)/);
assert.match(src, /const startIndex/);
assert.match(src, /rows\[startIndex\]/);
assert.match(src, /for \(let i = startIndex \+ 1/);

console.log('PASS mirror warning source invariants');
