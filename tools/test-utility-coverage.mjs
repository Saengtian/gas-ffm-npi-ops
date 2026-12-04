/**
 * Every utility class the views name must have a rule somewhere.
 *
 * `Styles.html` is a frozen precompiled Tailwind bundle — `tools/tailwind.css`
 * is not in the repository, so nothing ever regenerates it. A class written
 * after that build compiles to nothing while the JSX still looks right: that is
 * how `sm:col-span-3` left the build-matrix part fields as slivers. The bundle
 * cannot be rebuilt, so the sanctioned fix is the fallback block in
 * `Index.html`, which `build_local_preview.py` mirrors for the local preview.
 *
 * Two checks make the failure loud instead of silent:
 *   1. a class named in a Part file resolves in `Styles.html` or in that block;
 *   2. the two copies of the block declare the same classes.
 *
 * Harvesting is a shape test, not an allow-list of utility prefixes: a class is
 * lowercase, dash- or colon-separated, and may carry an arbitrary `[...]` value.
 * Single-word utilities (`flex`, `absolute`) are named in BARE. A list built
 * from fragments — `'text-' + size` — cannot be seen statically and is out of
 * scope.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => readFileSync(join(ROOT, name), 'utf8');

// Utilities spelled without a hyphen or a variant, so they need naming here.
const BARE = new Set([
  'absolute', 'antialiased', 'block', 'border', 'capitalize', 'container',
  'contents', 'fixed', 'flex', 'grid', 'grow', 'hidden', 'inline', 'invisible',
  'isolate', 'italic', 'lowercase', 'relative', 'resize', 'rounded', 'shadow',
  'shrink', 'static', 'sticky', 'table', 'truncate', 'underline', 'uppercase',
  'visible'
]);

const NOT_A_CLASS = /[A-Z\s'"`${}<>\\=;]/;

/**
 * True for a token that can only be a class: `flex`, `-translate-x-1/2`,
 * `sm:col-span-3`, `w-[min(92vw,22rem)]`. A bare word has to be in BARE, which
 * is what keeps object keys (`input`), i18n keys (`matrix.part.pillow`) and
 * prose out of the check.
 */
function isClassish(token) {
  // `2xl:block` starts with a digit; a bare number (`1.5rem`) does not.
  if (!token || NOT_A_CLASS.test(token) || !/^(-?[a-z]|\d+[a-z]+:)/.test(token)) return false;
  return BARE.has(token) || /[-:[]/.test(token);
}

/** The words of one literal, with interpolations dropped. */
const wordsOf = (text) => String(text).replace(/\$\{[^}]*\}/g, ' ').split(/\s+/).filter(Boolean);

const LITERALS = /'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`/g;
const literalText = (match) => match[1] ?? match[2] ?? match[3] ?? '';

/** Class tokens from `className` expressions, including their interpolations. */
function classNamesIn(source) {
  const tokens = [];
  for (const attr of source.matchAll(/className\s*=\s*/g)) {
    const start = attr.index + attr[0].length;
    const quote = source[start];
    if (quote === '"' || quote === "'") {
      tokens.push(...wordsOf(source.slice(start + 1, source.indexOf(quote, start + 1))));
      continue;
    }
    if (quote !== '{') continue;
    let depth = 0;
    let end = start;
    for (; end < source.length; end++) {
      if (source[end] === '{') depth += 1;
      else if (source[end] === '}' && --depth === 0) break;
    }
    const expr = source.slice(start + 1, end);
    for (const match of expr.matchAll(LITERALS)) tokens.push(...wordsOf(literalText(match)));
  }
  return tokens.filter(isClassish);
}

/**
 * Class lists that never touch `className` directly: the tone and badge maps.
 * A literal counts only when every word is a class, so `'EVT build plan'` and
 * `'TypeError: x is not a function'` stay out. Two words are required because a
 * lone dash-joined string is usually an id (`dialog-cpk-reading-title`) or a
 * status value (`after-mih`), not a class.
 */
function classListsIn(source) {
  const tokens = [];
  for (const match of source.matchAll(LITERALS)) {
    const words = wordsOf(literalText(match));
    if (words.length > 1 && words.every(isClassish)) tokens.push(...words);
  }
  return tokens;
}

/** Class selectors a stylesheet defines, with CSS escapes removed. */
function selectorsIn(text) {
  const css = text.replace(/\\\\/g, '\\');
  const skip = new Set(['{', '}', ',', ' ', '\n', '\r', '\t', '>', '~', '+', ')', '(', '[', ':', '.', '*']);
  const defined = new Set();
  for (let i = 0; i < css.length; i++) {
    if (css[i] !== '.') continue;
    // A dot after a word is a value (`1.5rem`), not a selector.
    if (i > 0 && /[A-Za-z0-9_-]/.test(css[i - 1])) continue;
    let name = '';
    let escaped = false;
    let j = i + 1;
    for (; j < css.length; j++) {
      const ch = css[j];
      if (escaped) { name += ch; escaped = false; continue; }
      if (ch === '\\') {
        // Tailwind escapes a leading digit as its hex code: `.\32xl\:block` is
        // the selector for `2xl:block`. Reading it literally would file that
        // class under `32xl:block` and report the real one as missing.
        const hex = /^[0-9a-fA-F]{1,6}/.exec(css.slice(j + 1, j + 7));
        if (hex) {
          name += String.fromCharCode(parseInt(hex[0], 16));
          j += hex[0].length;
          if (css[j + 1] === ' ') j += 1;
        } else {
          escaped = true;
        }
        continue;
      }
      if (skip.has(ch)) break;
      name += ch;
    }
    if (name) defined.add(name);
    i = j;
  }
  return defined;
}

const stylesheets = (name) =>
  selectorsIn((read(name).match(/<style[^>]*>[\s\S]*?<\/style>/g) || []).join('\n'));

const partFiles = readdirSync(ROOT).filter((name) => /^Part.*\.html$/.test(name)).sort();
const bundle = stylesheets('Styles.html');
const fallback = stylesheets('Index.html');
const resolvable = new Set([...bundle, ...fallback]);

const uses = new Map();
for (const file of partFiles) {
  const source = read(file);
  for (const token of [...classNamesIn(source), ...classListsIn(source)]) {
    if (!uses.has(token)) uses.set(token, new Set());
    uses.get(token).add(file);
  }
}

const dead = [...uses.keys()].filter((token) => !resolvable.has(token)).sort();

// The hand-written half of the coverage: the classes a view names that only
// the fallback blocks declare. Shell and print rules in Index.html are not
// utilities and drop out through the usage filter.
const used = new Set(uses.keys());
const handDeclared = (selectors) =>
  [...selectors].filter((name) => used.has(name) && !bundle.has(name)).sort();
const indexPatched = handDeclared(fallback);
const previewPatched = handDeclared(stylesheets('LocalPreview.html'));

let failures = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL ${name}`);
    console.log(String(error.message).split('\n').map((line) => `     ${line}`).join('\n'));
  }
}

check(`every class named in ${partFiles.length} Part files resolves to a rule`, () => {
  assert.deepEqual(
    dead,
    [],
    'these classes have no rule in Styles.html or the Index.html fallback block, so they render as nothing:\n' +
      dead.map((token) => `  ${token}  (${[...uses.get(token)].join(', ')})`).join('\n') +
      '\nDeclare them in the fallback block and mirror it in build_local_preview.py, or use an inline style.'
  );
});

check('Index.html and the local preview declare the same fallback classes', () => {
  assert.deepEqual(
    previewPatched,
    indexPatched,
    'Index.html and LocalPreview.html disagree on the hand-written utilities'
  );
});

console.log(
  `utility coverage: ${partFiles.length} Part files, ${uses.size} classes used, ` +
    `${bundle.size} bundled selectors, ${indexPatched.length} hand-declared, ${dead.length} dead`
);

if (failures > 0) process.exitCode = 1;
