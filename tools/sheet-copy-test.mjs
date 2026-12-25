/**
 * Runs the server save, history, Cpk upload and clear-history paths against a
 * disposable copy of the real Google Sheet. The live Sheet is only read to make
 * the copy; every write goes to the copy, which is deleted at the end.
 *
 * Usage:
 *   npm run test:sheet-copy
 *   node tools/sheet-copy-test.mjs
 *
 * Credentials (first match wins):
 *   1. FFM_SHEET_COPY_ACCESS_TOKEN (token with Sheets and Drive scopes)
 *   2. FFM_SHEET_COPY_REFRESH_TOKEN + FFM_SHEET_COPY_CLIENT_ID + FFM_SHEET_COPY_CLIENT_SECRET
 *   3. clasp credentials in ~/.clasprc.json (or FFM_SHEET_COPY_CLASPRC)
 *
 * With clasp, add the scopes once:
 *   clasp login --extra-scopes "https://www.googleapis.com/auth/spreadsheets,https://www.googleapis.com/auth/drive"
 *
 * This is a manual pre-deploy check, not part of `npm test`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_DRIVE_BASE,
  DEFAULT_SHEETS_BASE,
  DEFAULT_TOKENINFO_URL,
  SCOPE_HELP,
  createRestClient,
  createSheetsApp,
  createTokenProvider,
  loadClientHelpers,
  loadCodeApi,
  missingScopes,
  quoteSheet,
  readSheetValues
} from './lib/sheet-copy-harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CODE_PATH = join(ROOT, 'Code.js');

function usage() {
  console.log(`Usage: node tools/sheet-copy-test.mjs

Copies the live Google Sheet, runs save, state history, change history, Cpk
upload and clear history on the copy, then deletes the copy.

Uses clasp credentials by default. Add the Sheets and Drive scopes once:
  clasp login --extra-scopes "https://www.googleapis.com/auth/spreadsheets,https://www.googleapis.com/auth/drive"

Or set FFM_SHEET_COPY_ACCESS_TOKEN to a short-lived token with those scopes.`);
}

function liveSheetIdFromCode() {
  const code = readFileSync(CODE_PATH, 'utf8');
  const match = code.match(/SPREADSHEET_ID:\s*'([^']+)'/);
  if (!match) throw new Error('Could not read SPREADSHEET_ID from Code.js.');
  return match[1];
}

/**
 * Fail before any Drive or Sheets call when the Google login lacks the Sheets or
 * Drive scope, so the user gets the missing scope names and not a late 403.
 */
function preflightScopes(rest) {
  let info = null;
  try {
    info = rest.json('GET', process.env.FFM_OAUTH_TOKENINFO_URL || DEFAULT_TOKENINFO_URL);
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
      'The Sheet copy test did not start, so no copy was made.'
  );
  error.scopeHelp = true;
  throw error;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Retry transient rate limits and 5xx responses on idempotent calls. */
function withRetry(label, fn, options = {}) {
  const retryNetwork = options.retryNetwork !== false;
  let lastError = null;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      return fn();
    } catch (error) {
      lastError = error;
      const status = Number(error && error.status) || 0;
      const networkError = !status && /timeout|timed out|Could not resolve|SSL|request failed/i.test(String(error.message));
      const retryable = status === 429 || status >= 500 || (retryNetwork && (networkError || status === 0));
      if (!retryable || attempt === 4) throw error;
      console.log(`  retry ${attempt}/3 for ${label}: ${error.message}`);
      sleep(1000 * attempt);
    }
  }
  throw lastError;
}

function assertMirrorLogsClean(logs) {
  const errors = logs.filter((entry) => entry.level === 'error');
  assert.deepEqual(
    errors.map((entry) => entry.text),
    [],
    'the server logged a Sheet error during the save'
  );
}

function reportStep(message) {
  console.log(`PASS ${message}`);
}

async function run() {
  const liveSheetId = process.env.FFM_SHEET_COPY_SOURCE_ID || liveSheetIdFromCode();
  const sheetsBase = process.env.FFM_SHEETS_API_BASE || DEFAULT_SHEETS_BASE;
  const driveBase = process.env.FFM_DRIVE_API_BASE || DEFAULT_DRIVE_BASE;
  const tokenProvider = createTokenProvider(process.env);
  const rest = createRestClient({ tokenProvider });
  preflightScopes(rest);
  const client = await loadClientHelpers(ROOT);
  assert.equal(typeof client.analyzeUploadedCpkRows, 'function', 'Cpk upload analyzer is missing from Part1_Data.html');
  assert.equal(typeof client.mergeImportedCpkRecords, 'function', 'Cpk upload merge helper is missing from Part1_Data.html');
  assert.equal(typeof client.ensureUniqueCpkRecordIds, 'function', 'Cpk id repair helper is missing from Part1_Data.html');

  let copyId = '';
  let mainError = null;
  let cleanupError = null;
  const copyName = `FFM NPI Ops — sheet copy test ${new Date().toISOString()}`;
  const copyBody = { name: copyName };
  if (process.env.FFM_SHEET_COPY_PARENT) copyBody.parents = [process.env.FFM_SHEET_COPY_PARENT];

  try {
    const copyResult = withRetry(
      'create Sheet copy',
      () =>
        rest.request(
          'POST',
          `${driveBase}/files/${encodeURIComponent(liveSheetId)}/copy` +
            '?supportsAllDrives=true&fields=id,name,owners(emailAddress),webViewLink',
          { body: copyBody }
        ),
      { retryNetwork: false }
    );
    copyId = String((copyResult.data && copyResult.data.id) || '');
    assert.ok(copyId, 'Google Drive returned no copy id.');
    assert.notEqual(copyId, liveSheetId, 'the copy id equals the live Sheet id');
    const copyUrl = String(copyResult.data.webViewLink || `https://docs.google.com/spreadsheets/d/${copyId}/edit`);
    reportStep(`created Sheet copy ${copyId} from live Sheet ${liveSheetId}`);

    let ownerEmail =
      (copyResult.data &&
        copyResult.data.owners &&
        copyResult.data.owners[0] &&
        copyResult.data.owners[0].emailAddress) ||
      process.env.FFM_SHEET_COPY_EMAIL ||
      '';
    if (!ownerEmail) {
      try {
        const about = rest.json('GET', `${driveBase}/about?fields=user(emailAddress)`);
        ownerEmail = String((about && about.user && about.user.emailAddress) || '');
      } catch (error) {
        throw new Error(`Could not read the signed-in Google account email: ${error.message}`);
      }
    }
    assert.ok(ownerEmail, 'No signed-in Google account email was returned. Set FFM_SHEET_COPY_EMAIL.');

    const sheetsApp = createSheetsApp({
      rest,
      sheetsBase,
      spreadsheetId: copyId,
      ownerEmail
    });
    const logs = [];
    const api = loadCodeApi({
      codePath: CODE_PATH,
      spreadsheetId: copyId,
      userEmail: ownerEmail,
      sheetsApp,
      logs
    });

    const cleanCpk = (payload) => {
      if (Array.isArray(payload.cpkRecords)) {
        payload.cpkRecords = client.ensureUniqueCpkRecordIds(payload.cpkRecords).records;
      }
      return payload;
    };

    // --- Load the copied workspace -----------------------------------------
    const state0 = api.loadWorkspaceState();
    assert.equal(state0.initialized, true, `The copied workspace did not load: ${state0.error || 'not initialized'}`);
    assert.notEqual(state0.corrupted, true, `The copied workspace is incomplete: ${state0.error || 'corrupted'}`);
    assert.ok(state0.data && typeof state0.data === 'object', 'The copied workspace has no data.');
    const startRevision = Number(state0.revision) || 0;
    assert.ok(startRevision > 0, 'The copied workspace has no saved revision to build on.');
    reportStep(`loaded workspace revision ${startRevision} as ${ownerEmail}`);

    // --- Save ---------------------------------------------------------------
    const stamp = Date.now().toString(36).toUpperCase();
    const taskId = `SHEETCOPY-${stamp}`;
    const taskTitle = 'Sheet copy test task';
    const payload1 = cleanCpk(clone(state0.data));
    payload1.tasks = Array.isArray(payload1.tasks) ? payload1.tasks : [];
    payload1.tasks.push({
      id: taskId,
      projectId: 'SHEET-COPY-TEST',
      gateId: 'prep',
      processStep: 'Sheet copy test',
      category: 'Validation',
      title: taskTitle,
      owner: 'Sheet copy test',
      priority: 'Low',
      status: 'In Progress',
      dueDate: ''
    });

    logs.length = 0;
    const save1 = api.saveWorkspaceState(
      JSON.stringify(payload1),
      'Sheet copy test: save',
      startRevision,
      false,
      `SHEETCOPY-1-${stamp}`
    );
    assert.ok(save1 && save1.ok, `First save failed: ${JSON.stringify(save1)}`);
    assert.equal(Number(save1.revision), startRevision + 1, 'first save did not advance the revision');
    assert.deepEqual(plain(save1.warnings || []), [], 'first save returned warnings');
    assertMirrorLogsClean(logs);

    sheetsApp.invalidateAll();
    const state1 = api.loadWorkspaceState();
    assert.equal(state1.initialized, true, `Reload after first save failed: ${state1.error || 'not initialized'}`);
    assert.equal(Number(state1.revision), Number(save1.revision), 'reloaded revision differs from the save result');
    assert.ok(
      Array.isArray(state1.data.tasks) && state1.data.tasks.some((task) => task && task.id === taskId),
      'The saved task was not read back from _FFM_STATE_STORE.'
    );
    const tasksMirror = readSheetValues(rest, sheetsBase, copyId, 'Tasks');
    assert.ok(
      tasksMirror.some((row) => row && row[0] === taskId),
      'The Tasks mirror tab does not contain the saved task.'
    );
    const auditLog = readSheetValues(rest, sheetsBase, copyId, 'AuditLog');
    assert.ok(
      auditLog.some((row) => row && row[3] === 'SAVE' && row[4] === 'Sheet copy test: save'),
      'The AuditLog tab does not contain the save row.'
    );
    reportStep(`save wrote revision ${save1.revision}, updated Tasks mirror and wrote AuditLog`);

    // --- State history ------------------------------------------------------
    const revisions = api.listStateRevisions();
    assert.equal(revisions.ok, true, `listStateRevisions failed: ${revisions.error || ''}`);
    assert.ok(
      (revisions.revisions || []).some((entry) => Number(entry.revision) === startRevision),
      `State history does not list archived revision ${startRevision}.`
    );
    const archived = api.loadStateRevision(startRevision);
    assert.equal(archived.ok, true, `loadStateRevision ${startRevision} failed: ${archived.error || ''}`);
    assert.ok(
      !archived.data ||
        !Array.isArray(archived.data.tasks) ||
        !archived.data.tasks.some((task) => task && task.id === taskId),
      'Archived revision already contains the task added after it.'
    );
    reportStep(`state history listed and loaded revision ${startRevision}`);

    // --- Change history -----------------------------------------------------
    const payload2 = cleanCpk(clone(state1.data));
    const taskToEdit = (payload2.tasks || []).find((task) => task && task.id === taskId);
    assert.ok(taskToEdit, 'The test task is missing before the history save.');
    taskToEdit.title = `${taskTitle} updated`;

    logs.length = 0;
    const save2 = api.saveWorkspaceState(
      JSON.stringify(payload2),
      'Sheet copy test: history',
      state1.revision,
      false,
      `SHEETCOPY-2-${stamp}`
    );
    assert.ok(save2 && save2.ok, `History save failed: ${JSON.stringify(save2)}`);
    assert.equal(Number(save2.revision), Number(state1.revision) + 1, 'history save did not advance the revision');
    assert.deepEqual(plain(save2.warnings || []), [], 'history save returned warnings');
    assertMirrorLogsClean(logs);

    sheetsApp.invalidateAll();
    const state2 = api.loadWorkspaceState();
    assert.equal(state2.initialized, true, `Reload after history save failed: ${state2.error || 'not initialized'}`);
    const editedTask = (state2.data.tasks || []).find((task) => task && task.id === taskId);
    assert.equal(editedTask && editedTask.title, `${taskTitle} updated`, 'Edited task was not persisted.');

    const recordHistory = api.listRecordHistory({ slice: 'tasks', recordId: taskId });
    assert.equal(recordHistory.ok, true, `listRecordHistory failed: ${recordHistory.error || ''}`);
    const entry = (recordHistory.entries || []).find((item) => item.action === 'updated');
    assert.ok(entry, 'Change history has no updated entry for the test task.');
    assert.ok(
      Array.isArray(entry.changedFields) && entry.changedFields.includes('title'),
      'Change history entry does not record the title change.'
    );
    const oldCopy = api.loadRecordHistoryEntry(entry.historyId);
    assert.equal(oldCopy.ok, true, `loadRecordHistoryEntry failed: ${oldCopy.error || ''}`);
    assert.equal(oldCopy.record && oldCopy.record.title, taskTitle, 'Loaded history copy has the wrong title.');
    const previousRevision = api.loadStateRevision(state1.revision);
    assert.equal(previousRevision.ok, true, `loadStateRevision ${state1.revision} failed: ${previousRevision.error || ''}`);
    const previousTask = (previousRevision.data.tasks || []).find((task) => task && task.id === taskId);
    assert.equal(previousTask && previousTask.title, taskTitle, 'Previous revision does not hold the original task title.');
    reportStep('change history saved and loaded the old task copy; previous state revision still loads');

    // --- Cpk upload ---------------------------------------------------------
    const uploadPayload = cleanCpk(clone(state2.data));
    let specs = Array.isArray(uploadPayload.masterSpecs) ? uploadPayload.masterSpecs : [];
    let spec = specs.find((item) => item && item.code && item.id) || null;
    if (!spec) {
      spec = {
        id: 'SPEC-SHEETCOPY-TEST',
        code: 'SHEETTEST',
        name: 'Sheet copy test',
        unit: 'mm',
        model: 'X4151',
        station: 'Sheet copy test',
        specType: 'two-sided',
        lsl: 0,
        nominal: 1,
        usl: 2,
        cpkTarget: 1.33,
        effectiveFrom: '2020-01-01',
        limitsProvisional: false
      };
      uploadPayload.masterSpecs = [...specs, spec];
      specs = uploadPayload.masterSpecs;
    }
    const uploadModel = String(spec.model || 'X4151').toUpperCase();
    const uploadDate = new Date().toISOString().slice(0, 10);
    const uploadConfig = 'SHEETTEST';
    const headers = ['Model', 'Phase', 'Side', 'Config', 'ParamCode', 'Mean', 'StdDev', 'SampleSize', 'MeasuredDate'];
    const uploadRow = {
      Model: uploadModel,
      Phase: 'EVT',
      Side: 'RHS',
      Config: uploadConfig,
      ParamCode: spec.code,
      Mean: Number(spec.nominal) || 1,
      StdDev: 0.1,
      SampleSize: 32,
      MeasuredDate: uploadDate
    };
    const analysis = client.analyzeUploadedCpkRows(
      headers,
      [uploadRow],
      specs,
      { model: uploadModel, phase: 'EVT', side: 'RHS', config: uploadConfig },
      'sheet-copy-test.xlsx'
    );
    assert.equal(
      analysis.records.length,
      1,
      `Cpk upload did not produce one record for ${spec.code}: ${(analysis.warnings || []).join(' ')}`
    );
    const batchId = `BATCH-SHEETCOPY-${stamp}`;
    const imported = analysis.records.map((record) => ({
      ...record,
      uploadBatchId: batchId,
      sourceFile: 'sheet-copy-test.xlsx'
    }));
    const merged = client.mergeImportedCpkRecords(
      Array.isArray(uploadPayload.cpkRecords) ? uploadPayload.cpkRecords : [],
      imported,
      'upsert'
    );
    uploadPayload.cpkRecords = client.ensureUniqueCpkRecordIds(merged).records;
    const uploadedRecord = uploadPayload.cpkRecords.find((record) => record && record.uploadBatchId === batchId);
    assert.ok(uploadedRecord, 'The uploaded Cpk record is missing after merge.');

    logs.length = 0;
    const save3 = api.saveWorkspaceState(
      JSON.stringify(uploadPayload),
      'Sheet copy test: upload Cpk',
      state2.revision,
      false,
      `SHEETCOPY-3-${stamp}`
    );
    assert.ok(save3 && save3.ok, `Cpk upload save failed: ${JSON.stringify(save3)}`);
    assert.equal(Number(save3.revision), Number(state2.revision) + 1, 'upload save did not advance the revision');
    assert.deepEqual(plain(save3.warnings || []), [], 'upload save returned warnings');
    assertMirrorLogsClean(logs);

    sheetsApp.invalidateAll();
    const state3 = api.loadWorkspaceState();
    assert.equal(state3.initialized, true, `Reload after upload failed: ${state3.error || 'not initialized'}`);
    const savedRecord = (state3.data.cpkRecords || []).find(
      (record) => record && record.id === uploadedRecord.id
    );
    assert.ok(savedRecord, 'The uploaded Cpk record was not read back from _FFM_STATE_STORE.');
    assert.equal(savedRecord.uploadBatchId, batchId, 'The uploaded Cpk record lost its batch id.');
    assert.equal(savedRecord.sourceFile, 'sheet-copy-test.xlsx', 'The uploaded Cpk record lost its source file.');
    const cpkMirror = readSheetValues(rest, sheetsBase, copyId, 'CpkRecords');
    assert.ok(
      cpkMirror.some((row) => row && row[0] === uploadedRecord.id),
      `The CpkRecords mirror tab does not contain uploaded record ${uploadedRecord.id}.`
    );
    reportStep(`Cpk upload parsed, saved and mirrored record ${uploadedRecord.id} from ${spec.code}`);

    // --- Clear change history ----------------------------------------------
    const beforeClear = api.listRecordHistory({});
    assert.equal(beforeClear.ok, true, `listRecordHistory before clear failed: ${beforeClear.error || ''}`);
    assert.ok(
      Number(beforeClear.stats && beforeClear.stats.entries) >= 1,
      'Change history was empty before the clear test.'
    );
    const cleared = api.clearRecordHistory();
    assert.equal(cleared.ok, true, `clearRecordHistory failed: ${cleared.error || 'unknown error'}`);
    assert.ok(Number(cleared.removedEntries) >= 1, 'clearRecordHistory removed no entries.');
    assert.deepEqual(plain(cleared.stats), { entries: 0, rows: 0 });

    sheetsApp.invalidateAll();
    const afterClear = api.listRecordHistory({});
    assert.equal(afterClear.ok, true, `listRecordHistory after clear failed: ${afterClear.error || ''}`);
    assert.deepEqual(plain(afterClear.stats), { entries: 0, rows: 0 }, 'Change history still has entries after clear.');
    const historyTab = readSheetValues(rest, sheetsBase, copyId, '_FFM_RECORD_HISTORY');
    assert.equal(historyTab.length, 1, 'The change history tab should hold only its header after clear.');
    assert.deepEqual(
      historyTab[0].slice(0, 12),
      ['HistoryID', 'Revision', 'Slice', 'RecordID', 'RecordLabel', 'Action', 'ChangedFields', 'SavedAt', 'SavedBy', 'ChunkIndex', 'ChunkCount', 'PayloadChunk'],
      'The change history header row changed during clear.'
    );
    const clearedAgain = api.clearRecordHistory();
    assert.equal(clearedAgain.ok, true, `Second clearRecordHistory failed: ${clearedAgain.error || ''}`);
    assert.equal(clearedAgain.removedEntries, 0, 'Clearing an empty history removed entries.');
    reportStep(`clear removed ${cleared.removedEntries} change-history entries and kept the header row`);
  } catch (error) {
    mainError = error;
  } finally {
    if (copyId) {
      try {
        withRetry('delete Sheet copy', () => {
          try {
            rest.request(
              'DELETE',
              `${driveBase}/files/${encodeURIComponent(copyId)}?supportsAllDrives=true`
            );
          } catch (error) {
            // A retry after a lost response sees 404 because the copy is already gone.
            if (Number(error.status) !== 404) throw error;
          }
        });
        // Confirm the test copy is gone before reporting success.
        let gone = false;
        let verifyError = null;
        for (let attempt = 0; attempt < 5; attempt++) {
          try {
            rest.request(
              'GET',
              `${driveBase}/files/${encodeURIComponent(copyId)}?fields=id,trashed&supportsAllDrives=true`
            );
            verifyError = null;
          } catch (error) {
            verifyError = error;
            if (Number(error.status) === 404) {
              gone = true;
              break;
            }
          }
          if (attempt < 4) sleep(600);
        }
        if (!gone) {
          cleanupError = verifyError
            ? new Error(
                `Could not confirm the test copy was deleted (id ${copyId}): ${verifyError.message}`
              )
            : new Error(`The test copy still exists after delete (id ${copyId}).`);
        } else {
          reportStep(`deleted Sheet copy ${copyId}`);
        }
      } catch (error) {
        cleanupError = new Error(
          `Could not delete the Sheet copy (id ${copyId}). Delete it in Google Drive.\n${error.message}`
        );
      }
    }
  }

  if (mainError) {
    if (cleanupError) mainError.message += `\nAlso: ${cleanupError.message}`;
    throw mainError;
  }
  if (cleanupError) throw cleanupError;
}

const isHelp = process.argv.includes('--help') || process.argv.includes('-h');
if (isHelp) {
  usage();
} else {
  try {
    await run();
    console.log('Sheet copy test passed.');
  } catch (error) {
    console.error(`FAIL ${error && error.message ? error.message : error}`);
    if (error && error.scopeHelp) console.error(SCOPE_HELP);
    process.exitCode = 1;
  }
}
