/**
 * The Master Spec form is the tallest modal in the app. It must stay inside the
 * viewport on short screens (the GAS web-app panel is often well under 600px),
 * with a scrollable body and a footer that never collapses.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(ROOT, 'Part4_ViewsB.html'), 'utf8');
const start = source.indexOf('function MasterSpecModal(');
const end = source.indexOf('\nfunction TaskDetailDrawer(', start);
assert.ok(start >= 0 && end > start, 'MasterSpecModal block not found');
const modal = source.slice(start, end);

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

test('dialog caps its height and becomes a flex column', () => {
  const form = modal.match(/<form[\s\S]*?className="([^"]+)"/);
  assert.ok(form, 'MasterSpecModal form not found');
  for (const token of ['max-w-lg', 'max-h-[90vh]', 'flex', 'flex-col', 'overflow-hidden']) {
    assert.ok(form[1].includes(token), `form is missing ${token}`);
  }
});

test('form body scrolls instead of clipping its fields', () => {
  const body = modal.match(/<div className="p-5 space-y-3\.5([^"]*)"/);
  assert.ok(body, 'MasterSpecModal body not found');
  assert.ok(body[1].includes('overflow-y-auto'), 'body is missing overflow-y-auto');
});

test('action footer stays fixed inside the capped dialog', () => {
  const footer = modal.match(/<div className="px-5 py-3\.5([^"]*)"/);
  assert.ok(footer, 'MasterSpecModal footer not found');
  assert.ok(footer[1].includes('bg-slate-50'), 'footer lost its surface style');
  assert.ok(footer[1].includes('shrink-0'), 'footer is missing shrink-0');
});
