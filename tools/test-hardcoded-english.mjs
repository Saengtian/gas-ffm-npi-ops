/**
 * A view is only translated as far as its copy goes through `tr()`. A literal
 * baked into JSX keeps printing English in Thai and Japanese, and nothing else
 * in the suite notices: the message table is complete, the key resolves, the
 * screen simply shows English.
 *
 * This guards the surfaces that were still leaking: the KPI deep dive, the
 * build matrix and the Cpk matrix/spec/import views. Each is named in REGIONS
 * below by component, so adding a translated surface is one line here and any
 * new literal fails the build with its line number.
 *
 * The scan looks only at copy a reader can see — JSX text, and the attributes
 * that reach assistive tech or a tooltip — so genuine data strings (model names,
 * stored status text, spec values) are not mistaken for UI copy.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;

function check(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL ${name}: ${error.message}`);
  }
}

/** Components in these files whose copy must already be translated. */
const REGIONS = [
  { label: 'the KPI deep dive', files: ['Part5_Modules.html'], components: /^Kpi/ },
  { label: 'the build matrix', files: ['Part4_ViewsB.html', 'Part5_Modules.html'], components: /^BuildMatrix/ },
  { label: 'the Cpk matrix, specs and import', files: ['Part3_ViewsA.html', 'Part4_ViewsB.html', 'Part5_Modules.html'], components: /^(Cpk|Matrix)/ }
];

/** Copy a reader sees: `>Text<`, `{'Text'}`, and the labelled attributes. */
const PATTERNS = [
  { kind: 'text', regex: />\s*([A-Z][^<>{}]{7,}?)\s*</g },
  { kind: 'text', regex: />\s*\{\s*'([^']{7,}?)'\s*\}\s*</g },
  { kind: 'attribute', regex: /(?:aria-label|title|placeholder|alt)="([^"{}]{7,}?)"/g },
  { kind: 'attribute', regex: /(?:aria-label|title|placeholder|alt)=\{\s*'([^'{}]{7,}?)'\s*\}/g },
  { kind: 'prop', regex: /\b(?:emptyText|emptyLabel|heading|description|hint|note)=\{\s*'([^'{}]{7,}?)'\s*\}/g }
];

/**
 * English prose, as opposed to a token: at least two words, a lowercase letter,
 * no expression syntax that would mean the regex spanned code rather than copy.
 */
function looksLikeEnglish(value) {
  const text = value.trim();
  if (!/[a-z]/.test(text) || !/\s/.test(text)) return false;
  // A `>` … `<` that spanned code rather than copy shows up as statements.
  if (/[{}<>]|&&|\|\||=>|;|\b(?:let|const|return|function|Math)\.?\b/.test(text)) return false;
  if (/^\s*(?:https?:|\/|\.|#)/.test(text)) return false;
  return true;
}

/**
 * Placeholder values that show the shape of the data rather than describe it, so
 * they stay as typed in every language.
 */
const DATA_EXAMPLES = new Set(['610-00873-03 / Rev.02']);

/**
 * Keys whose Thai and Japanese text is legitimately the English text: audit
 * acronyms and the part-number field read the same on a shop floor everywhere.
 */
const SAME_IN_EVERY_LANGUAGE = new Set(['matrix.apnRev', 'matrix.iqc', 'matrix.ipqc', 'matrix.ort']);

/** Every function body whose name belongs to a component set. */
function components(source, names) {
  const found = [...source.matchAll(/\nfunction (\w+)\(/g)];
  const bodies = [];
  found.forEach((match, index) => {
    if (!names.test(match[1])) return;
    const start = match.index;
    const end = index + 1 < found.length ? found[index + 1].index : source.length;
    bodies.push({ name: match[1], start, body: source.slice(start, end) });
  });
  return bodies;
}

/** Hardcoded copy inside one snippet of source, with 1-based line numbers. */
export function findHardcodedEnglish(source, lineOffset = 0) {
  const hits = [];
  for (const { kind, regex } of PATTERNS) {
    for (const match of source.matchAll(regex)) {
      const value = match[1];
      if (!looksLikeEnglish(value) || DATA_EXAMPLES.has(value.trim())) continue;
      const line = lineOffset + source.slice(0, match.index).split('\n').length;
      hits.push({ kind, line, text: value.trim() });
    }
  }
  return hits;
}

/**
 * Self-test: the scanner has to fail on a literal and stay quiet on `tr()`.
 * Without this, a regex that quietly matches nothing would look like a clean
 * codebase.
 */
check('the scan catches untranslated copy and accepts tr()', () => {
  const bad = [
    '<p className="x">Click a row to scope the deep dive.</p>',
    '<button aria-label="Download this deep dive as CSV">x</button>',
    "<span>{'No valid capability reading yet'}</span>",
    '<KpiBarRows emptyText={\'No loss records in this range.\'} />'
  ].join('\n');
  const caught = findHardcodedEnglish(bad);
  if (caught.length !== 4) throw new Error(`expected 4 hits, got ${caught.length}: ${JSON.stringify(caught)}`);

  const good = [
    '<p className="x">{tr(\'deepDive.scopeHint\')}</p>',
    '<button aria-label={tr(\'deepDive.downloadCsv\')}>{tr(\'deepDive.downloadCsv\')}</button>',
    '<span>{count} runs</span>',
    '<KpiBarRows emptyText={tr(\'deepDive.noRows\')} />'
  ].join('\n');
  const quiet = findHardcodedEnglish(good);
  if (quiet.length) throw new Error(`false positives: ${JSON.stringify(quiet)}`);
});

for (const region of REGIONS) {
  check(`${region.label} has no hardcoded English copy`, () => {
    const problems = [];
    for (const file of region.files) {
      const source = readFileSync(join(ROOT, file), 'utf8');
      for (const part of components(source, region.components)) {
        const offset = source.slice(0, part.start).split('\n').length;
        for (const hit of findHardcodedEnglish(part.body, offset - 1)) {
          problems.push(`${file}:${hit.line} (${part.name}) "${hit.text}"`);
        }
      }
    }
    if (problems.length) {
      throw new Error(
        `${problems.length} literal(s) print English in every language — wrap them in tr():\n    ` +
          problems.join('\n    ')
      );
    }
  });
}

/** The `LANGUAGE_MESSAGES` table, so the keys used above can be resolved. */
function messageTable() {
  const source = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8');
  const start = source.indexOf('const LANGUAGE_MESSAGES = {');
  const end = source.indexOf('\n};', start);
  if (start === -1 || end === -1) throw new Error('LANGUAGE_MESSAGES table not found');
  return new Function(`return ${source.slice(start + 'const LANGUAGE_MESSAGES = '.length, end + 2)}`)();
}

/** `tr('…')` keys used inside the guarded components. */
function usedKeys() {
  const keys = new Map();
  for (const region of REGIONS) {
    for (const file of region.files) {
      const source = readFileSync(join(ROOT, file), 'utf8');
      for (const part of components(source, region.components)) {
        for (const match of part.body.matchAll(/\btr\(\s*'([^']+)'/g)) {
          if (!keys.has(match[1])) keys.set(match[1], `${file} ${part.name}`);
        }
      }
    }
  }
  return keys;
}

check('every key the deep dive and matrices use resolves in all three languages', () => {
  const table = messageTable();
  const keys = usedKeys();
  if (keys.size < 40) throw new Error(`only ${keys.size} keys found — the scan missed the components`);
  const problems = [];
  for (const [key, where] of keys) {
    for (const language of ['en', 'th', 'ja']) {
      const value = table[language] && table[language][key];
      if (!value) problems.push(`${language}: ${key} (${where})`);
    }
  }
  if (problems.length) throw new Error(`unresolved keys: ${problems.slice(0, 10).join('; ')}`);
});

/**
 * Thai and Japanese must be real translations, not English copied across: a key
 * whose `th` value equals its `en` value still reads as English on screen.
 */
check('Thai and Japanese translate the deep dive and matrix keys', () => {
  const table = messageTable();
  const problems = [];
  for (const [key, where] of usedKeys()) {
    if (SAME_IN_EVERY_LANGUAGE.has(key)) continue;
    if (table.th[key] === table.en[key]) problems.push(`th: ${key} (${where})`);
    if (table.ja[key] === table.en[key]) problems.push(`ja: ${key} (${where})`);
  }
  if (problems.length) throw new Error(`untranslated: ${problems.slice(0, 10).join('; ')}`);
});

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall hardcoded-English checks passed');
