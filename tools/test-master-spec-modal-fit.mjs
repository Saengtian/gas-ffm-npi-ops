/**
 * Every dialog must keep its action row on screen however short the viewport is
 * (the GAS web-app panel is often well under 600px). The same defect — a tall
 * body pushing the footer out of the dialog — has now shipped twice, so the rule
 * is checked on every `aria-modal` dialog in the shell and the views rather than
 * on the one that broke last.
 *
 * The recipe: the panel is height-bounded and a flex column, its body scrolls and
 * is allowed to shrink, and an action row (`justify-end`) never shrinks away.
 *
 * Elements are found by what they do, not by padding classes or tag names, so
 * restyling a dialog does not fail this test.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const FILES = ['Part2_App.html', 'Part4_ViewsB.html', 'Part5_Modules.html'];
// One pattern, two uses: every class attribute in a slice, or the first one in a tag.
const CLASS_ATTR_SOURCE = 'className=(?:"([^"]+)"|\\{`([^`]+)`\\})';
const CLASS_ATTR = new RegExp(CLASS_ATTR_SOURCE, 'g');
const CLASS_ATTR_ONE = new RegExp(CLASS_ATTR_SOURCE);
const classSet = (value) => new Set(value.split(/\s+/).filter(Boolean));
const classSets = (text) => [...text.matchAll(CLASS_ATTR)].map((match) => classSet(match[1] || match[2]));
const componentName = (source, at) => {
  const start = source.lastIndexOf('\nfunction ', at);
  return start === -1 ? '(top level)' : source.slice(start + 10, source.indexOf('(', start));
};

// The opening tag that carries `at`, ended by the `>` that closes it rather than by
// one inside an attribute (`onClick={() => …}`) or a quoted string.
const openingTagAt = (source, at) => {
  const start = source.lastIndexOf('<', at);
  let depth = 0;
  let quote = null;
  for (let i = at; i < source.length; i += 1) {
    const char = source[i];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'" || char === '`') quote = char;
    else if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
    else if (char === '>' && depth === 0) return source.slice(start, i + 1);
  }
  return '';
};

// The element carrying aria-modal is the dialog panel itself; its class list sits
// either side of the attribute, so read the whole tag.
const panelAt = (source, at) => {
  const start = source.lastIndexOf('<', at);
  const tag = openingTagAt(source, at);
  const name = tag.match(/^<([a-zA-Z]+)/);
  const classes = tag.match(CLASS_ATTR_ONE);
  return {
    name: name ? name[1] : null,
    start,
    end: start + tag.length,
    classes: classes ? classSet(classes[1] || classes[2]) : null
  };
};

// The dialog's own markup. The shell drawer ends at `</aside>` because it lives in
// the application component; otherwise it runs to the next component, or to the
// next dialog, since one component can hold two (the Product Master View does).
const panelMarkup = (source, panel) => {
  if (panel.name === 'aside') {
    const close = source.indexOf('</aside>', panel.start);
    if (close !== -1) return source.slice(panel.start, close);
  }
  const ends = [
    source.indexOf('aria-modal', panel.end),
    source.indexOf('\nfunction ', panel.start + 1)
  ].filter((end) => end !== -1);
  return source.slice(panel.start, ends.length ? Math.min(...ends) : undefined);
};

// Height the panel cannot grow past: an explicit cap, or being pinned to both
// viewport edges.
const isHeightBounded = (classes) =>
  [...classes].some((token) => token.startsWith('max-h-') || token === 'h-full' || token === 'inset-y-0');

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

test('every aria-modal dialog keeps its body scrolling and its footer on screen', () => {
  const problems = [];
  let dialogs = 0;

  for (const file of FILES) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    for (const match of source.matchAll(/aria-modal/g)) {
      dialogs += 1;
      const where = `${file}:${source.slice(0, match.index).split('\n').length} ${componentName(source, match.index)}`;
      const panel = panelAt(source, match.index);
      const fail = (message) => problems.push(`${where}: ${message}`);

      if (!panel.classes) {
        fail('the dialog panel has no className to check');
        continue;
      }
      if (!panel.classes.has('flex') || !panel.classes.has('flex-col')) {
        fail('the panel is not a flex column, so its body cannot give way to the footer');
      }
      if (!isHeightBounded(panel.classes)) {
        fail('the panel has no height bound (max-h-*, h-full or inset-y-0)');
      }

      const sets = classSets(panelMarkup(source, panel));
      if (!sets.some((set) => set.has('overflow-y-auto') && (set.has('min-h-0') || set.has('flex-1')))) {
        fail('no body scrolls with a shrink allowance (overflow-y-auto plus min-h-0 or flex-1)');
      }

      // A dialog without an action row has no footer to lose; one that has a row
      // must stop that row from being squeezed out.
      if (sets.some((set) => set.has('justify-end') && !set.has('shrink-0'))) {
        fail('an action row can shrink away instead of staying on screen');
      }
    }
  }

  assert.ok(dialogs >= 10, `only ${dialogs} aria-modal dialogs were found; the scan or the markup changed`);
  assert.deepEqual(problems, [], 'dialogs drifted from the fit standard');
});
