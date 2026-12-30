/**
 * Prints one slice of the live `_FFM_STATE_STORE` as JSON on stdout.
 *
 * build_local_preview.py runs this so the local preview reads the same Holidays
 * list as the live app instead of a hand copy. It uses the same clasp sign-in as
 * `npm run test:sheet-copy`.
 *
 * The rows are read with the Sheets API values endpoint when the login's Google
 * Cloud project enables the Sheets API. clasp's own OAuth client project does not
 * enable it, so on that failure the workbook is exported through the Drive API as
 * OpenDocument and the state tab is read from the export instead. For the Drive
 * path the clasp login needs read access to Drive once:
 *   clasp login --extra-scopes "https://www.googleapis.com/auth/drive.readonly"
 *
 * Usage: node tools/read-state-slice.mjs <slice>
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { odsSheetRows } from './lib/ods-sheet.mjs';
import {
  DEFAULT_DRIVE_BASE,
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

const ODS_MIME = 'application/vnd.oasis.opendocument.spreadsheet';
const DRIVE_SCOPE_HELP =
  'Give clasp read access to Drive once, then run the command again:\n' +
  '  clasp login --extra-scopes "https://www.googleapis.com/auth/drive.readonly"';

/** Reassembles one slice from the state tab rows and returns its JSON text. */
function sliceText(rows, wanted) {
  const chunks = [];
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() !== wanted) continue;
    chunks.push({
      idx: Number(rows[i][1]) || 0,
      count: Number(rows[i][2]) || 0,
      text: String(rows[i][4] || '')
    });
  }
  if (chunks.length === 0) throw new Error(`slice "${wanted}" was not found in ${stateSheet}`);
  chunks.sort((a, b) => a.idx - b.idx);
  const declared = chunks[0].count;
  if (!declared || chunks.length !== declared || chunks.some((c, i) => c.count !== declared || c.idx !== i)) {
    throw new Error(`slice "${wanted}" in ${stateSheet} has incomplete chunks`);
  }
  const text = chunks.map((c) => c.text).join('');
  JSON.parse(text);
  return text;
}

/** Exports the workbook through the Drive API as OpenDocument and returns its bytes. */
function driveWorkbook(spreadsheetId, token) {
  if (/["\\\r\n]/.test(token)) throw new Error('The Google access token has an unexpected character.');
  const dir = mkdtempSync(join(tmpdir(), 'ffm-state-slice-'));
  const file = join(dir, 'FMEC.ods');
  try {
    const url =
      `${DEFAULT_DRIVE_BASE}/files/${encodeURIComponent(spreadsheetId)}/export` +
      `?mimeType=${encodeURIComponent(ODS_MIME)}`;
    let raw;
    try {
      raw = execFileSync(
        'curl',
        ['-sS', '--max-time', '180', '-K', '-', '-o', file, '-w', '\n%{http_code}', url],
        { input: `header = "Authorization: Bearer ${token}"\n`, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
      );
    } catch (error) {
      throw new Error(`Google Drive export request failed: ${error.message}`);
    }
    const split = raw.lastIndexOf('\n');
    const status = Number(raw.slice(split + 1).trim());
    if (status < 200 || status >= 300) {
      let message = `HTTP ${status}`;
      try {
        const data = JSON.parse(readFileSync(file, 'utf8'));
        message = (data && data.error && data.error.message) || message;
      } catch {
        // The body is not JSON; the HTTP status is the message.
      }
      const error = new Error(`Google Drive export failed (${status}): ${message}`);
      error.status = status;
      if (status === 401 || status === 403) error.scopeHelp = true;
      throw error;
    }
    return readFileSync(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

try {
  const tokenProvider = createTokenProvider();
  const rest = createRestClient({ tokenProvider });
  let rows;
  try {
    rows = readSheetValues(rest, DEFAULT_SHEETS_BASE, spreadsheetId, stateSheet);
  } catch (error) {
    if (error.status !== 403) throw error;
    process.stderr.write('Note: the Sheets API is not available to this Google login; reading the workbook through the Drive API instead.\n');
    rows = odsSheetRows(driveWorkbook(spreadsheetId, tokenProvider()), stateSheet);
    if (!rows) throw new Error(`sheet "${stateSheet}" was not found in the exported workbook`);
  }
  process.stdout.write(sliceText(rows, slice));
} catch (error) {
  const help = error.scopeHelp ? DRIVE_SCOPE_HELP + '\n\n' + SCOPE_HELP : '';
  console.error(error.message + (help ? '\n' + help : ''));
  process.exit(1);
}
