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
 * Three checks make the failure loud instead of silent:
 *   1. a class named in a Part file resolves in `Styles.html` or in that block;
 *   2. the two copies of the block declare the same classes *with the same
 *      declarations* — a name-only comparison let `lg:text-2xl` hold one font
 *      size in the Apps Script page and another in the local preview;
 *   3. every fallback selector is one a browser can parse, so a rule written
 *      `.2xl\:block` (which the browser drops) cannot sit there looking covered.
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
// A `${...}` body inside a template literal. Non-greedy, so it stops at the
// first closing brace; the class expressions in this codebase hold none.
const INTERPOLATION = /\$\{([\s\S]*?)}/g;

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
    for (const match of expr.matchAll(LITERALS)) {
      tokens.push(...wordsOf(literalText(match)));
      // `className={`a ${cond ? 'b' : 'c'}`}` names b and c as surely as the
      // literal prefix, but the backtick arm above swallows them.
      if (expr[match.index] === '`') {
        for (const inner of literalText(match).matchAll(INTERPOLATION)) {
          for (const lit of inner[1].matchAll(LITERALS)) {
            // Skip the operand of a comparison: `${mode === 'lhs-first' ? 'a' : 'b'}`
            // names a and b, not lhs-first.
            if (/[=!]==?\s*$/.test(inner[1].slice(0, lit.index))) continue;
            tokens.push(...wordsOf(literalText(lit)));
          }
        }
      }
    }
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

/** Declarations compared across the two copies: spacing and separators folded. */
const normaliseBody = (body) =>
  body
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*([:;,])\s*/g, '$1')
    .replace(/;+$/, '')
    .trim();

/**
 * Class selectors a stylesheet defines, with CSS escapes removed: name -> the
 * selector as written and its declarations, so the two copies of the fallback
 * block can be compared by value and not only by name.
 */
function selectorsIn(text) {
  const css = text.replace(/\\\\/g, '\\');
  const skip = new Set(['{', '}', ',', ' ', '\n', '\r', '\t', '>', '~', '+', ')', '(', '[', ':', '.', '*', ';']);
  const defined = new Map();
  // A selector is only the text between the last block boundary and the `{`
  // that opens a rule. Walking the whole stylesheet instead reads every decimal
  // in a declaration (`margin-bottom:.25rem`) as a class called `25rem`.
  const stack = [];
  let blockStart = 0;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === '}') {
      stack.pop();
      blockStart = i + 1;
      continue;
    }
    if (ch !== '{') continue;
    const segment = css.slice(blockStart, i);
    const isAtRule = segment.trim().startsWith('@');
    const rulesAllowed = stack.length === 0 || stack[stack.length - 1] === 'at';
    if (!isAtRule && rulesAllowed) {
      const close = css.indexOf('}', i);
      const body = close > i ? normaliseBody(css.slice(i + 1, close)) : '';
      for (let j = 0; j < segment.length; j++) {
        if (segment[j] !== '.') continue;
        // A dot after a word is a value (`1.5rem`), not a selector.
        if (j > 0 && /[A-Za-z0-9_-]/.test(segment[j - 1])) continue;
        const selectorStart = j;
        let name = '';
        let escaped = false;
        for (j += 1; j < segment.length; j++) {
          const token = segment[j];
          if (escaped) { name += token; escaped = false; continue; }
          if (token === '\\') {
            // Tailwind escapes a leading digit as its hex code: '.\32xl\:block' is
            // the selector for `2xl:block`. Reading it literally would file that
            // class under `32xl:block` and report the real one as missing.
            const hex = /^[0-9a-fA-F]{1,6}/.exec(segment.slice(j + 1, j + 7));
            if (hex) {
              name += String.fromCharCode(parseInt(hex[0], 16));
              j += hex[0].length;
              if (segment[j + 1] === ' ') j += 1;
            } else {
              escaped = true;
            }
            continue;
          }
          if (skip.has(token)) break;
          name += token;
        }
        if (name) {
          const raw = segment.slice(selectorStart, j).trim();
          // Keep every spelling: a class may be declared twice, and the second
          // spelling can still be one no browser parses.
          if (defined.has(name)) defined.get(name).variants.push(raw);
          else defined.set(name, { selector: raw, body, variants: [raw] });
        }
      }
    }
    stack.push(isAtRule ? 'at' : 'rule');
    blockStart = i + 1;
  }
  return defined;
}

const stylesheets = (name) =>
  selectorsIn((read(name).match(/<style[^>]*>[\s\S]*?<\/style>/g) || []).join('\n'));

const partFiles = readdirSync(ROOT).filter((name) => /^Part.*\.html$/.test(name)).sort();
const bundle = stylesheets('Styles.html');
const fallback = stylesheets('Index.html');
const preview = stylesheets('LocalPreview.html');
const resolvable = new Set([...bundle.keys(), ...fallback.keys()]);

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
  [...selectors.keys()].filter((name) => used.has(name) && !bundle.has(name)).sort();
const indexPatched = handDeclared(fallback);
const previewPatched = handDeclared(preview);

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

check('every fallback selector is one a browser can parse', () => {
  // A selector may only start with a digit if that digit is escaped, the way
  // Tailwind writes `2xl:block` as `.\32xl\:block`. `.2xl\:block` is invalid
  // CSS: the browser drops the whole rule while this file still counts the
  // class as declared, which is exactly how two dead rules survived.
  const unparseable = (selectors) =>
    [...selectors.entries()].flatMap(([name, entry]) =>
      entry.variants
        .filter((raw) => /^\.[0-9]/.test(raw))
        .map((raw) => `${raw}  (reads as ${name})`)
    );
  const bad = [
    ...unparseable(fallback).map((entry) => `Index.html: ${entry}`),
    ...unparseable(preview).map((entry) => `LocalPreview.html: ${entry}`)
  ];
  assert.deepEqual(
    bad,
    [],
    'these selectors start with an unescaped digit, so a browser drops the rule and the class renders as nothing:\n' +
      bad.map((entry) => `  ${entry}`).join('\n') +
      '\nRewrite the leading digit as its CSS hex escape, as the bundle does.'
  );
});

check('Index.html and the local preview declare the same fallback classes', () => {
  assert.deepEqual(
    previewPatched,
    indexPatched,
    'Index.html and LocalPreview.html disagree on the hand-written utilities'
  );
});

check('the two copies declare the same values, not just the same names', () => {
  const drift = indexPatched
    .filter((name) => preview.has(name) && preview.get(name).body !== fallback.get(name).body)
    .map(
      (name) =>
        `${name}\n    Index.html:       ${fallback.get(name).body}\n    LocalPreview.html: ${preview.get(name).body}`
    );
  assert.deepEqual(
    drift,
    [],
    'the same class holds different declarations in the two copies, so the Apps Script page and the local preview would render it differently:\n' +
      drift.join('\n')
  );
});

console.log(
  `utility coverage: ${partFiles.length} Part files, ${uses.size} classes used, ` +
    `${bundle.size} bundled selectors, ${indexPatched.length} hand-declared, ${dead.length} dead`
);

if (failures > 0) process.exitCode = 1;
