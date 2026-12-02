/**
 * Stored records keep their English text — the mapping tables are what turn that
 * text into a translated label. So each `*_MESSAGE_KEYS` entry is a promise: the
 * stored text on the left is exactly the English message on the right.
 *
 * If the wording in `LANGUAGE_MESSAGES` is edited without the map (or the map
 * without the table), the lookup misses and the surface silently prints English
 * again — no error, no missing key. This test fails on that drift instead.
 *
 * The maps are evaluated from the real source, not re-typed here, so a new entry
 * is covered the moment it lands.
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

const mapNames = [...source.matchAll(/^const ([A-Z0-9_]+_MESSAGE_KEYS) = \{/gm)].map((match) => match[1]);
const maps = mapNames.map((name) => ({
  name,
  entries: Object.entries(
    new Function('TASK_UNCATEGORISED', `return ${objectLiteralAfter(source, `const ${name} = {`)}`)(
      TASK_UNCATEGORISED
    )
  )
}));

check('every label map is found and carries entries', () => {
  if (maps.length === 0) throw new Error('no *_MESSAGE_KEYS maps found in Part1_Data.html');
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
