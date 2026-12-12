import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const part1Src = read('Part1_Data.html');
const part2Src = read('Part2_App.html');
const codeSrc = read('Code.js');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

check('workspace payload and hydration carry internalFaca', () => {
  assert.ok(part2Src.includes('internalFaca,'), 'payload is missing internalFaca');
  assert.ok(part2Src.includes('setInternalFaca(data.internalFaca'), 'hydration does not load internalFaca');
  assert.ok(part2Src.includes('const [internalFaca, setInternalFaca]'), 'state slice is missing');
  assert.ok(part1Src.includes("internalFaca: 'Internal FACA'"), 'slice label is missing');
});

check('product-family re-tagging and usage counts include internalFaca', () => {
  const usage = part1Src.slice(part1Src.indexOf('function countProductUsage('));
  assert.ok(usage.slice(0, usage.indexOf('\n}\n')).includes("'internalFaca'"), 'usage count skips internalFaca');
  const retag = part1Src.slice(part1Src.indexOf('function applyProductFamilyToWorkspace('));
  assert.ok(retag.slice(0, retag.indexOf('\n}\n')).includes('internalFaca: productFamilyUpdate'), 'family re-tag skips internalFaca');
});

check('Code.js creates and rewrites the InternalFACA mirror tab', () => {
  assert.ok(codeSrc.includes("'internalFaca'"), 'server slice list is missing internalFaca');
  assert.ok(codeSrc.includes("'InternalFACA'"), 'mirror tab list is missing InternalFACA');
  assert.ok(codeSrc.includes("writeTable('InternalFACA'"), 'mirror writer is missing');
});

check('old payloads default internalFaca to an empty array', () => {
  assert.match(part2Src, /useState\(\(\) =>\s*\[?\]?|useState\(\[\]\)/, 'state has no array default');
  assert.ok(part2Src.includes('if (Array.isArray(data.internalFaca))'), 'hydration is not guarded');
});

console.log(`test-quality-faca: ${passed} checks passed`);
