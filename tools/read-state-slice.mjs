/**
 * Prints one slice of the live `_FFM_STATE_STORE` as JSON on stdout.
 *
 * build_local_preview.py runs this so the local preview reads the same Holidays
 * list as the live app instead of a hand copy. It uses the same clasp sign-in as
 * `npm run test:sheet-copy`; add the Sheets scope once with:
 *   clasp login --extra-scopes "https://www.googleapis.com/auth/spreadsheets"
 *
 * Usage: node tools/read-state-slice.mjs <slice>
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_SHEETS_BASE,
  SCOPE_HELP,
  createRestClient,
  createTokenProvider,
  readSheetValues
} from './lib/sheet-copy-harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const slice = String(process.argv[2] || '').trim();
if (!slice) {
  console.error('Usage: node tools/read-state-slice.mjs <slice>');
  process.exit(2);
}

const code = readFileSync(join(ROOT, 'Code.js'), 'utf8');
const spreadsheetId = (code.match(/SPREADSHEET_ID:\s*'([^']+)'/) || [])[1];
const stateSheet = (code.match(/STATE_SHEET:\s*'([^']+)'/) || [])[1] || '_FFM_STATE_STORE';
if (!spreadsheetId) {
  console.error('Code.js has no CONFIG.SPREADSHEET_ID to read from.');
  process.exit(2);
}

try {
  const rest = createRestClient({ tokenProvider: createTokenProvider() });
  const rows = readSheetValues(rest, DEFAULT_SHEETS_BASE, spreadsheetId, stateSheet);
  const chunks = [];
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() !== slice) continue;
    chunks.push({
      idx: Number(rows[i][1]) || 0,
      count: Number(rows[i][2]) || 0,
      text: String(rows[i][4] || '')
    });
  }
  if (chunks.length === 0) throw new Error(`slice "${slice}" was not found in ${stateSheet}`);
  chunks.sort((a, b) => a.idx - b.idx);
  const declared = chunks[0].count;
  if (!declared || chunks.length !== declared || chunks.some((c, i) => c.count !== declared || c.idx !== i)) {
    throw new Error(`slice "${slice}" in ${stateSheet} has incomplete chunks`);
  }
  const text = chunks.map((c) => c.text).join('');
  JSON.parse(text);
  process.stdout.write(text);
} catch (error) {
  console.error(error.message + (error.scopeHelp ? '\n' + SCOPE_HELP : ''));
  process.exit(1);
}
