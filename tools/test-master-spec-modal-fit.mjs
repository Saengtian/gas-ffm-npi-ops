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

// Project Settings carries as many fields as Master Spec, so it follows the
// same fit standard: capped dialog, scrolling body, fixed footer.
const settingsStart = source.indexOf('function ProjectSettingsModal(');
const settingsEnd = source.indexOf('\nfunction ', settingsStart + 10);
assert.ok(settingsStart >= 0 && settingsEnd > settingsStart, 'ProjectSettingsModal block not found');
const settings = source.slice(settingsStart, settingsEnd);

test('Project Settings caps its height and becomes a flex column', () => {
  const form = settings.match(/<form[\s\S]*?className="([^"]+)"/);
  assert.ok(form, 'ProjectSettingsModal form not found');
  for (const token of ['max-w-2xl', 'max-h-[90vh]', 'flex', 'flex-col', 'overflow-hidden']) {
    assert.ok(form[1].includes(token), `form is missing ${token}`);
  }
});

test('Project Settings body scrolls instead of clipping its fields', () => {
  const body = settings.match(/<div className="p-5 space-y-3\.5([^"]*)"/);
  assert.ok(body, 'ProjectSettingsModal body not found');
  for (const token of ['flex-1', 'overflow-y-auto']) {
    assert.ok(body[1].includes(token), `body is missing ${token}`);
  }
});

test('Project Settings footer stays fixed inside the capped dialog', () => {
  const footer = settings.match(/<div className="px-5 py-3\.5([^"]*)"/);
  assert.ok(footer, 'ProjectSettingsModal footer not found');
  assert.ok(footer[1].includes('bg-slate-50'), 'footer lost its surface style');
  assert.ok(footer[1].includes('shrink-0'), 'footer is missing shrink-0');
});

// The Build Matrix line form carries the same field set and was the last
// dialog still letting its body push the footer off a short screen.
const matrixStart = source.indexOf('function BuildMatrixRowModal(');
const matrixEnd = source.indexOf('\nfunction DeleteBuildMatrixRowModal(', matrixStart);
assert.ok(matrixStart >= 0 && matrixEnd > matrixStart, 'BuildMatrixRowModal block not found');
const matrix = source.slice(matrixStart, matrixEnd);

test('Build Matrix dialog caps its height and becomes a flex column', () => {
  const form = matrix.match(/<form[\s\S]*?className="([^"]+)"/);
  assert.ok(form, 'BuildMatrixRowModal form not found');
  for (const token of ['max-w-2xl', 'max-h-[90vh]', 'flex', 'flex-col', 'overflow-hidden']) {
    assert.ok(form[1].includes(token), `form is missing ${token}`);
  }
});

test('Build Matrix body scrolls instead of clipping its fields', () => {
  const body = matrix.match(/<div className="p-5 space-y-4([^"]*)"/);
  assert.ok(body, 'BuildMatrixRowModal body not found');
  for (const token of ['flex-1', 'overflow-y-auto']) {
    assert.ok(body[1].includes(token), `body is missing ${token}`);
  }
});

test('Build Matrix footer stays fixed inside the capped dialog', () => {
  const footer = matrix.match(/<div className="px-5 py-3\.5([^"]*)"/);
  assert.ok(footer, 'BuildMatrixRowModal footer not found');
  assert.ok(footer[1].includes('bg-slate-50'), 'footer lost its surface style');
  assert.ok(footer[1].includes('shrink-0'), 'footer is missing shrink-0');
});
