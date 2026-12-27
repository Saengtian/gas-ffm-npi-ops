/**
 * Nav groups are always expanded: each group label is static text and a
 * separator line above it groups the entries, so every page is one click
 * away with no collapsible header button to open first.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'Part2_App.html'), 'utf8');
const start = html.indexOf('{navGroups.map');
const end = html.indexOf('{items.map(renderNavItem)}', start);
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

test('nav group labels are always-visible static text separated by lines', () => {
  assert.ok(block.includes('data-nav-group={group.id}'), 'nav groups must be tagged containers, not header buttons');
  assert.ok(block.includes('border-t border-slate-700/60'), 'groups must be separated by a line');
  assert.match(block, /font-bold uppercase tracking-wider text-slate-400/, 'static group label styling missing');
  assert.ok(!block.includes('aria-expanded'), 'group header must not be a collapsible button');
  assert.ok(!html.includes('groupOpen'), 'no collapsible group state may remain');
});


test('Home and the grouped views share one sidebar button renderer', () => {
  assert.ok(
    /\{navItems\s*\.filter\(\(item\) => item\.id === 'home' && isModuleEnabled\(item\.id\)\)\s*\.map\(renderNavItem\)\}/.test(html),
    'Home must use the shared nav button renderer'
  );
  assert.ok(html.includes('{items.map(renderNavItem)}'), 'group entries must use the shared nav button renderer');
});

test('active nav item styling remains blue with white text', () => {
  assert.ok(
    html.includes('bg-blue-600 text-white shadow-xs'),
    'active nav item styling was changed'
  );
});
