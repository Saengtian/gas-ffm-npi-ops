/**
 * Tall dialogs must stay inside the viewport on short screens (the GAS web-app
 * panel is often well under 600px): the frame is capped and a flex column, the
 * body scrolls and is allowed to shrink, and the footer never shrinks away.
 *
 * The dialogs are one table because they share one rule. Each part is found by
 * what it does — the height cap, `overflow-y-auto`, `shrink-0` — rather than by
 * padding classes or tag names, so restyling a dialog does not fail the test.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(ROOT, 'Part4_ViewsB.html'), 'utf8');

const DIALOGS = ['MasterSpecModal', 'ProjectSettingsModal', 'BuildMatrixRowModal'];

const dialogSource = (name) => {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} is not in Part4_ViewsB.html`);
  const end = source.indexOf('\nfunction ', start + 1);
  return source.slice(start, end === -1 ? undefined : end);
};

// Whole class tokens, because `includes('flex')` also matches `flex-1` and says
// nothing about which property an element actually has.
const classSets = (block) =>
  [...block.matchAll(/className="([^"]+)"/g)].map((match) => new Set(match[1].split(/\s+/)));

// Each of the three properties appears once per dialog, so a duplicate is itself
// a bug: two scrolling regions or two non-shrinking rows means the wrong element
// was styled.
const uniqueWith = (sets, token, problems) => {
  const found = sets.filter((set) => set.has(token));
  if (found.length !== 1) problems.push(`expected one element with ${token}, found ${found.length}`);
  return found[0] || null;
};

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

test('every tall dialog fits the viewport and keeps its footer on screen', () => {
  const problems = [];
  for (const name of DIALOGS) {
    const sets = classSets(dialogSource(name));
    const fail = (message) => problems.push(`${name}: ${message}`);

    const frame = uniqueWith(sets, 'max-h-[90vh]', problems);
    if (frame) {
      for (const token of ['flex', 'flex-col', 'overflow-hidden']) {
        if (!frame.has(token)) fail(`the capped frame is missing ${token}`);
      }
    }

    const body = uniqueWith(sets, 'overflow-y-auto', problems);
    // A scrolling child of a flex column still cannot shrink below its content
    // until it is told to, which is how the footer used to leave the screen.
    if (body && !body.has('min-h-0') && !body.has('flex-1')) {
      fail('the scroll body can still push the footer out (needs min-h-0 or flex-1)');
    }

    uniqueWith(sets, 'shrink-0', problems);
  }
  assert.deepEqual(problems, [], 'dialogs drifted from the fit standard');
});
