/**
 * Prints one slice of the live `_FFM_STATE_STORE` as JSON on stdout.
 *
 * build_local_preview.py runs this so the local preview reads the same Holidays
 * list as the live app. It uses the same clasp sign-in as
 * `npm run test:sheet-copy`.
 *
 * The workbook is downloaded as an Excel export through the Drive API, then the
 * state tab is read with the SheetJS copy in SheetJs.html. The clasp login needs
 * Drive read access once:
 *   clasp login --extra-scopes "https://www.googleapis.com/auth/drive.readonly"
 *
 * Usage: node tools/read-state-slice.mjs <slice>
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createTokenProvider } from './lib/sheet-copy-harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DRIVE_EXPORT = 'https://www.googleapis.com/drive/v3/files';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

/** Reassembles one slice from the state tab rows and returns its JSON text. */
function sliceText(rows, wanted, stateSheet) {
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

/** SheetJS from SheetJs.html (sets window.XLSX when run). */
function loadXlsx() {
  const html = readFileSync(join(ROOT, 'SheetJs.html'), 'utf8');
  const match = html.match(/<script[^>]*>([\s\S]*)<\/script>/i);
  if (!match) throw new Error('SheetJs.html has no script body to load.');
  const sandbox = { window: {} };
  vm.runInNewContext(match[1], sandbox);
  return sandbox.window.XLSX;
}

/** Downloads the workbook as .xlsx and returns the rows of the state tab. */
async function readRows(spreadsheetId, stateSheet) {
  const token = createTokenProvider()();
  const url =
    `${DRIVE_EXPORT}/${encodeURIComponent(spreadsheetId)}/export` +
    `?mimeType=${encodeURIComponent(XLSX_MIME)}`;
  let response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(180000)
    });
  } catch (error) {
    throw new Error(`Google Drive export request failed: ${error.message}`);
  }
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      message = (await response.json()).error.message || message;
    } catch {
      // The body is not JSON; the HTTP status is the message.
    }
    if (response.status === 401 || response.status === 403) {
      message +=
        '\nGive clasp read access to Drive once, then run the command again:\n' +
        '  clasp login --extra-scopes "https://www.googleapis.com/auth/drive.readonly"';
    }
    throw new Error(`Google Drive export failed (${response.status}): ${message}`);
  }
  const xlsx = loadXlsx();
  const workbook = xlsx.read(Buffer.from(await response.arrayBuffer()), { type: 'buffer' });
  const sheet = workbook.Sheets[stateSheet];
  if (!sheet) throw new Error(`sheet "${stateSheet}" was not found in the exported workbook`);
  return xlsx.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });
}

const slice = String(process.argv[2] || '').trim();
if (!slice) fail('Usage: node tools/read-state-slice.mjs <slice>', 2);

const code = readFileSync(join(ROOT, 'Code.js'), 'utf8');
const spreadsheetId = (code.match(/SPREADSHEET_ID:\s*'([^']+)'/) || [])[1];
const stateSheet = (code.match(/STATE_SHEET:\s*'([^']+)'/) || [])[1] || '_FFM_STATE_STORE';
if (!spreadsheetId) fail('Code.js has no CONFIG.SPREADSHEET_ID to read from.', 2);

try {
  const rows = await readRows(spreadsheetId, stateSheet);
  process.stdout.write(sliceText(rows, slice, stateSheet));
} catch (error) {
  fail(error.message);
}
