/**
 * The delete's outcome and the section share line are copy, not data: a Thai or
 * Japanese operator reads the confirmation in their language and then the result
 * in English if a template literal creeps back in.
 *
 * The rendered test cannot catch that on its own, because the English render of a
 * translated key is byte-identical to the literal it replaced. So these checks
 * pin the source: the handler and the share line must resolve through tr(), and
 * the Thai and Japanese values must be real translations of those keys, not the
 * English text copied across.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let checks = 0;
const check = (label, fn) => {
  fn();
  checks += 1;
  console.log(`PASS ${label}`);
};

const part1 = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8');
const part2 = readFileSync(join(ROOT, 'Part2_App.html'), 'utf8');
const part3 = readFileSync(join(ROOT, 'Part3_ViewsA.html'), 'utf8');

/** The `LANGUAGE_MESSAGES` table, evaluated as the app evaluates it. */
function messageTable() {
  const start = part1.indexOf('const LANGUAGE_MESSAGES = {');
  const end = part1.indexOf('\n};', start);
  if (start === -1 || end === -1) throw new Error('LANGUAGE_MESSAGES table not found');
  return new Function(`return ${part1.slice(start + 'const LANGUAGE_MESSAGES = '.length, end + 2)}`)();
}
const table = messageTable();

check('the delete outcome goes through tr(), not an English template', () => {
  assert.match(
    part2,
    /tr\('cpk\.deleteColumnToast'/,
    'the Cpk column delete toast no longer resolves through cpk.deleteColumnToast'
  );
  assert.doesNotMatch(
    part2,
    /Deleted Cpk column/,
    'an English delete toast template is back in the App source'
  );
});

check('the section share line goes through tr(), not English fragments', () => {
  assert.match(part3, /tr\('cpk\.sectionShare'/, 'the share percentage no longer resolves through cpk.sectionShare');
  assert.match(
    part3,
    /tr\('cpk\.sectionProvisional'/,
    'the provisional count no longer resolves through cpk.sectionProvisional'
  );
  assert.match(
    part3,
    /tr\('cpk\.sectionReference'/,
    'the reference count no longer resolves through cpk.sectionReference'
  );
  assert.match(part3, /tr\('overview\.skipped'/, 'the skipped reason list no longer resolves through tr()');
  // The removed literals: a percentage and a bare "provisional"/"skipped:" beside
  // data. The matrix still draws the band chips, so only these forms are banned.
  assert.doesNotMatch(part3, /Cpk ≥ 1\.33: \{/, 'a literal share heading is back in the section line');
  assert.doesNotMatch(part3, /\} provisional</, 'a literal provisional count is back in the section line');
  assert.doesNotMatch(part3, /skipped: \{/, 'a literal skipped label is back in the section line');
});

check('every new key exists in English, Thai and Japanese', () => {
  const keys = [
    'cpk.deleteColumnToast',
    'cpk.sectionShare',
    'cpk.sectionProvisional',
    'cpk.sectionReference'
  ];
  const missing = [];
  keys.forEach((key) => {
    ['en', 'th', 'ja'].forEach((language) => {
      if (!String(table[language] && table[language][key] || '').trim()) missing.push(`${language}: ${key}`);
    });
  });
  assert.deepEqual(missing, [], `keys missing from the language table: ${missing.join(', ')}`);
});

check('Thai and Japanese translate the new keys instead of copying English', () => {
  ['cpk.deleteColumnToast', 'cpk.sectionShare', 'cpk.sectionProvisional', 'cpk.sectionReference'].forEach(
    (key) => {
      assert.notEqual(table.th[key], table.en[key], `th: ${key} is still the English text`);
      assert.notEqual(table.ja[key], table.en[key], `ja: ${key} is still the English text`);
    }
  );
});

check('the translations keep the placeholders they interpolate', () => {
  const placeholders = (value) => (String(value).match(/\{(\w+)\}/g) || []).sort().join(',');
  const expected = {
    'cpk.deleteColumnToast': '{context},{count}',
    'cpk.sectionShare': '{pass},{pct},{total}',
    'cpk.sectionProvisional': '{count}',
    'cpk.sectionReference': '{count}'
  };
  Object.entries(expected).forEach(([key, want]) => {
    ['en', 'th', 'ja'].forEach((language) => {
      assert.equal(
        placeholders(table[language][key]),
        want,
        `${language}: ${key} does not carry ${want}`
      );
    });
  });
});

console.log(`\n${checks} checks passed`);
