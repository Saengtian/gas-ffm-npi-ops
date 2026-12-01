/**
 * The message table is the single place UI strings live, so it has to hold three
 * complete copies of the same key set: a key added to English only would fall
 * back silently, and a key deleted from English would print its raw id.
 *
 * Also checks that the status vocabulary the engine can emit has a label key,
 * and that every `tr('…')` / `t('…')` lookup used in a Part file resolves.
 */
import { readFileSync, readdirSync } from 'node:fs';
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

const source = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8');
const start = source.indexOf('const LANGUAGE_MESSAGES = {');
const end = source.indexOf('\n};', start);
if (start === -1 || end === -1) throw new Error('LANGUAGE_MESSAGES table not found');
const table = new Function(`return ${source.slice(start + 'const LANGUAGE_MESSAGES = '.length, end + 2)}`)();

const languages = Object.keys(table);
const englishKeys = Object.keys(table.en);

check('table defines English, Thai and Japanese', () => {
  const missing = ['en', 'th', 'ja'].filter((code) => !table[code]);
  if (missing.length) throw new Error(`missing languages: ${missing.join(', ')}`);
});

check('Thai and Japanese carry exactly the English key set', () => {
  const base = new Set(englishKeys);
  const problems = [];
  languages.filter((code) => code !== 'en').forEach((code) => {
    const keys = new Set(Object.keys(table[code]));
    const missing = [...base].filter((key) => !keys.has(key));
    const extra = [...keys].filter((key) => !base.has(key));
    if (missing.length) problems.push(`${code} missing ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? ` (+${missing.length - 6})` : ''}`);
    if (extra.length) problems.push(`${code} extra ${extra.slice(0, 6).join(', ')}`);
  });
  if (problems.length) throw new Error(problems.join('; '));
});

check('no English message is blank', () => {
  const blank = englishKeys.filter((key) => !String(table.en[key]).trim());
  if (blank.length) throw new Error(`blank values: ${blank.join(', ')}`);
});

check('every status the engine can emit has a label key', () => {
  const toneStart = source.indexOf('const STATUS_TONE_BY_STATUS = {');
  const toneEnd = source.indexOf('\n};', toneStart);
  const toneBlock = source.slice(toneStart, toneEnd);
  const statuses = [...toneBlock.matchAll(/^\s{2}(?:'([^']+)'|([A-Za-z0-9]+)):\s*'/gm)].map(
    (m) => m[1] || m[2]
  );
  const mapStart = source.indexOf('const STATUS_MESSAGE_KEYS = {');
  const mapEnd = source.indexOf('\n};', mapStart);
  const mapBlock = source.slice(mapStart, mapEnd);
  const mapped = [...mapBlock.matchAll(/^\s{2}(?:'([^']+)'|([A-Za-z0-9]+)):\s*'([^']+)'/gm)].map(
    (m) => m[1] || m[2]
  );
  const missing = statuses.filter((status) => !mapped.includes(status));
  if (missing.length) throw new Error(`statuses without a label key: ${missing.join(', ')}`);
});

check('every tr()/t() key used in a Part file exists in the table', () => {
  const files = readdirSync(ROOT).filter((name) => /^Part.*\.html$/.test(name));
  const used = new Set();
  files.forEach((file) => {
    const text = readFileSync(join(ROOT, file), 'utf8');
    for (const match of text.matchAll(/\b(?:tr|t)\(\s*'([A-Za-z][\w.-]*)'/g)) used.add(match[1]);
  });
  const unknown = [...used].filter((key) => !(key in table.en));
  if (unknown.length) throw new Error(`keys not in the table: ${unknown.join(', ')}`);
});

if (failures) {
  console.log(`\n${failures} language check(s) failed`);
  process.exit(1);
}
console.log('\nLanguage tables consistent');
