/**
 * The Cpk matrix dims every cell outside the selected capability bracket, and
 * the summary strip marks the active filter with a border. Both carry contrast:
 * a dim under 0.8 leaves the light-mode emerald-800 cell text below WCAG AA on
 * its emerald-50 tint, and a selected border with no dark companion keeps the
 * plain emerald-500 that is already close to the dark:border-emerald-800 the
 * neighbouring cards use, so the active filter reads as unselected in dark mode.
 *
 * This reads the JSX source and the stylesheets, so a future class-string edit
 * cannot quietly return either one to the unreadable version.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BS = String.fromCharCode(92);
const read = (name) => readFileSync(join(ROOT, name), 'utf8');

const views = read('Part3_ViewsA.html');
const index = read('Index.html');
const bundle = read('Styles.html');
const preview = read('build_local_preview.py');

let failures = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    failures += 1;
  }
}

const focusBranch = (() => {
  const start = views.indexOf('tone.key === capabilityFocus');
  assert.ok(start >= 0, 'the capability-focus dim branch was not found');
  return views.slice(start - 200, start + 400);
})();

test('the Cpk focus dim keeps the non-selected cells legible', () => {
  assert.match(
    focusBranch,
    /:\s*'opacity-80'/,
    'cells outside the selected bracket must dim with opacity-80'
  );
  assert.doesNotMatch(
    focusBranch,
    /'opacity-(25|30|40|50|60|70)'/,
    'the dimmed Cpk cells fell back to a wash that fails contrast on the cell tint'
  );
});

test('the reference-only marker dims with the same tone as the cells', () => {
  assert.ok(
    views.includes('align-super text-[11px] font-bold opacity-80'),
    'the reference-only dagger must use opacity-80 as well'
  );
});

test('the selected capability filter keeps a dark-mode border', () => {
  assert.ok(
    views.includes("'border-emerald-500 dark:border-emerald-400 ring-2 ring-emerald-500/40'"),
    'the selected filter card needs a dark:border companion on its border, not ring alone'
  );
  assert.ok(
    !views.includes("'border-emerald-500 ring-2 ring-emerald-500/40'"),
    'the selected filter card lost its dark:border companion'
  );
});

test('the dark border companion is declared in the bundle or the fallback', () => {
  const selector = '.dark' + BS + ':border-emerald-400';
  const declaredEverywhere = (css) => css.includes(selector);
  assert.ok(
    declaredEverywhere(bundle) || declaredEverywhere(index),
    `${selector} has no rule, so the selected border would fall back to the light colour`
  );
  // The Apps Script page and the local preview must agree, or the selected
  // state would only exist in one of them.
  assert.ok(declaredEverywhere(index), `${selector} is missing from Index.html`);
  assert.ok(
    declaredEverywhere(preview.split(BS + BS).join(BS)),
    `${selector} is missing from build_local_preview.py`
  );
});

test('the raised dim needs no new rule', () => {
  assert.ok(bundle.includes('.opacity-80'), '.opacity-80 is not in the frozen bundle');
});

if (failures > 0) process.exitCode = 1;
