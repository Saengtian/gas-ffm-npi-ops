/**
 * The expanded sidebar group header must be visually stronger than a closed one.
 * This reads the real JSX source so a future class-string edit cannot silently
 * return `RUN` to the muted treatment that made it look dimmer than its children.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'Part2_App.html'), 'utf8');
const start = html.indexOf('{navGroups.map');
const end = html.indexOf('{groupOpen && items.map', start);
assert.ok(start >= 0 && end > start, 'navGroups renderer block was not found');

const block = html.slice(start, end).replace(/\s+/g, ' ');

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

test('expanded nav group headers use white text while closed headers stay muted', () => {
  assert.match(
    block,
    /groupOpen \? 'text-white' : 'text-slate-400 hover:text-white hover:bg-slate-900'/,
    'nav-group button must branch on groupOpen with white as the open state'
  );
});

test('active nav item styling remains blue with white text', () => {
  assert.ok(
    html.includes('bg-blue-600 text-white shadow-xs'),
    'active nav item styling was changed'
  );
});
