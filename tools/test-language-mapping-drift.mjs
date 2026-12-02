/**
 * Stored records keep their English text — the mapping tables are what turn that
 * text into a translated label. So each label-map entry is a promise: the stored
 * text on the left is exactly the English message on the right.
 *
 * If the wording in `LANGUAGE_MESSAGES` is edited without the map (or the map
 * without the table), the lookup misses and the surface silently prints English
 * again — no error, no missing key. This test fails on that drift instead.
 *
 * The maps are swept from an explicit LABEL_MAPS registry rather than discovered
 * by a name suffix, so a map called something unusual is still covered, and a
 * registered map that disappears fails loudly instead of quietly shrinking the
 * sweep. A structural scan backstops the other direction: any top-level literal
 * that maps stored text to message keys but is absent from the registry is
 * reported, so a newly added map cannot be forgotten here.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8');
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

const list = (items, limit = 6) =>
  `${items.slice(0, limit).join('; ')}${items.length > limit ? ` (+${items.length - limit} more)` : ''}`;

/** The `{ … }` literal that starts at the first `{` after `marker`, braces matched. */
function objectLiteralAfter(text, marker) {
  const start = text.indexOf(marker);
  if (start === -1) throw new Error(`map not found: ${marker}`);
  const open = text.indexOf('{', start);
  let depth = 0;
  let inString = null;
  for (let i = open; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (char === '\\') i += 1;
      else if (char === inString) inString = null;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') inString = char;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(open, i + 1);
    }
  }
  throw new Error(`unclosed map: ${marker}`);
}

const tableStart = source.indexOf('const LANGUAGE_MESSAGES = {');
const tableEnd = source.indexOf('\n};', tableStart);
if (tableStart === -1 || tableEnd === -1) throw new Error('LANGUAGE_MESSAGES table not found');
const table = new Function(
  `return ${source.slice(tableStart + 'const LANGUAGE_MESSAGES = '.length, tableEnd + 2)}`
)();
const english = table.en || {};

// The one map with a computed key: its text lives in the same source.
const uncategorised = source.match(/const TASK_UNCATEGORISED = '([^']*)';/);
if (!uncategorised) throw new Error('TASK_UNCATEGORISED not found');
const TASK_UNCATEGORISED = uncategorised[1];

/**
 * Every map that turns stored English text into a `LANGUAGE_MESSAGES` key, named
 * on purpose. Adding a map means adding it here; deleting or renaming a listed
 * map fails the first check below instead of silently reducing coverage.
 */
const LABEL_MAPS = [
  'STATUS_MESSAGE_KEYS',
  'PROCESS_STEP_MESSAGE_KEYS',
  'STATION_MESSAGE_KEYS',
  'DOWNTIME_CATEGORY_MESSAGE_KEYS',
  'KPI_FORMULA_MESSAGE_KEYS',
  'COST_STAGE_MESSAGE_KEYS',
  'COST_CATEGORY_MESSAGE_KEYS',
  'GATE_CRITERION_MESSAGE_KEYS',
  'GATE_CRITERION_CATEGORY_KEYS',
  'ISSUE_CATEGORY_MESSAGE_KEYS',
  'TASK_CATEGORY_MESSAGE_KEYS'
];

const maps = [];
const unusable = [];
LABEL_MAPS.forEach((name) => {
  const marker = `const ${name} = {`;
  if (!source.includes(marker)) {
    unusable.push(`${name} (not declared)`);
    return;
  }
  try {
    const entries = Object.entries(
      new Function('TASK_UNCATEGORISED', `return ${objectLiteralAfter(source, marker)}`)(TASK_UNCATEGORISED)
    );
    maps.push({ name, entries });
  } catch (error) {
    unusable.push(`${name} (${error.message})`);
  }
});

/** A literal whose entries are all `'text': 'value'` pairs, so evaluating it is safe. */
const STRING_PAIR_LITERAL =
  /^\{\s*(?:(?:'(?:[^'\\]|\\.)*'|[A-Za-z0-9_$]+|\[[A-Za-z0-9_$]+\])\s*:\s*'(?:[^'\\]|\\.)*'\s*,?\s*)+\}$/;

/** Every top-level `const X = { … }` whose whole body is quoted string pairs. */
function topLevelStringMaps() {
  const found = [];
  const declaration = /^const ([A-Za-z0-9_$]+) = \{/gm;
  let match;
  while ((match = declaration.exec(source)) !== null) {
    let literal;
    try {
      literal = objectLiteralAfter(source, `const ${match[1]} = {`);
    } catch {
      continue;
    }
    if (!STRING_PAIR_LITERAL.test(literal)) continue;
    try {
      found.push({
        name: match[1],
        value: new Function('TASK_UNCATEGORISED', `return ${literal}`)(TASK_UNCATEGORISED)
      });
    } catch {
      // Not evaluable on its own (it reads another identifier) — not a label map.
    }
  }
  return found;
}

/** A label map is a literal whose every value is a key of the English table. */
function isLabelMap(value) {
  const entries = Object.entries(value);
  return entries.length > 0 && entries.every(([, key]) => typeof key === 'string' && typeof english[key] === 'string');
}

check('every registered label map is declared and readable', () => {
  if (unusable.length) {
    throw new Error(
      `${list(unusable)} — restore the map or drop it from LABEL_MAPS so the sweep matches the source`
    );
  }
  if (maps.length !== LABEL_MAPS.length) {
    throw new Error(`read ${maps.length} of ${LABEL_MAPS.length} registered label maps`);
  }
});

check('no label map is missing from the registry', () => {
  const unregistered = topLevelStringMaps()
    .filter(({ name, value }) => !LABEL_MAPS.includes(name) && isLabelMap(value))
    .map(({ name }) => name);
  if (unregistered.length) {
    throw new Error(
      `${unregistered.join(', ')} map stored text to message keys but are not in LABEL_MAPS — ` +
        'add them there so their entries are swept'
    );
  }
});

check('every label map carries entries', () => {
  const empty = maps.filter((map) => map.entries.length === 0).map((map) => map.name);
  if (empty.length) throw new Error(`empty label maps: ${empty.join(', ')}`);
});

check('every mapped message key exists in the English table', () => {
  const problems = maps.flatMap((map) =>
    map.entries
      .filter(([, key]) => typeof english[key] !== 'string')
      .map(([text, key]) => `${map.name} ${JSON.stringify(text)} -> ${key} (no English message)`)
  );
  if (problems.length) throw new Error(list(problems));
});

check('each stored text is exactly the English value of its mapped key', () => {
  const problems = maps.flatMap((map) =>
    map.entries
      .filter(([text, key]) => typeof english[key] === 'string' && english[key] !== text)
      .map(
        ([text, key]) =>
          `${map.name} ${JSON.stringify(text)} -> ${key} (English says ${JSON.stringify(english[key])})`
      )
  );
  if (problems.length) {
    throw new Error(
      `${problems.length} label(s) would fall back to English: ${list(problems, 8)} — ` +
        'update the map key or the English wording so the two match'
    );
  }
});

if (failures) {
  console.log(`\n${failures} label mapping check(s) failed`);
  process.exit(1);
}
console.log(
  `\n${maps.length} label maps, ${maps.reduce((sum, map) => sum + map.entries.length, 0)} entries, all pointing at their English text`
);
