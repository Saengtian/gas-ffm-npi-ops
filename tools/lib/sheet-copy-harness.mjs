/**
 * Local Apps Script services backed by the real Google Sheets and Drive APIs.
 *
 * `tools/sheet-copy-test.mjs` uses this harness to run the real Code.js save,
 * history, upload and clear paths against a disposable copy of the live Sheet.
 * It is deliberately synchronous, because Apps Script server code is synchronous.
 * Each REST call goes through `curl`, which is already required by deploy.sh.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const DEFAULT_SHEETS_BASE = 'https://sheets.googleapis.com/v4';
export const DEFAULT_DRIVE_BASE = 'https://www.googleapis.com/drive/v3';
export const DEFAULT_OAUTH_URL = 'https://oauth2.googleapis.com/token';
export const DEFAULT_TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';

/** Scopes the Sheet copy test needs: copy and delete in Drive, read and write Sheets. */
export const REQUIRED_SCOPES = [
  { url: 'https://www.googleapis.com/auth/spreadsheets', name: 'Sheets' },
  { url: 'https://www.googleapis.com/auth/drive', name: 'Drive' }
];

/** The required scopes that a Google tokeninfo reply does not list. */
export function missingScopes(info) {
  const granted = String((info && info.scope) || '').split(/\s+/);
  return REQUIRED_SCOPES.filter((scope) => !granted.includes(scope.url));
}

/**
 * Fail before any Drive or Sheets call when the Google login lacks the Sheets or
 * Drive scope, so the user gets the missing scope names and not a late 403.
 * If tokeninfo cannot be read, the caller continues to the API checks.
 */
export function preflightScopes(rest, options = {}) {
  const url = options.url || DEFAULT_TOKENINFO_URL;
  let info = null;
  try {
    info = rest.json('GET', url);
  } catch (error) {
    console.log(`Note: could not read the Google scope grant (${error.message}); continuing to the API checks.`);
    return;
  }
  const missing = missingScopes(info);
  if (missing.length === 0) {
    console.log('✓ Google login has the Sheets and Drive scopes');
    return;
  }
  const names = missing.map((scope) => scope.name).join(' and ');
  const urls = missing.map((scope) => scope.url).join(', ');
  const error = new Error(
    `The Google login is missing the ${names} scope${missing.length > 1 ? 's' : ''} (${urls}). ` +
      'Stopped before any Sheet copy was made.'
  );
  error.scopeHelp = true;
  throw error;
}

/** The guide printed when the credentials cannot call Sheets or Drive. */
export const SCOPE_HELP =
  'Google blocks the Sheets and Drive scopes on the built-in clasp sign-in client.\n' +
  'Sign in once with a Desktop OAuth client from a Google Cloud project in your organization:\n' +
  '  1. Enable the Google Sheets API, Google Drive API and Apps Script API in the project.\n' +
  '  2. Set the OAuth consent screen to Internal and create an OAuth client ID of type Desktop app.\n' +
  '  3. Download the client JSON and run:\n' +
  '     clasp login --creds <client_secret.json> --extra-scopes "https://www.googleapis.com/auth/spreadsheets,https://www.googleapis.com/auth/drive"\n' +
  '  4. Sign in as the Sheet owner, then run: node tools/check-google-scopes.mjs';

function redactError(error) {
  const text = String(error && error.message ? error.message : error || '');
  return text.replace(/Bearer\s+\S+/gi, 'Bearer [hidden]');
}

/** Decode one clasp credential entry into the fields this test needs. */
export function parseClaspCredentials(data, userKey = 'default') {
  const raw = data && typeof data === 'object' ? data : {};
  let entry = null;
  if (raw.tokens && typeof raw.tokens === 'object') {
    entry = raw.tokens[userKey] || null;
    if (!entry) {
      const keys = Object.keys(raw.tokens).filter((key) => raw.tokens[key]);
      if (keys.length === 1) entry = raw.tokens[keys[0]];
    }
  }
  if (!entry && raw.token && typeof raw.token === 'object') {
    const token = raw.token;
    const settings = raw.oauth2ClientSettings || {};
    entry = {
      client_id: settings.clientId || settings.client_id || '',
      client_secret: settings.clientSecret || settings.client_secret || '',
      refresh_token: token.refresh_token || '',
      access_token: token.access_token || '',
      expiry_date: token.expiry_date
    };
  }
  if (!entry && (raw.access_token || raw.refresh_token)) {
    entry = raw;
  }
  if (!entry) return null;
  return {
    clientId: String(entry.client_id || entry.clientId || '').trim(),
    clientSecret: String(entry.client_secret || entry.clientSecret || '').trim(),
    refreshToken: String(entry.refresh_token || entry.refreshToken || '').trim(),
    accessToken: String(entry.access_token || entry.accessToken || '').trim(),
    expiresAt: Number(entry.expiry_date || entry.expiresAt) || 0
  };
}

function findClaspCredentialFile(env) {
  if (env.FFM_SHEET_COPY_CLASPRC) return env.FFM_SHEET_COPY_CLASPRC;
  const local = join(process.cwd(), '.clasprc.json');
  if (existsSync(local)) return local;
  return join(homedir(), '.clasprc.json');
}

function curlForm(url, form) {
  let raw;
  try {
    raw = execFileSync(
      'curl',
      [
        '-sS',
        '--max-time',
        '60',
        '-X',
        'POST',
        '-H',
        'Content-Type: application/x-www-form-urlencoded',
        '--data-binary',
        '@-',
        '-w',
        '\n%{http_code}',
        url
      ],
      { input: form, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
    );
  } catch (error) {
    throw new Error(`Google sign-in request failed: ${redactError(error)}`);
  }
  const split = raw.lastIndexOf('\n');
  const status = Number(raw.slice(split + 1).trim());
  const text = raw.slice(0, split);
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error_description: text };
  }
  if (status < 200 || status >= 300) {
    throw new Error(
      `Google sign-in request failed (${status}): ${data.error_description || data.error || text || 'no response'}`
    );
  }
  return data;
}

/** Returns a function that supplies a valid OAuth access token, never printed. */
export function createTokenProvider(env = process.env) {
  const direct = String(env.FFM_SHEET_COPY_ACCESS_TOKEN || '').trim();
  if (direct) return () => direct;

  const oauthUrl = env.FFM_OAUTH_TOKEN_URL || DEFAULT_OAUTH_URL;
  let creds = null;
  return () => {
    if (!creds) {
      if (env.FFM_SHEET_COPY_REFRESH_TOKEN) {
        creds = {
          clientId: String(env.FFM_SHEET_COPY_CLIENT_ID || '').trim(),
          clientSecret: String(env.FFM_SHEET_COPY_CLIENT_SECRET || '').trim(),
          refreshToken: String(env.FFM_SHEET_COPY_REFRESH_TOKEN || '').trim(),
          accessToken: '',
          expiresAt: 0
        };
      } else {
        const file = findClaspCredentialFile(env);
        if (!existsSync(file)) {
          throw new Error(
            'No Google credentials found. Sign in with clasp, or set FFM_SHEET_COPY_ACCESS_TOKEN.\n' +
              SCOPE_HELP
          );
        }
        let parsed;
        try {
          parsed = JSON.parse(readFileSync(file, 'utf8'));
        } catch (error) {
          throw new Error(`Could not read clasp credentials (${file}): ${error.message}`);
        }
        creds = parseClaspCredentials(parsed, env.FFM_SHEET_COPY_USER || 'default');
        if (!creds) throw new Error(`No clasp credentials found in ${file}.\n${SCOPE_HELP}`);
      }
    }
    // clasp can store an access token without an expiry date. Refresh it when a
    // refresh token is available; a token without expiry and without a refresh
    // token can only be used as it is.
    const tokenIsFresh = creds.expiresAt > Date.now() + 60000;
    if (creds.accessToken && (tokenIsFresh || (!creds.expiresAt && !creds.refreshToken))) {
      return creds.accessToken;
    }
    if (!creds.refreshToken) {
      throw new Error(`No Google refresh token or usable access token was found.\n${SCOPE_HELP}`);
    }
    if (!creds.clientId || !creds.clientSecret) {
      throw new Error(
        'The clasp credentials do not include an OAuth client id and secret, so the token cannot be refreshed.\n' +
          SCOPE_HELP
      );
    }
    const form = new URLSearchParams({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      refresh_token: creds.refreshToken,
      grant_type: 'refresh_token'
    }).toString();
    const data = curlForm(oauthUrl, form);
    if (!data.access_token) throw new Error('Google sign-in returned no access token.');
    creds.accessToken = String(data.access_token);
    creds.expiresAt = Date.now() + Math.max(0, Number(data.expires_in) || 3000) * 1000;
    return creds.accessToken;
  };
}

/** Small synchronous HTTP client for Google REST APIs via curl. */
export function createRestClient({ tokenProvider, curl = execFileSync }) {
  function request(method, url, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    let input = '';
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      input = JSON.stringify(options.body);
    } else if (options.form !== undefined) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      input = options.form;
    }
    const needsAuth = options.auth !== false;
    if (needsAuth) headers.Authorization = `Bearer ${tokenProvider()}`;
    const args = ['-sS', '--max-time', '180', '-X', method];
    Object.keys(headers).forEach((name) => {
      args.push('-H', `${name}: ${headers[name]}`);
    });
    if (input) args.push('--data-binary', '@-');
    args.push('-w', '\n%{http_code}', url);
    let raw;
    try {
      raw = curl('curl', args, {
        input,
        encoding: 'utf8',
        maxBuffer: 128 * 1024 * 1024
      });
    } catch (error) {
      throw new Error(
        `Google API request failed (${method} ${redactUrl(url)}): ${redactError(
          error.stderr || error.message || error
        )}`
      );
    }
    const split = raw.lastIndexOf('\n');
    const status = Number(raw.slice(split + 1).trim());
    const text = raw.slice(0, split);
    let data = null;
    if (text.trim()) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (status < 200 || status >= 300) {
      const message =
        data && data.error && data.error.message
          ? data.error.message
          : data && data.error_description
            ? data.error_description
            : String(data || text || `HTTP ${status}`);
      const error = new Error(`Google API ${status} at ${redactUrl(url)}: ${message}`);
      error.status = status;
      error.body = data;
      if (/insufficient authentication scopes|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(message) || status === 403) {
        error.scopeHelp = true;
      }
      throw error;
    }
    return { status, data };
  }
  return {
    request,
    json(method, url, options) {
      return request(method, url, options).data;
    }
  };
}

function redactUrl(url) {
  return String(url).replace(/([?&](?:access_token|token)=)[^&]+/gi, '$1[hidden]');
}

export function quoteSheet(title) {
  return `'${String(title).replace(/'/g, "''")}'`;
}

export function numberToColumn(number) {
  let n = Math.max(1, Number(number) || 1);
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function columnToNumber(name) {
  let value = 0;
  for (const ch of String(name).toUpperCase()) value = value * 26 + (ch.charCodeAt(0) - 64);
  return value;
}

function normalizeCell(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  return value;
}

function isBlank(cell) {
  return cell === '' || cell === null || cell === undefined;
}

function normalizeMatrix(values) {
  if (!Array.isArray(values)) return [];
  return values.map((row) => (Array.isArray(row) ? row.map(normalizeCell) : []));
}

function a1For(title, startRow, startCol, numRows, numCols) {
  const start = `${numberToColumn(startCol)}${startRow}`;
  const end = `${numberToColumn(startCol + numCols - 1)}${startRow + numRows - 1}`;
  return `${quoteSheet(title)}!${start === end ? start : `${start}:${end}`}`;
}

/** Read persisted values directly from the copied Sheet, bypassing the cache. */
export function readSheetValues(rest, sheetsBase, spreadsheetId, title) {
  const url =
    `${sheetsBase}/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/` +
    `${encodeURIComponent(quoteSheet(title))}?majorDimension=ROWS&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`;
  const data = rest.json('GET', url);
  const rows = normalizeMatrix(data && data.values);
  while (rows.length > 0 && rows[rows.length - 1].every(isBlank)) rows.pop();
  return rows;
}

/**
 * Minimal SpreadsheetApp backed by Sheets API v4. It validates range shapes and
 * grid bounds, caches each tab's values, and lets the Sheets API decide structural
 * rules (for example, refusing to delete all non-frozen rows).
 */
export function createSheetsApp({ rest, sheetsBase = DEFAULT_SHEETS_BASE, spreadsheetId, ownerEmail }) {
  const allowedId = String(spreadsheetId);
  const encodedId = encodeURIComponent(allowedId);
  let meta = null;
  const sheetAdapters = new Map();

  function sheetsUrl(path) {
    return `${sheetsBase}/spreadsheets/${encodedId}${path}`;
  }

  function ensureMeta() {
    if (!meta) {
      meta = rest.json('GET', sheetsUrl('?includeGridData=false'));
    }
    return meta;
  }

  function sheetProperties(title) {
    const data = ensureMeta();
    const found = (data.sheets || []).find(
      (sheet) => sheet && sheet.properties && sheet.properties.title === title
    );
    if (!found) throw new Error(`Sheet not found in the copy: ${title}`);
    return found.properties;
  }

  class SheetRange {
    constructor(sheet, row, col, numRows, numCols) {
      this.sheet = sheet;
      this.row = row;
      this.col = col;
      this.numRows = numRows;
      this.numCols = numCols;
    }

    getNumRows() {
      return this.numRows;
    }

    getNumColumns() {
      return this.numCols;
    }

    _checkBounds() {
      if (
        !Number.isInteger(this.row) ||
        !Number.isInteger(this.col) ||
        !Number.isInteger(this.numRows) ||
        !Number.isInteger(this.numCols) ||
        this.row < 1 ||
        this.col < 1 ||
        this.numRows < 1 ||
        this.numCols < 1
      ) {
        throw new Error('Invalid range coordinates.');
      }
      const grid = this.sheet._grid();
      const maxRows = Number(grid.rowCount) || 1000;
      const maxCols = Number(grid.columnCount) || 26;
      if (this.row + this.numRows - 1 > maxRows || this.col + this.numCols - 1 > maxCols) {
        throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
      }
    }

    getValues() {
      this._checkBounds();
      const values = this.sheet._values();
      const out = [];
      for (let r = 0; r < this.numRows; r++) {
        const source = values[this.row - 1 + r] || [];
        const row = [];
        for (let c = 0; c < this.numCols; c++) {
          const cell = source[this.col - 1 + c];
          row.push(cell === undefined || cell === null ? '' : cell);
        }
        out.push(row);
      }
      return out;
    }

    getValue() {
      return this.getValues()[0][0];
    }

    setValues(values) {
      this._checkBounds();
      if (!Array.isArray(values) || values.length !== this.numRows) {
        throw new Error(
          `The number of rows in the data (${Array.isArray(values) ? values.length : 'not an array'}) ` +
            `does not match the number of rows in the range (${this.numRows}).`
        );
      }
      for (const row of values) {
        if (!Array.isArray(row) || row.length !== this.numCols) {
          throw new Error(
            `The number of columns in the data (${Array.isArray(row) ? row.length : 'not an array'}) ` +
              `does not match the number of columns in the range (${this.numCols}).`
          );
        }
      }
      const normalized = values.map((row) => row.map(normalizeCell));
      this.sheet._write(this, normalized);
      return this;
    }

    setValue(value) {
      if (this.numRows === 1 && this.numCols === 1) return this.setValues([[value]]);
      const row = Array.from({ length: this.numCols }, () => value);
      return this.setValues(Array.from({ length: this.numRows }, () => row.slice()));
    }

    clearContent() {
      this._checkBounds();
      const range = a1For(this.sheet.title, this.row, this.col, this.numRows, this.numCols);
      rest.json('POST', sheetsUrl(`/values/${encodeURIComponent(range)}:clear`), { body: {} });
      this.sheet._clearCache(this.row, this.col, this.numRows, this.numCols);
      return this;
    }

    clearContents() {
      return this.clearContent();
    }

    setFontWeight() {
      return this;
    }

    setBackground() {
      return this;
    }

    setFontColor() {
      return this;
    }
  }

  class Sheet {
    constructor(title) {
      this.title = title;
      this.cache = null;
    }

    _props() {
      return sheetProperties(this.title);
    }

    _grid() {
      return this._props().gridProperties || {};
    }

    _invalidate() {
      this.cache = null;
    }

    _values() {
      if (this.cache) return this.cache;
      const url =
        sheetsUrl(`/values/${encodeURIComponent(quoteSheet(this.title))}`) +
        '?majorDimension=ROWS&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING';
      const data = rest.json('GET', url);
      this.cache = normalizeMatrix(data && data.values);
      return this.cache;
    }

    _write(range, normalized) {
      const cache = this._values();
      const a1 = a1For(this.title, range.row, range.col, range.numRows, range.numCols);
      rest.json(
        'PUT',
        sheetsUrl(`/values/${encodeURIComponent(a1)}?valueInputOption=RAW&includeValuesInResponse=false`),
        { body: { majorDimension: 'ROWS', values: normalized } }
      );
      while (cache.length < range.row - 1 + range.numRows) cache.push([]);
      for (let r = 0; r < range.numRows; r++) {
        const rowIndex = range.row - 1 + r;
        if (!Array.isArray(cache[rowIndex])) cache[rowIndex] = [];
        for (let c = 0; c < range.numCols; c++) {
          cache[rowIndex][range.col - 1 + c] = normalized[r][c];
        }
      }
    }

    _clearCache(row, col, numRows, numCols) {
      if (!this.cache) return;
      for (let r = 0; r < numRows; r++) {
        const line = this.cache[row - 1 + r];
        if (!line) continue;
        for (let c = 0; c < numCols; c++) {
          if (col - 1 + c < line.length) line[col - 1 + c] = '';
        }
      }
    }

    getName() {
      return this.title;
    }

    getSheetId() {
      return this._props().sheetId;
    }

    getMaxRows() {
      return Number(this._grid().rowCount) || 1000;
    }

    getMaxColumns() {
      return Number(this._grid().columnCount) || 26;
    }

    getFrozenRows() {
      return Number(this._grid().frozenRowCount) || 0;
    }

    getLastRow() {
      const values = this._values();
      for (let r = values.length - 1; r >= 0; r--) {
        const row = values[r] || [];
        for (let c = 0; c < row.length; c++) {
          if (!isBlank(row[c])) return r + 1;
        }
      }
      return 0;
    }

    getLastColumn() {
      const values = this._values();
      let last = 0;
      for (const row of values) {
        if (!Array.isArray(row)) continue;
        for (let c = row.length - 1; c >= last; c--) {
          if (!isBlank(row[c])) {
            last = c + 1;
            break;
          }
        }
      }
      return last;
    }

    getDataRange() {
      return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn()));
    }

    getRange(row, col, numRows = 1, numCols = 1) {
      return new SheetRange(this, Number(row), Number(col), Number(numRows), Number(numCols));
    }

    clearContents() {
      rest.json('POST', sheetsUrl(`/values/${encodeURIComponent(quoteSheet(this.title))}:clear`), {
        body: {}
      });
      this.cache = [];
      return this;
    }

    clearContent() {
      return this.clearContents();
    }

    setFrozenRows(count) {
      const next = Math.max(0, Number(count) || 0);
      if (this.getFrozenRows() === next) return this;
      rest.json('POST', sheetsUrl(':batchUpdate'), {
        body: {
          requests: [
            {
              updateSheetProperties: {
                properties: {
                  sheetId: this.getSheetId(),
                  gridProperties: { frozenRowCount: next }
                },
                fields: 'gridProperties.frozenRowCount'
              }
            }
          ]
        }
      });
      if (meta && Array.isArray(meta.sheets)) {
        const found = meta.sheets.find((entry) => entry.properties && entry.properties.title === this.title);
        if (found) {
          found.properties.gridProperties = Object.assign({}, found.properties.gridProperties, {
            frozenRowCount: next
          });
        }
      }
      return this;
    }

    appendRow(row) {
      if (!Array.isArray(row)) throw new Error('appendRow needs a one-dimensional array.');
      const nextRow = this.getLastRow() + 1;
      const maxRows = this.getMaxRows();
      if (nextRow > maxRows) {
        rest.json('POST', sheetsUrl(':batchUpdate'), {
          body: {
            requests: [
              {
                appendDimension: {
                  sheetId: this.getSheetId(),
                  dimension: 'ROWS',
                  length: Math.max(1, nextRow - maxRows)
                }
              }
            ]
          }
        });
        meta = null;
      }
      return this.getRange(nextRow, 1, 1, row.length).setValues([row]);
    }

    deleteRow(row) {
      return this.deleteRows(row, 1);
    }

    deleteRows(start, count) {
      const grid = this._grid();
      const rowCount = Number(grid.rowCount) || 1000;
      if (
        !Number.isInteger(start) ||
        !Number.isInteger(count) ||
        start < 1 ||
        count < 1 ||
        start + count - 1 > rowCount
      ) {
        throw new Error('Those rows are out of bounds.');
      }
      rest.json('POST', sheetsUrl(':batchUpdate'), {
        body: {
          requests: [
            {
              deleteDimension: {
                range: {
                  sheetId: this.getSheetId(),
                  dimension: 'ROWS',
                  startIndex: start - 1,
                  endIndex: start - 1 + count
                }
              }
            }
          ]
        }
      });
      meta = null;
      this.cache = null;
      return this;
    }

    insertColumnsAfter(afterPosition, howMany) {
      const position = Number(afterPosition);
      const count = Number(howMany);
      if (!Number.isInteger(position) || !Number.isInteger(count) || position < 0 || count < 1) {
        throw new Error('Invalid column insert position or count.');
      }
      rest.json('POST', sheetsUrl(':batchUpdate'), {
        body: {
          requests: [
            {
              insertDimension: {
                range: {
                  sheetId: this.getSheetId(),
                  dimension: 'COLUMNS',
                  startIndex: position,
                  endIndex: position + count
                },
                inheritFromBefore: position > 0
              }
            }
          ]
        }
      });
      meta = null;
      this.cache = null;
      return this;
    }

    insertRowsAfter(afterPosition, howMany) {
      const position = Number(afterPosition);
      const count = Number(howMany);
      if (!Number.isInteger(position) || !Number.isInteger(count) || position < 0 || count < 1) {
        throw new Error('Invalid row insert position or count.');
      }
      rest.json('POST', sheetsUrl(':batchUpdate'), {
        body: {
          requests: [
            {
              insertDimension: {
                range: {
                  sheetId: this.getSheetId(),
                  dimension: 'ROWS',
                  startIndex: position,
                  endIndex: position + count
                },
                inheritFromBefore: position > 0
              }
            }
          ]
        }
      });
      meta = null;
      this.cache = null;
      return this;
    }

    getProtections() {
      return [];
    }

    protect() {
      const protection = {
        getDescription: () => '',
        setDescription: () => protection,
        isWarningOnly: () => true,
        setWarningOnly: () => protection
      };
      return protection;
    }
  }

  function adapterFor(title) {
    if (!sheetAdapters.has(title)) sheetAdapters.set(title, new Sheet(title));
    return sheetAdapters.get(title);
  }

  const spreadsheet = {
    getId: () => allowedId,
    getName: () => String((ensureMeta().properties || {}).title || 'FFM NPI Ops test copy'),
    getUrl: () => `https://docs.google.com/spreadsheets/d/${allowedId}/edit`,
    getOwner: () => ({ getEmail: () => String(ownerEmail || '') }),
    getSheetByName(title) {
      const wanted = String(title);
      const found = (ensureMeta().sheets || []).some(
        (sheet) => sheet && sheet.properties && sheet.properties.title === wanted
      );
      return found ? adapterFor(wanted) : null;
    },
    insertSheet(title) {
      const name = String(title);
      rest.json('POST', sheetsUrl(':batchUpdate'), {
        body: { requests: [{ addSheet: { properties: { title: name } } }] }
      });
      meta = null;
      const sheet = adapterFor(name);
      sheet._invalidate();
      return sheet;
    },
    getSheets() {
      return (ensureMeta().sheets || []).map((sheet) => adapterFor(sheet.properties.title));
    }
  };

  const sheetsApp = {
    openById(id) {
      if (String(id) !== allowedId) {
        throw new Error(
          `Safety stop: the test may only open its Sheet copy (${allowedId}), not ${String(id)}.`
        );
      }
      return spreadsheet;
    },
    ProtectionType: { SHEET: 'SHEET', RANGE: 'RANGE' },
    flush() {},
    invalidateAll() {
      meta = null;
      sheetAdapters.forEach((sheet) => sheet._invalidate());
    },
    _spreadsheet: spreadsheet
  };
  return sheetsApp;
}

function makeFormatDate() {
  return function formatDate(date, timeZone, pattern) {
    const parts = {};
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    formatter.formatToParts(date).forEach((part) => {
      parts[part.type] = part.value;
    });
    return String(pattern || '')
      .replace(/yyyy/g, parts.year || '')
      .replace(/MM/g, parts.month || '')
      .replace(/dd/g, parts.day || '')
      .replace(/HH/g, parts.hour === '24' ? '00' : parts.hour || '')
      .replace(/mm/g, parts.minute || '')
      .replace(/ss/g, parts.second || '');
  };
}

/** Run the real Code.js with service stubs bound to the copied Sheet. */
export function loadCodeApi({ codePath = join(ROOT, 'Code.js'), spreadsheetId, userEmail, sheetsApp, logs = [] }) {
  const code = readFileSync(codePath, 'utf8');
  const propStore = new Map();
  const properties = {
    getProperty(key) {
      return propStore.has(String(key)) ? propStore.get(String(key)) : null;
    },
    setProperty(key, value) {
      propStore.set(String(key), String(value));
      return properties;
    },
    setProperties(values) {
      Object.keys(values || {}).forEach((key) => propStore.set(String(key), String(values[key])));
      return properties;
    },
    deleteProperty(key) {
      propStore.delete(String(key));
      return properties;
    },
    getProperties() {
      return Object.fromEntries(propStore.entries());
    }
  };
  const context = {
    console: {
      log: (...args) => logs.push({ level: 'log', text: args.map(String).join(' ') }),
      warn: (...args) => logs.push({ level: 'warn', text: args.map(String).join(' ') }),
      error: (...args) => logs.push({ level: 'error', text: args.map(String).join(' ') })
    },
    SpreadsheetApp: sheetsApp,
    PropertiesService: { getScriptProperties: () => properties },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        waitLock: () => {},
        releaseLock: () => {},
        hasLock: () => true
      })
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => String(userEmail || '') }),
      getEffectiveUser: () => ({ getEmail: () => String(userEmail || '') }),
      getScriptTimeZone: () => 'Asia/Bangkok'
    },
    Utilities: {
      formatDate: makeFormatDate(),
      getUuid: () => `test-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    },
    DriveApp: {
      getFoldersByName: () => {
        throw new Error('DriveApp must not be used by the Sheet copy test.');
      },
      createFolder: () => {
        throw new Error('DriveApp must not be used by the Sheet copy test.');
      }
    },
    HtmlService: {
      XFrameOptionsMode: { DEFAULT: 1 },
      createHtmlOutput: () => ({ setTitle: () => ({}) })
    },
    ScriptApp: {},
    CacheService: {
      getScriptCache: () => ({
        get: () => null,
        put: () => {},
        remove: () => {}
      })
    }
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(code, context, { filename: 'Code.js' });
  const api = vm.runInContext(
    `(function () {
      CONFIG.SPREADSHEET_ID = ${JSON.stringify(String(spreadsheetId))};
      return {
        CONFIG,
        loadWorkspaceState,
        saveWorkspaceState,
        listStateRevisions,
        loadStateRevision,
        listRecordHistory,
        loadRecordHistoryEntry,
        clearRecordHistory,
        duplicateCpkRecordIds_,
        syncMirrorSheets_,
        getSpreadsheet_
      };
    })()`,
    context,
    { filename: 'sheet-copy-bindings.js' }
  );
  if (api.CONFIG.SPREADSHEET_ID !== String(spreadsheetId)) {
    throw new Error('The test could not point CONFIG.SPREADSHEET_ID at the Sheet copy.');
  }
  return api;
}

/** Load the real client-side Cpk upload helpers from Part1_Data.html. */
export async function loadClientHelpers(root = ROOT) {
  const esbuild = await import('esbuild');
  const source = readFileSync(join(root, 'Part1_Data.html'), 'utf8');
  const body = source.match(/<script[^>]*>([\s\S]*)<\/script>/)[1];
  const { code } = esbuild.transformSync(body, { loader: 'jsx', format: 'cjs', target: 'es2019' });
  const moduleObj = { exports: {} };
  new Function(
    'module',
    'exports',
    `${code}\nObject.assign(module.exports, {` +
      'ensureUniqueCpkRecordIds: typeof ensureUniqueCpkRecordIds !== "undefined" ? ensureUniqueCpkRecordIds : undefined,' +
      'mergeImportedCpkRecords: typeof mergeImportedCpkRecords !== "undefined" ? mergeImportedCpkRecords : undefined,' +
      'analyzeUploadedCpkRows: typeof analyzeUploadedCpkRows !== "undefined" ? analyzeUploadedCpkRows : undefined' +
      '});'
  )(moduleObj, moduleObj.exports);
  return moduleObj.exports;
}
