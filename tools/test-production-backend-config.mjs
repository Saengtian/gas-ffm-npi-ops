import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT_ID = '1P6bU0XMzVJUglNiq5CmfUgiIQ7qQizjYlDhmiFcKH41jAreRiB1dYMME';
const SHEET_ID = '1EEna6prUDWOnF0CbAGNRZG7vdfItY_fyl4b5mt6_jso';
const WEB_URL = 'https://script.google.com/a/macros/minebea.co.th/s/AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA/exec';
const OLD_SCRIPT_ID = '1r6-i8qZFFKzkmaTTYK9j1Yg2ESGK1Wib7KUb3vXPT6uwv8Fz-Lm8mSWj';
const OLD_SHEET_ID = '1ViH2Iu-8xzqezh2Pl0KExNt4fINu0j2GgIkU3MNxawA';
const OLD_DEPLOYMENT_ID = 'AKfycbyIK-nbEIlPPn1y58w2pJR3IvLIzcRfsbBH863mDNNjXE9DP_ThWnlrEHXXZXmSx28myQ';

const clasp = JSON.parse(readFileSync(join(ROOT, '.clasp.json'), 'utf8'));
const code = readFileSync(join(ROOT, 'Code.js'), 'utf8');
const configValue = (key) => {
  const match = code.match(new RegExp(`${key}: '([^']+)'`));
  assert.ok(match, `${key} missing from Code.js`);
  return match[1];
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

test('clasp targets the new Apps Script project', () => {
  assert.equal(clasp.scriptId, SCRIPT_ID);
});

test('backend constants use the new sheet and script', () => {
  assert.equal(configValue('SPREADSHEET_ID'), SHEET_ID);
  assert.equal(configValue('GAS_SCRIPT_ID'), SCRIPT_ID);
});

test('web URL appears in both header and CONFIG', () => {
  assert.equal(configValue('WEB_APP_URL'), WEB_URL);
  assert.equal(code.split(WEB_URL).length - 1, 2);
});

test('no old production identifiers remain', () => {
  for (const old of [OLD_SCRIPT_ID, OLD_SHEET_ID, OLD_DEPLOYMENT_ID]) {
    assert.equal(code.includes(old), false, `old identifier still in Code.js: ${old}`);
  }
});
