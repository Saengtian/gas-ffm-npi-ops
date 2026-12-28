/**
 * APP_SETTINGS_DEFAULTS in Part1_Data.html and SETTINGS_LABELS / SETTINGS_DEFAULTS
 * in Code.js must list the same settings and defaults.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const part1 = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8');
const code = readFileSync(join(ROOT, 'Code.js'), 'utf8');

/** One `const NAME = { ... };` declaration, up to its closing line. */
function declaration(source, name) {
  const match = source.match(new RegExp(`^const ${name} = \\{[\\s\\S]*?\\n\\};`, 'm'));
  assert.ok(match, `${name} is missing`);
  return match[0];
}

const kpiCards = part1.match(/^const APP_KPI_CARDS = \[[\s\S]*?\n\];/m);
assert.ok(kpiCards, 'APP_KPI_CARDS is missing');

const clientDefaults = new Function(
  'SEEDED_GATE_APPROVERS',
  [
    kpiCards[0],
    declaration(part1, 'KPI_TARGETS'),
    declaration(part1, 'APP_SCOPE_DEFAULTS'),
    declaration(part1, 'APP_SETTINGS_DEFAULTS'),
    'return APP_SETTINGS_DEFAULTS;'
  ].join('\n')
)({});

const { SETTINGS_LABELS, SETTINGS_DEFAULTS } = new Function(
  [
    declaration(code, 'SETTINGS_LABELS'),
    declaration(code, 'SETTINGS_DEFAULTS'),
    'return { SETTINGS_LABELS, SETTINGS_DEFAULTS };'
  ].join('\n')
)();

try {
  assert.deepEqual(
    Object.keys(clientDefaults).sort(),
    Object.keys(SETTINGS_LABELS).sort(),
    'settings keys differ between APP_SETTINGS_DEFAULTS and SETTINGS_LABELS'
  );
  for (const key of Object.keys(SETTINGS_DEFAULTS)) {
    assert.deepEqual(
      SETTINGS_DEFAULTS[key],
      clientDefaults[key],
      `default for ${key} differs between Part1_Data.html and Code.js`
    );
  }
  console.log('PASS settings defaults and labels match between Part1_Data.html and Code.js');
} catch (err) {
  console.error(`FAIL settings defaults and labels match between Part1_Data.html and Code.js: ${err.message}`);
  process.exitCode = 1;
}
