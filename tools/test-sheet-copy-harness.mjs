// test-timeout: 200000
/**
 * Verifies tools/sheet-copy-test.mjs end to end without touching Google.
 *
 * A local fake Drive/Sheets API holds a small copy of the real workspace shape.
 * The test runs the real Code.js save, state history, change history, Cpk upload
 * (using the real Part1_Data.html helpers) and clear-history paths through the
 * harness against that API, then checks the temporary Sheet is deleted and the
 * live Sheet was never written.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseClaspCredentials, quoteSheet, REQUIRED_SCOPES } from './lib/sheet-copy-harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LIVE_ID = 'live-sheet-fixture';
const OWNER = 'qa@minebea.co.th';
const NOW = '2026-12-01T00:00:00.000Z';
const STATE_HEADERS = ['SliceKey', 'ChunkIndex', 'ChunkCount', 'UpdatedAt', 'PayloadChunk'];
const STATE_HISTORY_HEADERS = ['SliceKey', 'Revision', 'ChunkIndex', 'ChunkCount', 'SavedAt', 'PayloadChunk', 'SavedBy'];
const AUDIT_HEADERS = ['Timestamp', 'UserEmail', 'Revision', 'Action', 'Summary', 'Executor'];
const SIGN_OFF_HEADERS = [
  'Timestamp', 'Revision', 'ProgramID', 'Program', 'Line', 'Gate', 'Approver', 'Role',
  'Decision', 'Remark', 'SignedInEmail', 'SaveAttemptID', 'CommittedAt'
];
const RECORD_HISTORY_HEADERS = [
  'HistoryID', 'Revision', 'Slice', 'RecordID', 'RecordLabel', 'Action',
  'ChangedFields', 'SavedAt', 'SavedBy', 'ChunkIndex', 'ChunkCount', 'PayloadChunk'
];

function makeSheet(sheetId, rows, frozenRowCount = 1) {
  return {
    sheetId,
    rows: rows.map((row) => row.slice()),
    rowCount: 1000,
    columnCount: 26,
    frozenRowCount
  };
}

function buildFixture() {
  const slices = {
    projects: [
      {
        id: 'PRJ-1',
        family: 'X',
        model: 'X4151',
        phase: 'EVT',
        side: 'RHS',
        status: 'Active',
        currentGateId: 'prep',
        leader: 'QA',
        pm: 'QA',
        owner: 'QA',
        buildMatrix: [{ config: 'ME11' }]
      }
    ],
    tasks: [
      {
        id: 'TASK-1',
        projectId: 'PRJ-1',
        gateId: 'prep',
        processStep: 'Assembly',
        category: 'Validation',
        title: 'Existing task',
        owner: 'QA',
        priority: 'Medium',
        status: 'In Progress',
        dueDate: '2026-12-31'
      }
    ],
    masterSpecs: [
      {
        id: 'SPEC-TIR',
        code: 'TIR_W',
        name: 'TIR width',
        unit: 'mm',
        model: 'X4151',
        station: 'Test',
        specType: 'two-sided',
        lsl: 0,
        nominal: 1,
        usl: 2,
        cpkTarget: 1.33,
        effectiveFrom: '2020-01-01',
        limitsProvisional: false
      }
    ],
    cpkRecords: [
      {
        id: 'CPK-LEGACY',
        model: 'X4151',
        phase: 'EVT',
        side: 'RHS',
        config: 'ME11',
        specId: 'SPEC-TIR',
        mean: 1,
        stdDev: 0.1,
        sampleSize: 32,
        date: '2026-11-13',
        sourceFile: 'legacy.xlsx'
      },
      {
        id: 'CPK-LEGACY',
        model: 'X4151',
        phase: 'EVT',
        side: 'RHS',
        config: 'ME11',
        specId: 'SPEC-TIR',
        mean: 1.1,
        stdDev: 0.1,
        sampleSize: 32,
        date: '2026-12-01',
        sourceFile: 'legacy-2.xlsx'
      }
    ],
    settings: {},
    teamMembers: [
      { id: 'TM-1', name: 'QA', email: OWNER, role: 'Owner', programs: ['X4151'] }
    ]
  };
  const meta = {
    revision: 3,
    lastSavedAt: NOW,
    lastSavedBy: OWNER,
    slices: Object.keys(slices)
  };
  const stateRows = [STATE_HEADERS, ['__META__', 0, 1, NOW, JSON.stringify(meta)]];
  Object.keys(slices).forEach((slice) => {
    stateRows.push([slice, 0, 1, NOW, JSON.stringify(slices[slice])]);
  });

  return {
    sheets: {
      _FFM_STATE_STORE: makeSheet(1, stateRows),
      _FFM_STATE_HISTORY: makeSheet(2, [STATE_HISTORY_HEADERS]),
      AuditLog: makeSheet(3, [AUDIT_HEADERS]),
      SignOffLog: makeSheet(4, [SIGN_OFF_HEADERS]),
      _FFM_RECORD_HISTORY: makeSheet(5, [RECORD_HISTORY_HEADERS])
    },
    nextSheetId: 6,
    writesToLive: false
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function isBlank(cell) {
  return cell === '' || cell === null || cell === undefined;
}

function columnNumber(name) {
  let n = 0;
  for (const ch of String(name).toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

function columnName(number) {
  let n = Math.max(1, Number(number) || 1);
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function parseA1(a1) {
  const match = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(String(a1).toUpperCase());
  if (!match) throw new Error(`Unable to parse range ${a1}`);
  const startCol = columnNumber(match[1]);
  const startRow = Number(match[2]);
  const endCol = match[3] ? columnNumber(match[3]) : startCol;
  const endRow = match[4] ? Number(match[4]) : startRow;
  if (startRow > endRow || startCol > endCol) throw new Error(`Unable to parse range ${a1}`);
  return { startRow, startCol, endRow, endCol };
}

function resolveRange(spreadsheet, rangeParam) {
  const titles = Object.keys(spreadsheet.sheets);
  for (const title of titles) {
    const quoted = quoteSheet(title);
    for (const prefix of [quoted, title]) {
      if (rangeParam === prefix) {
        return { title, whole: true, sheet: spreadsheet.sheets[title] };
      }
      if (rangeParam.startsWith(`${prefix}!`)) {
        const sheet = spreadsheet.sheets[title];
        const box = parseA1(rangeParam.slice(prefix.length + 1));
        if (box.endRow > sheet.rowCount || box.endCol > sheet.columnCount) {
          throw new Error('Range exceeds sheet grid.');
        }
        return { title, whole: false, sheet, ...box };
      }
    }
  }
  throw new Error(`Unable to parse range ${rangeParam}`);
}

function cellAt(sheet, row, col) {
  const line = sheet.rows[row - 1];
  if (!line) return '';
  const cell = line[col - 1];
  return cell === undefined || cell === null ? '' : cell;
}

function wholeValues(sheet) {
  let lastRow = 0;
  let lastCol = 0;
  sheet.rows.forEach((row, r) => {
    if (!Array.isArray(row)) return;
    row.forEach((cell, c) => {
      if (!isBlank(cell)) {
        lastRow = Math.max(lastRow, r + 1);
        lastCol = Math.max(lastCol, c + 1);
      }
    });
  });
  if (lastRow === 0 || lastCol === 0) return [];
  const out = [];
  for (let r = 1; r <= lastRow; r++) {
    const row = [];
    for (let c = 1; c <= lastCol; c++) row.push(cellAt(sheet, r, c));
    out.push(row);
  }
  return out;
}

function rangeValues(sheet, box) {
  const out = [];
  for (let r = box.startRow; r <= box.endRow; r++) {
    const row = [];
    for (let c = box.startCol; c <= box.endCol; c++) row.push(cellAt(sheet, r, c));
    out.push(row);
  }
  return out;
}

function setCell(sheet, row, col, value) {
  while (sheet.rows.length < row) sheet.rows.push([]);
  if (!Array.isArray(sheet.rows[row - 1])) sheet.rows[row - 1] = [];
  sheet.rows[row - 1][col - 1] = value === null || value === undefined ? '' : value;
}

function sheetProperties(sheet, title, index) {
  return {
    sheetId: sheet.sheetId,
    title,
    index,
    sheetType: 'GRID',
    gridProperties: {
      rowCount: sheet.rowCount,
      columnCount: sheet.columnCount,
      frozenRowCount: sheet.frozenRowCount || 0
    }
  };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  const text = data === undefined ? '' : JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(text)
  });
  res.end(text);
}

function startFakeGoogle() {
  const live = buildFixture();
  const liveSnapshot = JSON.stringify(live);
  const copies = new Map();
  let nextCopy = 1;
  let copyCreations = 0;
  let tokenScopes = REQUIRED_SCOPES.map((scope) => scope.url);

  function spreadsheetFor(id) {
    if (id === LIVE_ID) {
      live.writesToLive = true;
      return null;
    }
    return copies.get(id) || null;
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const path = decodeURIComponent(url.pathname);

      if (path === '/oauth2/tokeninfo' && req.method === 'GET') {
        return sendJson(res, 200, { scope: tokenScopes.join(' ') });
      }

      if (path === '/drive/v3/about' && req.method === 'GET') {
        return sendJson(res, 200, { user: { emailAddress: OWNER } });
      }

      const driveCopy = /^\/drive\/v3\/files\/([^/]+)\/copy$/.exec(path);
      if (driveCopy && req.method === 'POST') {
        assert.equal(driveCopy[1], LIVE_ID, 'copy must read the fixture live sheet');
        const body = JSON.parse((await readBody(req)) || '{}');
        copyCreations += 1;
        const id = `copy-${nextCopy++}`;
        const copy = clone(live);
        copies.set(id, copy);
        return sendJson(res, 200, {
          id,
          name: body.name || 'Copy',
          owners: [{ emailAddress: OWNER }],
          webViewLink: `https://docs.google.com/spreadsheets/d/${id}/edit`
        });
      }

      const driveFile = /^\/drive\/v3\/files\/([^/]+)$/.exec(path);
      if (driveFile && req.method === 'DELETE') {
        if (!copies.has(driveFile[1])) return sendJson(res, 404, { error: { message: 'File not found' } });
        copies.delete(driveFile[1]);
        res.writeHead(204);
        return res.end();
      }
      if (driveFile && req.method === 'GET') {
        if (!copies.has(driveFile[1])) return sendJson(res, 404, { error: { message: 'File not found' } });
        return sendJson(res, 200, { id: driveFile[1], trashed: false });
      }

      const sheetIdMatch = /^\/sheets\/v4\/spreadsheets\/([^/:]+)(.*)$/.exec(path);
      if (!sheetIdMatch) return sendJson(res, 404, { error: { message: `Unknown path ${path}` } });
      const id = sheetIdMatch[1];
      const tail = sheetIdMatch[2];
      const spreadsheet = spreadsheetFor(id);
      if (!spreadsheet) return sendJson(res, 404, { error: { message: `Spreadsheet not found: ${id}` } });

      if (tail === '' && req.method === 'GET') {
        const titles = Object.keys(spreadsheet.sheets);
        return sendJson(res, 200, {
          spreadsheetId: id,
          spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${id}/edit`,
          properties: { title: 'FFM NPI Ops test copy' },
          sheets: titles.map((title, index) => ({
            properties: sheetProperties(spreadsheet.sheets[title], title, index)
          }))
        });
      }

      if (tail === ':batchUpdate' && req.method === 'POST') {
        const body = JSON.parse((await readBody(req)) || '{}');
        const replies = [];
        for (const request of body.requests || []) {
          if (request.addSheet) {
            const title = String(request.addSheet.properties.title);
            if (spreadsheet.sheets[title]) {
              return sendJson(res, 400, { error: { message: `Sheet already exists: ${title}` } });
            }
            const sheet = makeSheet(spreadsheet.nextSheetId++, [], 0);
            spreadsheet.sheets[title] = sheet;
            replies.push({
              addSheet: {
                properties: sheetProperties(sheet, title, Object.keys(spreadsheet.sheets).length - 1)
              }
            });
          } else if (request.updateSheetProperties) {
            const props = request.updateSheetProperties.properties || {};
            const title = Object.keys(spreadsheet.sheets).find(
              (name) => spreadsheet.sheets[name].sheetId === props.sheetId
            );
            if (!title) return sendJson(res, 400, { error: { message: 'Sheet id not found.' } });
            const sheet = spreadsheet.sheets[title];
            if (props.gridProperties && props.gridProperties.frozenRowCount !== undefined) {
              sheet.frozenRowCount = Number(props.gridProperties.frozenRowCount) || 0;
            }
            replies.push({});
          } else if (request.deleteDimension) {
            const range = request.deleteDimension.range || {};
            const title = Object.keys(spreadsheet.sheets).find(
              (name) => spreadsheet.sheets[name].sheetId === range.sheetId
            );
            if (!title) return sendJson(res, 400, { error: { message: 'Sheet id not found.' } });
            const sheet = spreadsheet.sheets[title];
            const start = Number(range.startIndex) || 0;
            const end = Number(range.endIndex) || 0;
            const count = end - start;
            if (count <= 0 || start < 0 || end > sheet.rowCount) {
              return sendJson(res, 400, { error: { message: 'Invalid requests[0].deleteDimension: out of bounds.' } });
            }
            const frozen = Number(sheet.frozenRowCount) || 0;
            if (start < frozen) {
              return sendJson(res, 400, { error: { message: 'Invalid requests[0].deleteDimension: Cannot delete frozen rows.' } });
            }
            if (sheet.rowCount - count <= frozen) {
              return sendJson(res, 400, {
                error: {
                  message:
                    'Invalid requests[0].deleteDimension: Sorry, it is not possible to delete all non-frozen rows.'
                }
              });
            }
            sheet.rows.splice(start, count);
            sheet.rowCount -= count;
            replies.push({});
          } else if (request.insertDimension) {
            const range = request.insertDimension.range || {};
            const title = Object.keys(spreadsheet.sheets).find(
              (name) => spreadsheet.sheets[name].sheetId === range.sheetId
            );
            if (!title) return sendJson(res, 400, { error: { message: 'Sheet id not found.' } });
            const sheet = spreadsheet.sheets[title];
            const start = Number(range.startIndex) || 0;
            const count = (Number(range.endIndex) || 0) - start;
            if (range.dimension === 'COLUMNS') {
              if (count > 0) {
                sheet.columnCount += count;
                sheet.rows.forEach((row) => {
                  if (Array.isArray(row)) row.splice(start, 0, ...Array(count).fill(''));
                });
              }
            } else if (range.dimension === 'ROWS') {
              if (count > 0) {
                sheet.rowCount += count;
                sheet.rows.splice(start, 0, ...Array.from({ length: count }, () => []));
              }
            }
            replies.push({});
          } else {
            return sendJson(res, 400, { error: { message: 'Unsupported batchUpdate request.' } });
          }
        }
        return sendJson(res, 200, { spreadsheetId: id, replies });
      }

      if (tail === ':appendDimension' && req.method === 'POST') {
        return sendJson(res, 400, { error: { message: 'appendDimension is not implemented by the fake.' } });
      }

      const clearMatch = /^\/values\/(.+):clear$/.exec(tail);
      if (clearMatch && req.method === 'POST') {
        const resolved = resolveRange(spreadsheet, clearMatch[1]);
        if (resolved.whole) {
          resolved.sheet.rows = [];
        } else {
          for (let r = resolved.startRow; r <= resolved.endRow; r++) {
            for (let c = resolved.startCol; c <= resolved.endCol; c++) setCell(resolved.sheet, r, c, '');
          }
        }
        return sendJson(res, 200, { spreadsheetId: id, clearedRange: clearMatch[1] });
      }

      const valuesMatch = /^\/values\/(.+)$/.exec(tail);
      if (valuesMatch) {
        const resolved = resolveRange(spreadsheet, valuesMatch[1]);
        if (req.method === 'GET') {
          const values = resolved.whole ? wholeValues(resolved.sheet) : rangeValues(resolved.sheet, resolved);
          return sendJson(res, 200, {
            range: valuesMatch[1],
            majorDimension: 'ROWS',
            ...(values.length > 0 ? { values } : {})
          });
        }
        if (req.method === 'PUT') {
          const body = JSON.parse((await readBody(req)) || '{}');
          const values = Array.isArray(body.values) ? body.values : [];
          if (resolved.whole) {
            return sendJson(res, 400, { error: { message: 'Cannot update a whole sheet without a range.' } });
          }
          const rows = resolved.endRow - resolved.startRow + 1;
          const cols = resolved.endCol - resolved.startCol + 1;
          if (values.length !== rows || values.some((row) => !Array.isArray(row) || row.length !== cols)) {
            return sendJson(res, 400, {
              error: { message: 'Requested writing within range, but data has different dimensions.' }
            });
          }
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              const cell = values[r][c];
              if (typeof cell === 'string' && cell.length > 50000) {
                return sendJson(res, 400, { error: { message: 'Cell contents too large.' } });
              }
              setCell(resolved.sheet, resolved.startRow + r, resolved.startCol + c, cell);
            }
          }
          return sendJson(res, 200, { spreadsheetId: id, updatedRange: valuesMatch[1] });
        }
      }

      return sendJson(res, 404, { error: { message: `Unknown ${req.method} ${path}` } });
    } catch (error) {
      return sendJson(res, 400, { error: { message: error && error.message ? error.message : String(error) } });
    }
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        live,
        liveSnapshot,
        copies,
        copyCreations: () => copyCreations,
        setTokenScopes: (scopes) => {
          tokenScopes = scopes.slice();
        },
        close: () => new Promise((done) => server.close(done))
      });
    });
  });
}

function runChild(env, script = 'sheet-copy-test.mjs') {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(ROOT, 'tools', script)], {
      cwd: ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('sheet-copy-test timed out'));
    }, 150000);
    child.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

function testCredentialParsing() {
  const v3 = parseClaspCredentials(
    {
      tokens: {
        default: {
          client_id: 'cid',
          client_secret: 'secret',
          refresh_token: 'refresh',
          access_token: 'access',
          expiry_date: 4893817365115
        }
      }
    },
    'default'
  );
  assert.deepEqual(v3, {
    clientId: 'cid',
    clientSecret: 'secret',
    refreshToken: 'refresh',
    accessToken: 'access',
    expiresAt: 4893817365115
  });
  const legacy = parseClaspCredentials({
    token: { refresh_token: 'old-refresh', access_token: 'old-access', expiry_date: 123 },
    oauth2ClientSettings: { clientId: 'old-cid', clientSecret: 'old-secret' }
  });
  assert.equal(legacy.clientId, 'old-cid');
  assert.equal(legacy.refreshToken, 'old-refresh');
  console.log('PASS clasp credential shapes parse');
}

testCredentialParsing();

const fake = await startFakeGoogle();
const env = {
  ...process.env,
  FFM_SHEET_COPY_ACCESS_TOKEN: 'fake-access-token',
  FFM_SHEET_COPY_SOURCE_ID: LIVE_ID,
  FFM_SHEETS_API_BASE: `${fake.url}/sheets/v4`,
  FFM_DRIVE_API_BASE: `${fake.url}/drive/v3`,
  FFM_OAUTH_TOKEN_URL: `${fake.url}/oauth2/token`,
  FFM_OAUTH_TOKENINFO_URL: `${fake.url}/oauth2/tokeninfo`
};
delete env.FFM_SHEET_COPY_REFRESH_TOKEN;
delete env.FFM_SHEET_COPY_CLASPRC;

let result;
let missingScope;
let deployScopeCheck;
try {
  result = await runChild(env);
  if (result.status === 0) {
    fake.setTokenScopes([REQUIRED_SCOPES[0].url]);
    missingScope = await runChild(env);
    deployScopeCheck = await runChild(env, 'check-google-scopes.mjs');
  }
} finally {
  await fake.close();
}

if (result.status !== 0) {
  console.error(result.stdout);
  console.error(result.stderr);
  process.exitCode = 1;
} else {
  const expectLine = (fragment) => {
    assert.ok(result.stdout.includes(fragment), `missing output: ${fragment}\n${result.stdout}`);
  };
  expectLine('created Sheet copy copy-1');
  expectLine('save wrote revision');
  expectLine('state history listed and loaded revision 3');
  expectLine('change history saved and loaded the old task copy');
  expectLine('Cpk upload parsed, saved and mirrored record');
  expectLine('clear removed');
  expectLine('deleted Sheet copy copy-1');
  expectLine('Sheet copy test passed.');
  console.log('PASS the sheet-copy test runs save, history, upload and clear on the copy');
  assert.equal(fake.copyCreations(), 1, 'one test copy should be created');
  assert.equal(fake.copies.size, 0, 'the test copy should be deleted');
  assert.equal(JSON.stringify(fake.live), fake.liveSnapshot, 'the fake live Sheet changed');
  console.log('PASS the live Sheet is untouched and the copy is deleted');
  assert.notEqual(missingScope.status, 0, 'the Sheet copy test should fail when the Drive scope is missing');
  assert.ok(
    missingScope.stderr.includes('missing the Drive scope'),
    `the failure does not name the missing Drive scope:\n${missingScope.stderr}${missingScope.stdout}`
  );
  assert.equal(fake.copyCreations(), 1, 'no copy may start when a scope is missing');
  console.log('PASS a missing scope stops the test before any copy, with the scope named');
  assert.notEqual(deployScopeCheck.status, 0, 'the deploy scope check should fail when the Drive scope is missing');
  assert.ok(
    deployScopeCheck.stderr.includes('missing the Drive scope'),
    `the deploy scope check does not name the missing Drive scope:\n${deployScopeCheck.stderr}${deployScopeCheck.stdout}`
  );
  assert.equal(fake.copyCreations(), 1, 'the deploy scope check must not start a copy');
  console.log('PASS the deploy scope check fails and names the missing scope');
}
