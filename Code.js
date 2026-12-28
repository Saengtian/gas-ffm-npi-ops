/**
 * ============================================================================
 * FFM NPI Ops — Google Apps Script Backend (v2.1.0 GAS Cloud Edition)
 * ============================================================================
 * GAS Script ID : 1P6bU0XMzVJUglNiq5CmfUgiIQ7qQizjYlDhmiFcKH41jAreRiB1dYMME
 * Google Sheet  : 1EEna6prUDWOnF0CbAGNRZG7vdfItY_fyl4b5mt6_jso
 * Web App URL   : https://script.google.com/a/macros/minebea.co.th/s/AKfycbxVcU94Ld55YkUVtx7DKpastwl0opPgE4cp3puP1WoSAs3_X3Ore_q37ymwuigVWaRQYA/exec
 *
 * Persistence Architecture:
 *  - Primary lossless state store: `_FFM_STATE_STORE` (auto-chunked at 40,000
 *    chars/cell to safely bypass Google Sheets' 50,000-char cell limit).
 *  - Human-readable mirror tabs (Projects, Tasks, ProductionRecords,
 *    MasterSpecs, CpkRecords, CostProjects, CustomerFeedback, InternalFACA,
 *    TeamProductMaster) are DERIVED
 *    reports: rebuilt from the store on demand (Sheet menu, or an explicit
 *    manual save), never on the debounced autosave path. Every rebuild writes
 *    a warning banner in row 1 so edits to those tabs are never mistaken for
 *    a two-way sync. The revision and timestamp of the last rebuild are kept
 *    in script properties and shown in the menu, so a stale mirror is visible
 *    rather than silent.
 *  - AuditLog is appended on every committed save.
 *  - SignOffLog keeps append-only gate decision rows: one immutable row per
 *    changed gate decision (program, line, gate, approver, decision, timestamp,
 *    signed-in email), written inside the same save lock and before the mutable
 *    store commits. A SaveAttemptID and CommittedAt marker distinguish a row
 *    left by a failed state write from a committed decision.
 *  - Concurrency safe via LockService.getScriptLock().
 *  - Runs as the accessing user (executeAs USER_ACCESSING), so the AuditLog can
 *    attribute every save and sign-off to the signed-in Google account. Saves
 *    without an identity fail closed rather than being attributed to nobody.
 */

const CONFIG = {
  SPREADSHEET_ID: '1EEna6prUDWOnF0CbAGNRZG7vdfItY_fyl4b5mt6_jso',
  GAS_SCRIPT_ID: '1P6bU0XMzVJUglNiq5CmfUgiIQ7qQizjYlDhmiFcKH41jAreRiB1dYMME',
  WEB_APP_URL: 'https://script.google.com/a/macros/minebea.co.th/s/AKfycbxVcU94Ld55YkUVtx7DKpastwl0opPgE4cp3puP1WoSAs3_X3Ore_q37ymwuigVWaRQYA/exec',
  APP_TITLE: 'FFM NPI Ops — NMB-Minebea Thai Ltd.',
  // Fallback owner email for shared drives, where ss.getOwner() returns null.
  // Leave empty to fall back to the script property FFM_OWNER_EMAIL, then to
  // "no owner detectable" (first-seed allowed for anyone).
  OWNER_EMAIL: '',
  STATE_SHEET: '_FFM_STATE_STORE',
  STATE_HISTORY_SHEET: '_FFM_STATE_HISTORY',
  AUDIT_SHEET: 'AuditLog',
  SIGN_OFF_SHEET: 'SignOffLog',
  CHUNK_SIZE: 40000,
  // How many replaced copies of the state store to keep, oldest dropped first.
  HISTORY_LIMIT: 5,
  // Named limits (avoid magic numbers scattered through the code).
  LOCK_TIMEOUT_MS: 15000,
  RESTORE_SNAPSHOT_MAX_BYTES: 4 * 1024 * 1024,
  DEFECT_PICTURE_MAX_WORKSPACE_BYTES: 2 * 1024 * 1024,
  SAVE_ATTEMPT_ID_MAX_LENGTH: 80,
  MIRROR_REVISION_PROP: 'FFM_MIRROR_REVISION',
  MIRROR_REFRESHED_PROP: 'FFM_MIRROR_REFRESHED_AT',
  // Rows the SignOffLog should hold once every committed decision is in it.
  // New saves write the ledger before committing, so this counter mainly makes
  // the legacy-gap reconcile cheap; a mismatch is the signal to inspect history.
  SIGN_OFF_LEDGER_COUNT_PROP: 'FFM_SIGN_OFF_LEDGER_ROWS',
  // Daily state backup: one dated JSON file per run in this Drive folder, and
  // only the newest BACKUP_KEEP survive, so the folder cannot grow without limit.
  BACKUP_FOLDER_NAME: 'FFM NPI Ops State Backups',
  BACKUP_PREFIX: 'FFM_NPI_Ops_state_',
  BACKUP_KEEP: 30,
  BACKUP_HOUR: 1,
  BACKUP_MINUTE: 30,
  // Pre-restore snapshots live in the same folder but keep their own count:
  // a burst of restores must not evict the daily copies, and vice versa.
  RESTORE_SNAPSHOT_PREFIX: 'FFM_NPI_Ops_pre_restore_',
  RESTORE_SNAPSHOT_KEEP: 10,
  // Record-level change history: one copy of each record before a save changes
  // or deletes it. Bounded per record and in total so the tab cannot grow forever.
  RECORD_HISTORY_SHEET: '_FFM_RECORD_HISTORY',
  RECORD_HISTORY_KEEP_PER_RECORD: 10,
  RECORD_HISTORY_MAX_ENTRIES: 5000,
  RECORD_HISTORY_LIST_LIMIT: 500
};

/** Handler name the daily trigger calls. Must stay a top-level function name. */
const BACKUP_HANDLER = 'exportStateBackup';

const SIGN_OFF_LEDGER_HEADERS = [
  'Timestamp', 'Revision', 'ProgramID', 'Program', 'Line', 'Gate',
  'Approver', 'Role', 'Decision', 'Remark', 'SignedInEmail',
  'SaveAttemptID', 'CommittedAt'
];

// Gate names for the ledger only. The web app keeps its own NPI_GATES constant,
// which the server cannot read, so the same nine ids are repeated here to write a
// readable gate instead of a bare id.
const GATE_LEDGER_LABELS = {
  prep: 'G1 Preparing',
  bbr: 'G2 BBR',
  brr: 'G3 BRR',
  mbo: 'G4 MBO & OK2B',
  main: 'G5 Main Build',
  oqc: 'G6 Final Insp.',
  ship: 'G7 Shipment',
  mih: 'G8 FATP MIH',
  pbr: 'G9 PBR'
};

const PERSISTED_SLICES = [
  'projects',
  'tasks',
  'gateRecords',
  'productionRecords',
  'masterProcesses',
  'masterDefectModes',
  'masterSpecs',
  'holidays',
  'cpkRecords',
  'costProjects',
  'customerFeedback',
  'internalFaca',
  'scheduleOverrides',
  'ganttTaskMeta',
  'ganttBaseline',
  'parallelTasks',
  'teamMembers',
  'products',
  'settings'
];

// Record types kept in the per-record change history. Gate decisions are
// append-only (SignOffLog), settings are owner-only, team members control access,
// and support data stays covered by whole-state history and backups.
const RECORD_HISTORY_SLICES = [
  'projects', 'tasks', 'products', 'masterProcesses', 'masterDefectModes', 'masterSpecs',
  'productionRecords', 'cpkRecords', 'costProjects', 'customerFeedback', 'internalFaca'
];

const RECORD_HISTORY_HEADERS = [
  'HistoryID', 'Revision', 'Slice', 'RecordID', 'RecordLabel', 'Action',
  'ChangedFields', 'SavedAt', 'SavedBy', 'ChunkIndex', 'ChunkCount', 'PayloadChunk'
];

const STATE_STORE_HEADERS = ['SliceKey', 'ChunkIndex', 'ChunkCount', 'UpdatedAt', 'PayloadChunk'];

// Written into row 1 of every derived mirror tab on each rebuild.
const MIRROR_WARNING_TEXT = 'DERIVED VIEW — edits here are not saved back to the web app. Source of truth: _FFM_STATE_STORE. Refresh with the web app Sync button, or FFM NPI Ops → Refresh Mirror Tabs…';

const DOC_PAGE_FILES = {
  readme: 'DocReadme',
  'user-guide': 'DocUserGuide',
  sop: 'DocSop'
};

/**
 * Web App Entry Point
 */
function doGet(e) {
  // Fail closed: without a Google identity nothing can be attributed, so the app
  // is not loaded at all. Users outside the deploying domain, or users who deny
  // the email scope on the consent screen, land here.
  const userEmail = getActiveUserEmail_();
  if (!userEmail) {
    return HtmlService.createHtmlOutput(
      '<!DOCTYPE html><html><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>' + CONFIG.APP_TITLE + '</title></head>' +
      '<body style="margin:0;padding:24px;background:#0f172a;font-family:system-ui,-apple-system,Segoe UI,sans-serif;">' +
      '<div style="max-width:560px;margin:48px auto;background:#fff;color:#0f172a;border-radius:12px;padding:24px;">' +
      '<h2 style="margin:0 0 8px;font-size:16px;">Sign-in required</h2>' +
      '<p style="margin:0 0 12px;font-size:13px;line-height:1.5;">FFM NPI Ops records who saves and approves, so it needs your Google Workspace identity. ' +
      'Google did not provide an email address for this session &mdash; usually because the account is outside the Minebea domain, or because access to your email address was not granted on the permission screen.</p>' +
      '<p style="margin:0 0 12px;font-size:13px;line-height:1.5;">Sign in with your <strong>@minebea.co.th</strong> account, grant the requested permissions, then reload.</p>' +
      '<a href="' + CONFIG.WEB_APP_URL + '" style="display:inline-block;padding:8px 14px;background:#0f172a;color:#fff;border-radius:6px;text-decoration:none;font-size:13px;font-weight:600;">Reload FFM NPI Ops</a>' +
      '</div></body></html>'
    ).setTitle(CONFIG.APP_TITLE);
  }

  const docKey = e && e.parameter && typeof e.parameter.doc === 'string' ? e.parameter.doc : '';
  if (docKey && Object.prototype.hasOwnProperty.call(DOC_PAGE_FILES, docKey)) {
    return HtmlService.createHtmlOutputFromFile(DOC_PAGE_FILES[docKey])
      .setTitle('FFM NPI Ops Documentation')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1.0');
  }

  const template = HtmlService.createTemplateFromFile('Index');
  template.serverConfigJson = JSON.stringify({
    spreadsheetId: CONFIG.SPREADSHEET_ID,
    sheetUrl: 'https://docs.google.com/spreadsheets/d/' + CONFIG.SPREADSHEET_ID + '/edit',
    webAppUrl: CONFIG.WEB_APP_URL,
    userEmail: userEmail
  });
  return template
    .evaluate()
    .setTitle(CONFIG.APP_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/**
 * HTML Template Include Helper for modular GAS files
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Custom Spreadsheet Menu when opening the backing Google Sheet directly
 */
function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('FFM NPI Ops')
      .addItem('Open Web Application', 'openWebAppDialog_')
      .addItem('Refresh Mirror Tabs…', 'refreshMirrorSheetsFromMenu_')
      .addItem('Verify / Setup Database Tabs', 'ensureAllTabs_')
      .addItem('Protect Managed Tabs (owner)', 'protectManagedTabsFromMenu_')
      .addItem('Reset Gate Sign-offs to Pending (owner)…', 'resetGateSignoffsFromMenu_')
      .addSubMenu(
        SpreadsheetApp.getUi()
          .createMenu('Daily State Backup')
          .addItem('Install / repair the daily trigger', 'installDailyBackupTriggerFromMenu_')
          .addItem('Back up now', 'exportStateBackupFromMenu_')
          .addItem('Backup status', 'showBackupStatusFromMenu_')
      )
      .addToUi();
  } catch (err) {
    // Ignore when triggered outside Sheet UI context
  }
}

function openWebAppDialog_() {
  const html = HtmlService.createHtmlOutput(
    '<div style="font-family:system-ui,sans-serif;padding:12px;">' +
    '<p style="margin:0 0 12px;font-size:13px;color:#334155;">Launch the FFM NPI Ops Web Application:</p>' +
    '<a href="' + CONFIG.WEB_APP_URL + '" target="_blank" ' +
    'style="display:inline-block;padding:8px 14px;background:#0f172a;color:#fff;border-radius:6px;text-decoration:none;font-size:13px;font-weight:600;">' +
    'Open FFM NPI Ops &rarr;</a></div>'
  ).setWidth(320).setHeight(110);
  SpreadsheetApp.getUi().showModalDialog(html, 'FFM NPI Ops Web App');
}

/**
 * Email of the person using the web app, or '' when Google does not expose it
 * (users outside the script owner's domain). This deliberately does NOT fall
 * back to the effective user: that is the deployer, so the fallback would
 * attribute every user's save to the deployer in the AuditLog.
 */
function getActiveUserEmail_() {
  try {
    return Session.getActiveUser().getEmail() || '';
  } catch (e) {
    return '';
  }
}

/** Email the script actually executes as (normally the deployer), for diagnostics. */
function getExecutorEmail_() {
  try {
    return Session.getEffectiveUser().getEmail() || '';
  } catch (e) {
    return '';
  }
}

/**
 * Neutralizes spreadsheet formula injection: a text cell whose trimmed value
 * starts with =, +, -, @, tab or CR would otherwise be evaluated as a formula
 * when written with setValues/appendRow. Non-string values pass through so
 * numbers stay numeric.
 */
function safeSheetText_(value) {
  if (typeof value !== 'string') return value;
  return /^[=+\-@\t\r]/.test(value.trim()) ? "'" + value : value;
}

function safeSheetRow_(row) {
  return row.map(function(cell) { return safeSheetText_(cell); });
}

function getSpreadsheet_() {
  try {
    return SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  } catch (err) {
    // Under USER_ACCESSING each user opens the Sheet with their own permissions.
    throw new Error(
      'FFM NPI Ops cannot open its Google Sheet as ' + (getActiveUserEmail_() || 'this account') +
      '. Ask the owner to share the FFM NPI Ops spreadsheet with your account as an Editor, then reload. (' +
      (err && err.message ? err.message : err) + ')'
    );
  }
}

function getOrCreateSheet_(ss, name) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  return sheet;
}

function ensureAllTabs_() {
  const ss = getSpreadsheet_();
  const stateSheet = getOrCreateSheet_(ss, CONFIG.STATE_SHEET);
  if (stateSheet.getLastRow() === 0) {
    stateSheet.getRange(1, 1, 1, STATE_STORE_HEADERS.length).setValues([STATE_STORE_HEADERS]);
    stateSheet.getRange(1, 1, 1, 5).setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
    stateSheet.setFrozenRows(1);
  }
  const auditSheet = getOrCreateSheet_(ss, CONFIG.AUDIT_SHEET);
  if (auditSheet.getLastRow() === 0) {
    auditSheet.getRange(1, 1, 1, 6).setValues([['Timestamp', 'UserEmail', 'Revision', 'Action', 'Summary', 'Executor']]);
    auditSheet.getRange(1, 1, 1, 6).setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
    auditSheet.setFrozenRows(1);
  } else if (String(auditSheet.getRange(1, 6).getValue() || '') !== 'Executor') {
    // Migrate an older 5-column AuditLog in place; existing rows keep their values.
    auditSheet.getRange(1, 6).setValue('Executor').setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
  }
  const ledgerSheet = getOrCreateSheet_(ss, CONFIG.SIGN_OFF_SHEET);
  if (ledgerSheet.getLastRow() === 0) {
    ledgerSheet.getRange(1, 1, 1, SIGN_OFF_LEDGER_HEADERS.length).setValues([SIGN_OFF_LEDGER_HEADERS]);
    ledgerSheet.getRange(1, 1, 1, SIGN_OFF_LEDGER_HEADERS.length).setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
    ledgerSheet.setFrozenRows(1);
  } else {
    // Migrate an older 11-column SignOffLog in place: existing decision rows keep
    // their values and are treated as committed legacy rows (blank attempt id).
    if (typeof ledgerSheet.getMaxColumns === 'function' &&
        ledgerSheet.getMaxColumns() < SIGN_OFF_LEDGER_HEADERS.length) {
      ledgerSheet.insertColumnsAfter(
        ledgerSheet.getMaxColumns(),
        SIGN_OFF_LEDGER_HEADERS.length - ledgerSheet.getMaxColumns()
      );
    }
    const ledgerHeader = ledgerSheet.getRange(1, 1, 1, SIGN_OFF_LEDGER_HEADERS.length).getValues()[0] || [];
    if (String(ledgerHeader[11] || '') !== SIGN_OFF_LEDGER_HEADERS[11] ||
        String(ledgerHeader[12] || '') !== SIGN_OFF_LEDGER_HEADERS[12]) {
      ledgerSheet.getRange(1, 12, 1, 2).setValues([[SIGN_OFF_LEDGER_HEADERS[11], SIGN_OFF_LEDGER_HEADERS[12]]]);
      ledgerSheet.getRange(1, 12, 1, 2).setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
    }
  }
  const historySheet = getOrCreateSheet_(ss, CONFIG.STATE_HISTORY_SHEET);
  if (historySheet.getLastRow() === 0) {
    historySheet.getRange(1, 1, 1, 7).setValues([['SliceKey', 'Revision', 'ChunkIndex', 'ChunkCount', 'SavedAt', 'PayloadChunk', 'SavedBy']]);
    historySheet.getRange(1, 1, 1, 7).setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
    historySheet.setFrozenRows(1);
  }
  const recordHistorySheet = getOrCreateSheet_(ss, CONFIG.RECORD_HISTORY_SHEET);
  if (recordHistorySheet.getLastRow() === 0) {
    recordHistorySheet.getRange(1, 1, 1, RECORD_HISTORY_HEADERS.length).setValues([RECORD_HISTORY_HEADERS]);
    recordHistorySheet.getRange(1, 1, 1, RECORD_HISTORY_HEADERS.length).setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
    recordHistorySheet.setFrozenRows(1);
  }
  ['Projects', 'Tasks', 'ProductionRecords', 'MasterSpecs', 'Holidays', 'CpkRecords', 'CostProjects', 'CustomerFeedback', 'InternalFACA', TEAM_MASTER_TAB].forEach(function(tab) {
    getOrCreateSheet_(ss, tab);
  });
  protectManagedTabs_(ss);
  return { ok: true };
}

/**
 * Marks the app-owned tabs so a human editing them in the Sheet UI gets a warning.
 *
 * A blocking protection is deliberately not used: the web app now runs as the
 * signed-in user (executeAs USER_ACCESSING), so a protection that excludes users
 * would also block the app's own writes. Warning-only keeps the app working while
 * making hand-editing of the store and audit trail an explicit act.
 */
function protectManagedTabs_(ss, force) {
  protectManagedTab_(ss, CONFIG.STATE_SHEET,
    'FFM NPI Ops — authoritative state store. Do not edit by hand; the web app rewrites this tab on every save.', force);
  protectManagedTab_(ss, CONFIG.AUDIT_SHEET,
    'FFM NPI Ops — append-only audit trail. Do not edit by hand.', force);
  protectManagedTab_(ss, CONFIG.SIGN_OFF_SHEET,
    'FFM NPI Ops — append-only gate sign-off decisions; the app stamps their commit marker after a successful save. Do not edit by hand.', force);
  protectManagedTab_(ss, CONFIG.RECORD_HISTORY_SHEET,
    'FFM NPI Ops — record change history; the app appends old record copies before a save changes them. Do not edit by hand.', force);
}

function protectManagedTab_(ss, tabName, description, force) {
  const sheet = ss.getSheetByName(tabName);
  if (!sheet) return;

  const existing = sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET);
  if (existing.length > 0) {
    existing.forEach(function(protection) {
      try {
        if (!protection.getDescription()) protection.setDescription(description);
        if (!protection.isWarningOnly()) protection.setWarningOnly(true);
      } catch (e) {
        // Only the protection's owner can relax it; leave it alone otherwise.
      }
    });
    return;
  }

  // Creating a protection as a non-owner would restrict every other user, so only
  // the file owner sets one up — and always as a warning, never a hard block.
  let ownerEmail = '';
  try {
    ownerEmail = (ss.getOwner() && ss.getOwner().getEmail()) || '';
  } catch (e) {}
  if (!force && (!ownerEmail || ownerEmail.toLowerCase() !== getActiveUserEmail_().toLowerCase())) return;
  try {
    sheet.protect().setDescription(description).setWarningOnly(true);
  } catch (e) {}
}

function protectManagedTabsFromMenu_() {
  const ui = SpreadsheetApp.getUi();
  try {
    const ss = getSpreadsheet_();
    protectManagedTabs_(ss, true);
    ui.alert('Protect Managed Tabs',
      'AuditLog and ' + CONFIG.STATE_SHEET + ' now warn before manual edits.\n\n' +
      'A blocking protection is not applied: the web app writes these tabs as the signed-in user, ' +
      'so excluding users would also block the app itself.', ui.ButtonSet.OK);
  } catch (err) {
    ui.alert('Protect Managed Tabs', 'Failed: ' + (err && err.message ? err.message : err), ui.ButtonSet.OK);
  }
}

/**
 * Read-only view of the gate decision ledger (`SignOffLog`).
 *
 * A save appends the ledger before the state store commits, so a committed
 * signature always has its audit row. This returns the tab as plain objects so
 * the app can show it and reconcile it against the saved gate records, including
 * gaps left by older revisions or a hand edit. It never writes: no locks, no
 * sheet creation, no repairs.
 */
function getSignOffLedger() {
  const userEmail = getActiveUserEmail_();
  if (!userEmail) {
    return { ok: false, error: 'Sign-in required: the ledger is only readable by the accessing domain account.' };
  }

  let ss;
  let sheet;
  try {
    ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
    sheet = ss.getSheetByName(CONFIG.SIGN_OFF_SHEET);
  } catch (err) {
    return { ok: false, error: 'SignOffLog could not be opened: ' + errorMessage_(err) };
  }

  const readAt = new Date().toISOString();
  const sheetUrl = ss.getUrl() + (sheet ? '#gid=' + sheet.getSheetId() : '');
  if (!sheet || sheet.getLastRow() < 2) {
    return { ok: true, rows: [], sheetUrl: sheetUrl, readAt: readAt, userEmail: userEmail };
  }

  return { ok: true, rows: readSignOffLedgerRows_(ss), sheetUrl: sheetUrl, readAt: readAt, userEmail: userEmail };
}

/** The ledger tab including attempt metadata. Internal: the public view stays 11 columns. */
function readSignOffLedgerRecords_(ss) {
  const sheet = ss.getSheetByName(CONFIG.SIGN_OFF_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const values = sheet
    .getRange(2, 1, sheet.getLastRow() - 1, SIGN_OFF_LEDGER_HEADERS.length)
    .getValues();
  const rows = [];
  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    const cell = function(index) {
      const value = row[index];
      if (value instanceof Date) return value.toISOString();
      return String(value === null || value === undefined ? '' : value);
    };
    // A cleared or trailing blank row is not a decision.
    if (!cell(0).trim() && !cell(6).trim()) continue;
    rows.push({
      timestamp: cell(0),
      revision: cell(1),
      programId: cell(2),
      program: cell(3),
      line: cell(4),
      gate: cell(5),
      approver: cell(6),
      role: cell(7),
      decision: cell(8),
      remark: cell(9),
      signedInEmail: cell(10),
      attemptId: cell(11),
      committedAt: cell(12)
    });
  }
  return rows;
}

/** The ledger tab as plain decision objects. Read-only: never creates the tab or a lock. */
function readSignOffLedgerRows_(ss) {
  return readSignOffLedgerRecords_(ss).map(function(row) {
    return {
      timestamp: row.timestamp,
      revision: row.revision,
      programId: row.programId,
      program: row.program,
      line: row.line,
      gate: row.gate,
      approver: row.approver,
      role: row.role,
      decision: row.decision,
      remark: row.remark,
      signedInEmail: row.signedInEmail
    };
  });
}

/** Rows the ledger holds, header excluded. */
function ledgerRowCount_(ss) {
  const sheet = ss.getSheetByName(CONFIG.SIGN_OFF_SHEET);
  return sheet && sheet.getLastRow() > 1 ? sheet.getLastRow() - 1 : 0;
}

function readLedgerExpectation_() {
  try {
    return Number(PropertiesService.getScriptProperties().getProperty(CONFIG.SIGN_OFF_LEDGER_COUNT_PROP)) || 0;
  } catch (err) {
    return 0;
  }
}

function markLedgerExpectation_(count) {
  try {
    const value = String(Math.max(0, Number(count) || 0));
    const patch = {};
    patch[CONFIG.SIGN_OFF_LEDGER_COUNT_PROP] = value;
    PropertiesService.getScriptProperties().setProperties(patch);
  } catch (err) {
    // Losing the counter only costs a cheaper reconcile path, never the ledger.
  }
}

/**
 * Returns basic server & user metadata
 */
function getServerInfo() {
  return {
    spreadsheetId: CONFIG.SPREADSHEET_ID,
    sheetUrl: 'https://docs.google.com/spreadsheets/d/' + CONFIG.SPREADSHEET_ID + '/edit',
    webAppUrl: CONFIG.WEB_APP_URL,
    userEmail: getActiveUserEmail_()
  };
}

// ---------------------------------------------------------------------------
// Daily state backup
//
// `_FFM_STATE_HISTORY` keeps five replaced revisions inside the sheet: enough to
// undo a bad save, useless against a deleted sheet, a broken chunk, or a mistake
// nobody noticed for a month. This is the outer ring. A time-driven trigger
// writes the whole store to a dated JSON file in Drive and prunes the oldest, so
// the folder holds a rolling month of daily copies and nothing else.
//
// The file has the same shape as Sidebar → Backup, so restoring one is:
// open the Drive folder, download the file, Sidebar → Restore. See docs/SOP.md §9.
// ---------------------------------------------------------------------------

/** `2026-11-27_0130` in the script's time zone: names sort chronologically. */
function backupStamp_(date, timeZone) {
  return Utilities.formatDate(date, timeZone || Session.getScriptTimeZone(), 'yyyy-MM-dd_HHmm');
}

function backupFileName_(date, timeZone) {
  return CONFIG.BACKUP_PREFIX + backupStamp_(date, timeZone) + '.json';
}

/**
 * The backup file names to drop, oldest first, keeping the newest `keep`.
 * Anything this job did not create is left alone — a hand-downloaded JSON backup,
 * a notes file, or a folder someone else is using.
 */
function backupFilesToDelete_(fileNames, keep, prefix) {
  // A keep of zero or nonsense is not "delete everything": fall back to the
  // configured limit rather than leaving the folder with one lonely file.
  const asked = Number(keep);
  const limit = asked > 0 ? Math.floor(asked) : CONFIG.BACKUP_KEEP;
  const wanted = prefix || CONFIG.BACKUP_PREFIX;
  const mine = (fileNames || [])
    .map(function(name) { return String(name || ''); })
    .filter(function(name) {
      return name.indexOf(wanted) === 0 && /\.json$/.test(name);
    })
    .sort();
  return mine.slice(0, Math.max(0, mine.length - limit));
}

/**
 * The file the trigger writes. Same keys as the sidebar's export, so Restore
 * accepts it unchanged; `revision` says which state it holds.
 */
function buildStateBackup_(snapshot, exportedAt) {
  const meta = (snapshot && snapshot.meta) || {};
  return {
    app: 'FFM NPI Ops',
    version: 'v2.1.0-GAS',
    exportedAt: exportedAt || new Date().toISOString(),
    revision: Number(meta.revision) || 0,
    lastSavedAt: meta.lastSavedAt || null,
    lastSavedBy: meta.lastSavedBy || null,
    data: (snapshot && snapshot.data) || {}
  };
}

/** The backup triggers already installed, so installing twice leaves exactly one. */
function backupTriggers_(triggers) {
  return (triggers || []).filter(function(trigger) {
    try {
      return trigger.getHandlerFunction() === BACKUP_HANDLER;
    } catch (err) {
      return false;
    }
  });
}

function backupFolder_() {
  const folders = DriveApp.getFoldersByName(CONFIG.BACKUP_FOLDER_NAME);
  return folders.hasNext() ? folders.next() : DriveApp.createFolder(CONFIG.BACKUP_FOLDER_NAME);
}

/** Trashes files with `prefix` beyond the newest `keep`. Returns how many went. */
function pruneSnapshotFiles_(folder, prefix, keep) {
  const byName = {};
  const iterator = folder.getFiles();
  while (iterator.hasNext()) {
    const file = iterator.next();
    const name = String(file.getName() || '');
    if (name && !byName[name]) byName[name] = file;
  }
  const doomed = backupFilesToDelete_(Object.keys(byName), keep, prefix);
  doomed.forEach(function(name) {
    try {
      byName[name].setTrashed(true);
    } catch (err) {
      // One stubborn file must not lose the batch it is part of: the next run
      // tries again, and the folder simply holds one extra copy meanwhile.
      console.error('Could not prune backup ' + name + ': ' + errorMessage_(err));
    }
  });
  return doomed.length;
}

/** Trashes every daily backup beyond the newest CONFIG.BACKUP_KEEP. */
function pruneStateBackups_(folder) {
  return pruneSnapshotFiles_(folder, CONFIG.BACKUP_PREFIX, CONFIG.BACKUP_KEEP);
}

/** Reads the store without the sidebar's consent to be signed in: the trigger runs as the owner. */
function stateSnapshot_() {
  const state = loadWorkspaceState();
  if (!state || state.initialized !== true) {
    return {
      ok: false,
      error: (state && state.error) || 'The state store has not been seeded yet, so there is nothing to back up.'
    };
  }
  return {
    ok: true,
    meta: {
      revision: state.revision,
      lastSavedAt: state.lastSavedAt,
      lastSavedBy: state.lastSavedBy
    },
    data: state.data
  };
}

/**
 * Writes today's backup file and prunes the oldest. This is the trigger handler
 * and the "Back up now" menu action; it never throws, so a failed run is reported
 * instead of leaving a silent gap in the folder.
 */
function exportStateBackup() {
  try {
    const snapshot = stateSnapshot_();
    if (!snapshot.ok) {
      // A trigger's return value is discarded, so an unseeded or unreadable store
      // has to reach the execution log to be noticed at all.
      console.error('Daily state backup skipped: ' + snapshot.error);
      return { ok: false, error: snapshot.error };
    }

    const now = new Date();
    const payload = buildStateBackup_(snapshot, now.toISOString());
    const json = JSON.stringify(payload, null, 2);
    const folder = backupFolder_();
    const fileName = backupFileName_(now);
    const file = folder.createFile(fileName, json, MimeType.PLAIN_TEXT);

    const deleted = pruneStateBackups_(folder);
    return {
      ok: true,
      fileId: file.getId(),
      fileName: fileName,
      folderName: folder.getName(),
      folderUrl: folder.getUrl(),
      bytes: json.length,
      revision: payload.revision,
      deleted: deleted,
      kept: CONFIG.BACKUP_KEEP
    };
  } catch (err) {
    console.error('Daily state backup failed: ' + errorMessage_(err));
    return { ok: false, error: errorMessage_(err) };
  }
}

/** `2026-11-27_193045`: seconds keep two restores in one minute from sharing a name. */
function restoreSnapshotStamp_(date, timeZone) {
  return Utilities.formatDate(date, timeZone || Session.getScriptTimeZone(), 'yyyy-MM-dd_HHmmss');
}

function restoreSnapshotFileName_(date, timeZone) {
  return CONFIG.RESTORE_SNAPSHOT_PREFIX + restoreSnapshotStamp_(date, timeZone) + '.json';
}

/**
 * Writes the workspace the user is about to replace into the Drive backup folder.
 * The Restore dialog calls this before it hydrates anything, and only applies the
 * backup when this returns ok: a failed snapshot stops the restore.
 */
function exportRestoreSnapshot(payloadJson, sourceName) {
  try {
    const userEmail = getActiveUserEmail_();
    if (!userEmail) {
      return {
        ok: false,
        error:
          'Restore stopped: FFM NPI Ops could not read your Google Workspace identity, so no Drive snapshot ' +
          'could be written. Sign in again and retry.'
      };
    }
    const text = String(payloadJson || '');
    if (!text) {
      return { ok: false, error: 'Restore stopped: the current workspace could not be read for its Drive snapshot.' };
    }
    if (text.length > CONFIG.RESTORE_SNAPSHOT_MAX_BYTES) {
      return { ok: false, error: 'Restore stopped: the current workspace is too large for a Drive snapshot (over 4 MB).' };
    }
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || !Array.isArray(data.projects)) {
      return { ok: false, error: 'Restore stopped: the current workspace is not a valid workspace payload.' };
    }

    const now = new Date();
    const payload = buildStateBackup_(
      { meta: { revision: 0, lastSavedAt: now.toISOString(), lastSavedBy: userEmail }, data: data },
      now.toISOString()
    );
    payload.reason = 'Before restoring ' + String(sourceName || 'a JSON backup').slice(0, 120);
    const json = JSON.stringify(payload, null, 2);
    const folder = backupFolder_();
    const fileName = restoreSnapshotFileName_(now);
    const file = folder.createFile(fileName, json, MimeType.PLAIN_TEXT);
    const deleted = pruneSnapshotFiles_(folder, CONFIG.RESTORE_SNAPSHOT_PREFIX, CONFIG.RESTORE_SNAPSHOT_KEEP);
    return {
      ok: true,
      fileId: file.getId(),
      fileName: fileName,
      folderName: folder.getName(),
      folderUrl: folder.getUrl(),
      bytes: json.length,
      deleted: deleted,
      kept: CONFIG.RESTORE_SNAPSHOT_KEEP
    };
  } catch (err) {
    console.error('Restore snapshot failed: ' + errorMessage_(err));
    return {
      ok: false,
      error: 'Restore stopped: the Drive snapshot failed (' + errorMessage_(err) + '). Nothing was changed.'
    };
  }
}

/**
 * Returns the SheetJS source to the browser on the first Excel import. Keeping
 * the library in its own HTML file means Index.html does not download or parse
 * the ~486 KB parser at startup; CSV imports never call this.
 */

/**
 * Rebuilds gateRecords for a fresh approval cycle: every dossier returns to
 * Pending, every signature slot returns to Pending, each dossier keeps at most
 * two signers, and each program starts again at G1. Criteria, evidence, audit
 * logs and the append-only SignOffLog are not touched.
 */
function gateSignoffResetData_(data, settings, members) {
  const source = data && typeof data === 'object' ? data : {};
  const matrix = settings && typeof settings === 'object' ? settings.gateApprovers : null;
  const memberById = {};
  (Array.isArray(members) ? members : []).forEach(function(member) {
    const id = identityKey_(member && member.id);
    if (id) memberById[id] = member;
  });

  const slotsFor = function(gateId, approvers) {
    const slots = [];
    const seen = {};
    const addSlot = function(role, name, options, prior) {
      const label = String(name == null ? '' : name).trim();
      const key = identityKey_(label);
      if (!label || !key || seen[key] || slots.length >= 2) return;
      seen[key] = true;
      const base = prior && typeof prior === 'object' ? prior : {};
      const next = {};
      Object.keys(base).forEach(function(prop) {
        if (['role', 'name', 'options', 'decision', 'remark', 'updatedAt', 'signedAt', 'signedBy'].indexOf(prop) !== -1) return;
        next[prop] = base[prop];
      });
      next.role = role;
      next.name = label;
      next.options = Array.isArray(options) && options.length ? options : [label];
      next.decision = 'Pending';
      next.remark = '';
      next.updatedAt = '';
      if ('signedAt' in base) next.signedAt = null;
      if ('signedBy' in base) next.signedBy = null;
      slots.push(next);
    };

    const existing = (Array.isArray(approvers) ? approvers : []).filter(Boolean);
    const ids = matrix && Array.isArray(matrix[gateId]) ? matrix[gateId] : [];
    ids.forEach(function(memberId) {
      const member = memberById[identityKey_(memberId)];
      if (!member) return;
      const name = String(member.name || '').trim();
      const prior = existing.find(function(approver) {
        return identityKey_(approver.name) === identityKey_(name);
      });
      addSlot(String(member.role || '').trim(), name, [name], prior);
    });
    existing.forEach(function(approver) {
      addSlot(String(approver.role || '').trim(), approver.name, approver.options, approver);
    });
    return slots;
  };

  const stats = {
    gates: 0,
    statusesReset: 0,
    signaturesCleared: 0,
    approversRemoved: 0,
    signerSlotsChanged: 0,
    currentGatesReset: 0
  };
  const warnings = [];
  const next = {};
  Object.keys(source).forEach(function(slice) { next[slice] = source[slice]; });

  if (Array.isArray(source.projects)) {
    next.projects = source.projects.map(function(project) {
      if (!project || typeof project !== 'object') return project;
      if (project.currentGateId === 'prep') return project;
      stats.currentGatesReset += 1;
      return Object.assign({}, project, { currentGateId: 'prep' });
    });
  }

  if (source.gateRecords && typeof source.gateRecords === 'object') {
    const records = {};
    Object.keys(source.gateRecords).forEach(function(projectId) {
      const lines = source.gateRecords[projectId];
      if (!lines || typeof lines !== 'object') {
        records[projectId] = lines;
        return;
      }
      records[projectId] = {};
      Object.keys(lines).forEach(function(lineKey) {
        const gates = lines[lineKey];
        if (!gates || typeof gates !== 'object') {
          records[projectId][lineKey] = gates;
          return;
        }
        records[projectId][lineKey] = {};
        Object.keys(gates).forEach(function(gateId) {
          const dossier = gates[gateId];
          if (!dossier || typeof dossier !== 'object') {
            records[projectId][lineKey][gateId] = dossier;
            return;
          }
          stats.gates += 1;
          const beforeApprovers = (Array.isArray(dossier.approvers) ? dossier.approvers : []).filter(Boolean);
          if (dossier.status !== 'Pending') stats.statusesReset += 1;
          stats.signaturesCleared += beforeApprovers.filter(function(approver) {
            return ['Approved', 'Conditional', 'Rejected'].indexOf(String(approver.decision || '')) !== -1;
          }).length;
          const approvers = slotsFor(gateId, beforeApprovers);
          if (beforeApprovers.length > approvers.length) {
            stats.approversRemoved += beforeApprovers.length - approvers.length;
          }
          for (let slotIdx = 0; slotIdx < approvers.length; slotIdx++) {
            const beforeSlot = beforeApprovers[slotIdx] || {};
            const afterSlot = approvers[slotIdx];
            const beforeName = identityKey_(beforeSlot.name);
            const afterName = identityKey_(afterSlot.name);
            const beforeRole = String(beforeSlot.role == null ? '' : beforeSlot.role).trim();
            const afterRole = String(afterSlot.role == null ? '' : afterSlot.role).trim();
            if (beforeName !== afterName || beforeRole !== afterRole) {
              stats.signerSlotsChanged += 1;
            }
          }
          if (approvers.length < 2) {
            warnings.push(projectId + ' · ' + lineKey + ' · ' + gateId + ' has ' + approvers.length + ' signer(s)');
          }
          records[projectId][lineKey][gateId] = Object.assign({}, dossier, {
            status: 'Pending',
            approvers: approvers
          });
        });
      });
    });
    next.gateRecords = records;
  }
  const changed = (stats.statusesReset + stats.signaturesCleared + stats.approversRemoved +
    stats.currentGatesReset + stats.signerSlotsChanged) > 0;
  return { data: next, stats: stats, changed: changed, warnings: warnings.slice(0, 20) };
}

/**
 * Owner-only reset of every gate on every program to Pending for a fresh
 * two-signature cycle. Saves a Drive snapshot first, archives the previous
 * revision, appends one AuditLog entry, and leaves SignOffLog append-only.
 */
function resetGateSignoffsToPending() {
  try {
    const userEmail = requireSaveActorEmail_(getActiveUserEmail_());
    const ss = getSpreadsheet_();
    if (!isSpreadsheetOwner_(ss, userEmail)) {
      return { ok: false, error: 'Only the spreadsheet owner can reset gate sign-offs to Pending.' };
    }
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(CONFIG.LOCK_TIMEOUT_MS)) {
      return { ok: false, error: 'Another user is currently saving to the Google Sheet. Please retry in a few seconds.' };
    }
    try {
      ensureAllTabs_();
      const state = loadWorkspaceState();
      if (!state.initialized || !state.data) {
        return { ok: false, error: (state && state.error) || 'The state store has not been seeded yet.' };
      }
      const reset = gateSignoffResetData_(state.data, state.data.settings, state.data.teamMembers);
      const s = reset.stats;
      if (!reset.changed) {
        return {
          ok: true,
          revision: state.revision,
          unchanged: true,
          stats: s,
          warnings: reset.warnings,
          snapshotFileName: ''
        };
      }

      const stateSheet = getOrCreateSheet_(ss, CONFIG.STATE_SHEET);
      const previousRows = stateSheet.getDataRange().getValues().slice(1).filter(function(row) {
        return String(row[0] || '').trim();
      });
      const now = new Date();
      const nowIso = now.toISOString();
      const prevRevision = state.revision;
      const nextRevision = prevRevision + 1;

      // Keep a full Drive snapshot before the state store is rewritten.
      const snapshotPayload = buildStateBackup_({
        meta: { revision: prevRevision, lastSavedAt: state.lastSavedAt, lastSavedBy: state.lastSavedBy },
        data: state.data
      }, nowIso);
      snapshotPayload.reason = 'Before resetting gate sign-offs to Pending';
      const folder = backupFolder_();
      const snapshotFileName = restoreSnapshotFileName_(now);
      folder.createFile(snapshotFileName, JSON.stringify(snapshotPayload, null, 2), MimeType.PLAIN_TEXT);
      pruneSnapshotFiles_(folder, CONFIG.RESTORE_SNAPSHOT_PREFIX, CONFIG.RESTORE_SNAPSHOT_KEEP);

      const nextData = reset.data;
      const metaObj = {
        revision: nextRevision,
        lastSavedAt: nowIso,
        lastSavedBy: userEmail,
        appVersion: 'v2.1.0-GAS',
        slices: PERSISTED_SLICES.filter(function(slice) { return nextData[slice] !== undefined; })
      };
      const rows = [];
      const appendChunked = function(key, obj) {
        const str = JSON.stringify(obj === undefined ? null : obj);
        const totalChunks = Math.max(1, Math.ceil(str.length / CONFIG.CHUNK_SIZE));
        for (let c = 0; c < totalChunks; c++) {
          rows.push([key, c, totalChunks, nowIso, str.substring(c * CONFIG.CHUNK_SIZE, (c + 1) * CONFIG.CHUNK_SIZE)]);
        }
      };
      appendChunked('__META__', metaObj);
      PERSISTED_SLICES.forEach(function(slice) {
        if (nextData[slice] !== undefined) appendChunked(slice, nextData[slice]);
      });

      if (prevRevision > 0 && previousRows.length > 0) {
        archiveStateRevision_(ss, prevRevision, previousRows);
      }
      const writeStateRows = function(dataRows) {
        const values = [STATE_STORE_HEADERS].concat(dataRows);
        stateSheet.clearContents();
        stateSheet.getRange(1, 1, values.length, STATE_STORE_HEADERS.length).setValues(values);
      };
      try {
        writeStateRows(rows);
      } catch (err) {
        try {
          writeStateRows(previousRows);
        } catch (restoreErr) {
          throw new Error(
            'Reset failed while writing _FFM_STATE_STORE (' + errorMessage_(err) + '). ' +
            'The previous revision could not be restored automatically (' + errorMessage_(restoreErr) + ').'
          );
        }
        throw new Error(
          'Reset failed while writing _FFM_STATE_STORE (' + errorMessage_(err) + '). ' +
          'The previous revision was restored; nothing was changed.'
        );
      }

      const warnings = reset.warnings.slice();
      try {
        syncMirrorSheets_(ss, nextData);
        markMirrorsRefreshed_(nextRevision, nowIso);
      } catch (err) {
        warnings.push('Mirror tabs were not refreshed (' + errorMessage_(err) + ').');
      }
      try {
        const auditSheet = getOrCreateSheet_(ss, CONFIG.AUDIT_SHEET);
        auditSheet.appendRow(safeSheetRow_([
          nowIso,
          userEmail,
          nextRevision,
          'GATE_SIGNOFF_RESET',
          'Reset gate sign-offs to Pending for a 2-signature cycle: ' +
            s.gates + ' gate(s), ' + s.statusesReset + ' status reset, ' +
            s.signaturesCleared + ' signature(s) cleared, ' + s.approversRemoved + ' extra signer(s) removed, ' +
            s.signerSlotsChanged + ' signer slot(s) updated',
          getExecutorEmail_()
        ]));
      } catch (err) {
        warnings.push('The AuditLog entry could not be written (' + errorMessage_(err) + ').');
      }

      return {
        ok: true,
        revision: nextRevision,
        stats: s,
        warnings: warnings,
        snapshotFileName: snapshotFileName
      };
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return { ok: false, error: errorMessage_(err) };
  }
}

function resetGateSignoffsFromMenu_() {
  const ui = SpreadsheetApp.getUi();
  try {
    const prompt =
      'This sets every gate on every program to Pending, clears every signature to Pending, ' +
      'and keeps two signer slots per gate. Criteria, evidence, audit logs and SignOffLog are unchanged.\n\n' +
      'Continue?';
    if (ui.alert('Reset Gate Sign-offs', prompt, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    const result = resetGateSignoffsToPending();
    if (!result.ok) {
      ui.alert('Reset Gate Sign-offs', 'Reset failed: ' + result.error, ui.ButtonSet.OK);
      return;
    }
    if (result.unchanged) {
      ui.alert(
        'Reset Gate Sign-offs',
        'Every gate already has Pending status, Pending signatures and signer slots that match the approval matrix. Nothing changed.',
        ui.ButtonSet.OK
      );
      return;
    }
    const s = result.stats;
    ui.alert(
      'Reset Gate Sign-offs',
      'Reset complete (Rev #' + result.revision + ').\n' +
      'Gates: ' + s.gates + ' · Statuses reset: ' + s.statusesReset +
      ' · Signatures cleared: ' + s.signaturesCleared +
      ' · Extra signers removed: ' + s.approversRemoved +
      ' · Signer slots updated: ' + s.signerSlotsChanged + '\n' +
      'Backup: ' + result.snapshotFileName +
      (result.warnings && result.warnings.length ? '\nWarnings:\n' + result.warnings.join('\n') : ''),
      ui.ButtonSet.OK
    );
  } catch (err) {
    ui.alert('Reset Gate Sign-offs', 'Reset failed: ' + errorMessage_(err), ui.ButtonSet.OK);
  }
}

function getSheetJsSource() {
  try {
    return { ok: true, source: HtmlService.createHtmlOutputFromFile('SheetJs').getContent() };
  } catch (err) {
    console.error('SheetJS source unavailable: ' + errorMessage_(err));
    return {
      ok: false,
      error: 'Excel parser could not be loaded. Upload a .csv file instead.'
    };
  }
}

/** Installs (or repairs) the daily trigger. Idempotent: a second call replaces the first. */
function installDailyBackupTrigger() {
  try {
    const existing = backupTriggers_(ScriptApp.getProjectTriggers());
    existing.forEach(function(trigger) { ScriptApp.deleteTrigger(trigger); });
    ScriptApp.newTrigger(BACKUP_HANDLER)
      .timeBased()
      .everyDays(1)
      .atHour(CONFIG.BACKUP_HOUR)
      .nearMinute(CONFIG.BACKUP_MINUTE)
      .create();
    return {
      ok: true,
      replaced: existing.length,
      hour: CONFIG.BACKUP_HOUR,
      minute: CONFIG.BACKUP_MINUTE,
      timeZone: Session.getScriptTimeZone(),
      folderName: CONFIG.BACKUP_FOLDER_NAME,
      keep: CONFIG.BACKUP_KEEP
    };
  } catch (err) {
    return { ok: false, error: errorMessage_(err) };
  }
}

function pad2_(value) {
  return (Number(value) < 10 ? '0' : '') + Number(value);
}

function installDailyBackupTriggerFromMenu_() {
  const ui = SpreadsheetApp.getUi();
  const result = installDailyBackupTrigger();
  if (!result.ok) {
    ui.alert('Daily State Backup', 'Could not install the trigger: ' + result.error, ui.ButtonSet.OK);
    return;
  }
  ui.alert(
    'Daily State Backup',
    'Backs up every day at ' + pad2_(result.hour) + ':' + pad2_(result.minute) +
      ' (' + result.timeZone + ')' +
      (result.replaced ? ', replacing ' + result.replaced + ' earlier trigger(s)' : '') + '.\n\n' +
      'Files go to the Drive folder "' + result.folderName + '"; the newest ' + result.keep +
      ' are kept and older ones are moved to the trash.',
    ui.ButtonSet.OK
  );
}

function exportStateBackupFromMenu_() {
  const ui = SpreadsheetApp.getUi();
  const result = exportStateBackup();
  if (!result.ok) {
    ui.alert('Daily State Backup', 'Backup failed: ' + result.error, ui.ButtonSet.OK);
    return;
  }
  ui.alert(
    'Daily State Backup',
    'Wrote ' + result.fileName + ' (Rev #' + result.revision + ', ' +
      Math.max(1, Math.round(result.bytes / 1024)) + ' KB)' +
      (result.deleted ? ' and pruned ' + result.deleted + ' old cop' + (result.deleted === 1 ? 'y' : 'ies') : '') +
      '.\n\nTo restore one: open the folder, download the file, then Sidebar → Restore in the app.',
    ui.ButtonSet.OK
  );
}

function showBackupStatusFromMenu_() {
  const ui = SpreadsheetApp.getUi();
  try {
    const triggers = backupTriggers_(ScriptApp.getProjectTriggers());
    const folders = DriveApp.getFoldersByName(CONFIG.BACKUP_FOLDER_NAME);
    let lines = [
      triggers.length
        ? 'Daily trigger installed (' + triggers.length + ').'
        : 'No daily trigger yet — use "Install / repair the daily trigger".',
      'Keeps the newest ' + CONFIG.BACKUP_KEEP + ' backups.'
    ];
    if (folders.hasNext()) {
      const folder = folders.next();
      const names = [];
      const iterator = folder.getFiles();
      while (iterator.hasNext()) {
        const name = String(iterator.next().getName() || '');
        if (name.indexOf(CONFIG.BACKUP_PREFIX) === 0 && /\.json$/.test(name)) names.push(name);
      }
      // Folder iteration order is not a promise; the names carry the date, so the
      // newest five are the last five once sorted.
      const newest = names.sort().slice(-5).reverse();
      lines.push('');
      lines.push('Folder: ' + folder.getUrl());
      lines.push(newest.length ? 'Newest files:\n' + newest.join('\n') : 'No backup files yet.');
    } else {
      lines.push('');
      lines.push('Folder "' + CONFIG.BACKUP_FOLDER_NAME + '" does not exist yet — the first backup creates it.');
    }
    ui.alert('Daily State Backup', lines.join('\n'), ui.ButtonSet.OK);
  } catch (err) {
    ui.alert('Daily State Backup', 'Status failed: ' + errorMessage_(err), ui.ButtonSet.OK);
  }
}

/**
 * Loads the complete workspace state from `_FFM_STATE_STORE`.
 * Returns { initialized: false } if the Sheet has not been seeded yet.
 */
/**
 * Reassembles one slice from its stored chunks.
 *
 * `missing` distinguishes "this slice was never stored" from "the stored chunks
 * are incomplete or invalid": only the latter means the copy must not be used.
 */
function parseChunkGroup_(chunks) {
  if (!chunks || !chunks.length) return { ok: false, missing: true };
  chunks.sort(function(a, b) { return a.idx - b.idx; });
  const declared = chunks[0].count;
  if (!declared || chunks.length !== declared ||
      chunks.some(function(c, i) { return c.count !== declared || c.idx !== i; })) {
    return { ok: false, missing: false };
  }
  try {
    return { ok: true, value: JSON.parse(chunks.map(function(c) { return c.text; }).join('')) };
  } catch (e) {
    return { ok: false, missing: false };
  }
}

function loadWorkspaceState() {
  try {
  const ss = getSpreadsheet_();
  const stateSheet = ss.getSheetByName(CONFIG.STATE_SHEET);
  const userEmail = getActiveUserEmail_();
  const sheetUrl = 'https://docs.google.com/spreadsheets/d/' + CONFIG.SPREADSHEET_ID + '/edit';

  if (!stateSheet || stateSheet.getLastRow() < 2) {
    return {
      initialized: false,
      userEmail: userEmail,
      isOwner: isSpreadsheetOwner_(ss, userEmail),
      sheetUrl: sheetUrl,
      revision: 0,
      lastSavedAt: null,
      lastSavedBy: null,
      data: null
    };
  }

  const values = stateSheet.getDataRange().getValues();
  const grouped = {};
  let corrupted = false;
  for (let i = 1; i < values.length; i++) {
    const key = String(values[i][0] || '').trim();
    if (!key) continue;
    const chunkIdx = Number(values[i][1]) || 0;
    const chunkCount = Number(values[i][2]) || 0;
    const payloadChunk = String(values[i][4] || '');
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push({ idx: chunkIdx, count: chunkCount, text: payloadChunk });
  }

  if (!grouped['__META__']) {
    return {
      initialized: false,
      userEmail: userEmail,
      isOwner: isSpreadsheetOwner_(ss, userEmail),
      sheetUrl: sheetUrl,
      revision: 0,
      lastSavedAt: null,
      lastSavedBy: null,
      data: null
    };
  }

  const parseKey = function(key) {
    const result = parseChunkGroup_(grouped[key]);
    if (!result.ok && !result.missing) corrupted = true;
    return result.ok ? result.value : undefined;
  };

  const meta = parseKey('__META__') || {};
  // Newer saves carry a slice manifest; older saves are tolerated as-is.
  if (Array.isArray(meta.slices)) {
    meta.slices.forEach(function(slice) {
      if (!grouped[slice]) {
        corrupted = true;
      }
    });
  }
  const data = {};
  PERSISTED_SLICES.forEach(function(slice) {
    const parsed = parseKey(slice);
    if (parsed !== undefined) {
      data[slice] = parsed;
    }
  });

  if (corrupted) {
    return {
      initialized: false,
      corrupted: true,
      error: 'Stored workspace data is incomplete or invalid. Sync paused to protect existing data.',
      userEmail: userEmail,
      isOwner: isSpreadsheetOwner_(ss, userEmail),
      sheetUrl: sheetUrl,
      revision: 0,
      lastSavedAt: null,
      lastSavedBy: null,
      data: null
    };
  }

  return {
    initialized: true,
    userEmail: userEmail,
    isOwner: isSpreadsheetOwner_(ss, userEmail),
    sheetUrl: sheetUrl,
    revision: Number(meta.revision) || 1,
    lastSavedAt: meta.lastSavedAt || null,
    lastSavedBy: meta.lastSavedBy || null,
    data: data
  };
  } catch (err) {
    const userEmail = getActiveUserEmail_();
    return {
      initialized: false,
      corrupted: false,
      userEmail: userEmail,
      isOwner: false,
      sheetUrl: 'https://docs.google.com/spreadsheets/d/' + CONFIG.SPREADSHEET_ID + '/edit',
      revision: 0,
      lastSavedAt: null,
      lastSavedBy: null,
      data: null,
      error: (err && err.message) ? err.message : String(err || 'the saved copy could not be read')
    };
  }
}

/**
 * Seeds the Google Sheet for the first time (or forces re-seed).
 * Seeding is an explicit one-off, so the reporting tabs are built once here.
 */
function initializeDatabase(payloadJson) {
  return saveWorkspaceState(payloadJson, 'Initial database seed from FFM NPI Ops', undefined, true);
}

// ---------------------------------------------------------------------------
// Server-side permissions
//
// A save carries the whole workspace, so "may this person change that program?"
// can only be answered by comparing the payload with the store as it stands.
// Two rules are enforced here, before a single row is written:
//
//   1. a program may only be added, rewritten or removed by someone the roster
//      gives it to — a member's `products` / `externalProducts` name the
//      programs they own, and a program is identified by its model;
//   2. a signature is personal: a gate decision this save records or erases must
//      carry the signed-in user's own roster name, never a colleague's.
//
// The roster is the persisted `teamMembers` slice: it already holds each
// member's email, role and owned products, so it decides the rules and is
// protected by them. Only the spreadsheet owner may change it — otherwise rule 1
// could be undone in a single save by granting yourself every product.
// ---------------------------------------------------------------------------

/** Comparison key for a person or a product: no case, no padding. */
function identityKey_(value) {
  return String(value == null ? '' : value).trim().toLowerCase();
}

// Team & Product Assignment Master: a derived Sheet tab built from the roster,
// the Product Master and the programs. It is read-only reporting, so workload
// (which the client derives at render time) is deliberately not repeated here.
const TEAM_MASTER_TAB = 'TeamProductMaster';
const TEAM_MASTER_HEADERS = [
  'MemberID', 'Name', 'Role', 'ReportsTo', 'Email',
  'Model', 'AssignmentSource', 'AssignmentType', 'ProgramCount'
];

/**
 * One row per member–model assignment, in roster order. A model may appear
 * twice for one member when the roster and the Product Master both assign it;
 * that is useful, because the tab says which record gave the assignment.
 * Ids on products that are no longer on the roster name nobody, so they are
 * ignored rather than inventing a row for a person who left the team.
 */
function teamAssignmentRows_(payload) {
  const work = payload && typeof payload === 'object' ? payload : {};
  const members = Array.isArray(work.teamMembers) ? work.teamMembers : [];
  const products = Array.isArray(work.products) ? work.products : [];
  const projects = Array.isArray(work.projects) ? work.projects : [];

  const memberNames = {};
  members.forEach(function(member) {
    const key = identityKey_(member && member.id);
    if (key) memberNames[key] = String((member && member.name) || '').trim() || key;
  });
  const programCount = {};
  projects.forEach(function(project) {
    const key = identityKey_(project && project.model);
    if (key) programCount[key] = (programCount[key] || 0) + 1;
  });

  const rows = [];
  members.forEach(function(member) {
    if (!member) return;
    const id = String(member.id || '').trim();
    const managerKey = identityKey_(member.reportsTo);
    const base = [
      id,
      String(member.name || '').trim(),
      String(member.role || '').trim(),
      memberNames[managerKey] || String(member.reportsTo || '').trim(),
      String(member.email || '').trim()
    ];
    const collected = [];
    const seen = {};
    const add = function(model, source, type) {
      const label = String(model == null ? '' : model).trim();
      if (!label) return;
      const key = identityKey_(label);
      const dedupe = identityKey_(id) + '|' + key + '|' + type + '|' + source;
      if (seen[dedupe]) return;
      seen[dedupe] = true;
      collected.push({ key: key, row: base.concat([label, source, type, programCount[key] || 0]) });
    };

    products.forEach(function(product) {
      if (!product || !id) return;
      const model = String(product.model || '').trim();
      if (!model) return;
      if (identityKey_(product.pl) === identityKey_(id)) add(model, 'ProductMaster', 'PL');
      if (identityKey_(product.pe) === identityKey_(id)) add(model, 'ProductMaster', 'PE');
    });
    (Array.isArray(member.products) ? member.products : []).forEach(function(model) {
      add(model, 'TeamRoster', 'Owned');
    });
    (Array.isArray(member.externalProducts) ? member.externalProducts : []).forEach(function(model) {
      add(model, 'TeamRoster', 'External');
    });

    if (collected.length === 0) {
      rows.push(base.concat(['', 'None', '', 0]));
      return;
    }
    collected.sort(function(a, b) {
      if (a.key !== b.key) return a.key < b.key ? -1 : 1;
      return a.row[7] < b.row[7] ? -1 : (a.row[7] > b.row[7] ? 1 : 0);
    });
    collected.forEach(function(entry) { rows.push(entry.row); });
  });
  return rows;
}

/** Stable JSON, so two copies with the same content compare equal whatever their key order. */
function canonicalValue_(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalValue_).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map(function(key) {
    return JSON.stringify(key) + ':' + canonicalValue_(value[key]);
  }).join(',') + '}';
}

/** The roster entry whose email is this person, or null when they are not on it. */
function rosterMemberFor_(members, email) {
  const key = identityKey_(email);
  if (!key) return null;
  const list = Array.isArray(members) ? members : [];
  for (let i = 0; i < list.length; i++) {
    if (identityKey_(list[i] && list[i].email) === key) return list[i];
  }
  return null;
}

/**
 * Normalizes the signed-in Google account's email for save authorization.
 * Throws when Google exposes no email: without it a save cannot be attributed,
 * checked against the roster, or signed, so it must fail closed rather than
 * silently pass.
 */
function requireSaveActorEmail_(email) {
  const normalized = String(email == null ? '' : email).trim();
  if (!normalized) {
    throw new Error(
      'FFM NPI Ops could not read your Google Workspace identity. ' +
      'Sign in with your Minebea account, grant the requested permissions, and reload.'
    );
  }
  return normalized;
}

/**
 * Removes identity-mode keys that the app no longer uses. A save payload or a
 * stored settings slice written by an older client can carry `identityMode` /
 * `ownerMemberId`; they are ignored for permission checks so legacy values
 * cannot widen or narrow who may change shared settings.
 */
function stripLegacyIdentitySettings_(settings) {
  if (!settings || typeof settings !== 'object') return settings;
  const copy = {};
  Object.keys(settings).forEach(function(key) {
    if (key !== 'identityMode' && key !== 'ownerMemberId') copy[key] = settings[key];
  });
  return copy;
}

/**
 * The roster entry for the actor: the one whose email matches the signed-in
 * Google account.
 */
function rosterMemberForActor_(members, actorEmail) {
  return rosterMemberFor_(members, actorEmail);
}

/** The program models a roster member owns, as a lookup. */
function ownedModels_(member) {
  const owned = {};
  if (!member) return owned;
  [member.products, member.externalProducts].forEach(function(list) {
    (Array.isArray(list) ? list : []).forEach(function(product) {
      const key = identityKey_(product);
      if (key) owned[key] = true;
    });
  });
  return owned;
}

/**
 * The models the product master assigns, as model key -> roster ids. A row whose
 * ids no longer name anybody on the roster is ignored, so deleting a member
 * cannot leave a model nobody may touch: the roster assignment is the fallback.
 */
function productOwnersByModel_(products, members) {
  const known = {};
  (Array.isArray(members) ? members : []).forEach(function(member) {
    const id = String((member && member.id) || '').trim();
    if (id) known[id] = true;
  });
  const owners = {};
  (Array.isArray(products) ? products : []).forEach(function(product) {
    const key = identityKey_(product && product.model);
    if (!key || owners[key]) return;
    const ids = [product.pl, product.pe]
      .map(function(id) { return String(id == null ? '' : id).trim(); })
      .filter(function(id) { return id && known[id]; });
    if (ids.length > 0) owners[key] = ids;
  });
  return owners;
}

/**
 * A product's PL / PE decide who may change that model's programs. A model the
 * product master does not assign — or assigns only to people who are no longer
 * on the roster — falls back to the roster's product assignment.
 */
function ownsModel_(member, model, productOwners) {
  if (!member) return false;
  const key = identityKey_(model);
  if (!key) return false;
  const owners = productOwners && productOwners[key];
  if (owners && owners.length > 0) {
    return owners.indexOf(String(member.id || '').trim()) !== -1;
  }
  return ownedModels_(member)[key] === true;
}

/** Who the workspace assigns a refused model to, and which record says so. */
function describeOwnership_(productOwners, refusedChanges, members) {
  const people = {};
  (Array.isArray(members) ? members : []).forEach(function(member) {
    const id = String((member && member.id) || '').trim();
    if (id) people[id] = String((member && member.name) || id).trim();
  });

  const seen = {};
  const notes = [];
  refusedChanges.forEach(function(change) {
    (change.models || []).forEach(function(model) {
      const key = identityKey_(model);
      if (!key || seen[key]) return;
      seen[key] = true;
      const label = String(model).trim();
      const owners = productOwners && productOwners[key];
      if (owners && owners.length > 0) {
        notes.push(label + ' is assigned to ' +
          owners.map(function(id) { return people[id] || id; }).join(' / ') +
          ' in the product master');
        return;
      }
      const rosterOwners = (Array.isArray(members) ? members : []).filter(function(member) {
        return ownsModel_(member, model);
      });
      notes.push(label + ' is assigned to ' +
        (rosterOwners.length > 0
          ? rosterOwners.map(function(member) { return String(member.name || member.id).trim(); }).join(' / ')
          : 'nobody') +
        ' on the team roster');
    });
  });

  const shown = notes.slice(0, 2).join('; ');
  return shown + (notes.length > 2 ? '; and ' + (notes.length - 2) + ' more model(s)' : '') + '.';
}

/** The product registry entries this save adds, rewrites or removes. */
function changedProductEntries_(previousProducts, nextProducts) {
  // A store written before the registry existed has nothing to protect yet.
  if (!Array.isArray(previousProducts)) return [];
  // An omitted `products` slice removes every product, so treat it as an empty
  // array rather than "no changes" — otherwise a non-owner could wipe the
  // registry (and its PL/PE owners) by omitting the slice.
  const safeNext = Array.isArray(nextProducts) ? nextProducts : [];
  const before = {};
  const after = {};
  previousProducts.forEach(function(product, index) {
    before[String((product && product.id) || '#' + index)] = product;
  });
  safeNext.forEach(function(product, index) {
    after[String((product && product.id) || '#' + index)] = product;
  });

  const changes = [];
  Object.keys(after).forEach(function(id) {
    const label = String((after[id] && after[id].model) || id);
    if (!before[id]) changes.push({ id: id, kind: 'create', label: label });
    else if (canonicalValue_(before[id]) !== canonicalValue_(after[id])) {
      changes.push({ id: id, kind: 'update', label: label });
    }
  });
  Object.keys(before).forEach(function(id) {
    if (after[id]) return;
    changes.push({ id: id, kind: 'delete', label: String((before[id] && before[id].model) || id) });
  });
  return changes;
}

/**
 * Programs a save adds, rewrites or removes, with the model(s) each change needs
 * permission for. A program carried forward unchanged is not a change. An
 * omitted `projects` slice removes every program, so it is judged as a removal of
 * each one rather than as "no changes".
 */
function changedProjects_(previousProjects, nextProjects) {
  const before = {};
  const after = {};
  (Array.isArray(previousProjects) ? previousProjects : []).forEach(function(project) {
    if (project && project.id) before[String(project.id)] = project;
  });
  (Array.isArray(nextProjects) ? nextProjects : []).forEach(function(project) {
    if (project && project.id) after[String(project.id)] = project;
  });

  const changes = [];
  Object.keys(after).forEach(function(id) {
    const next = after[id];
    const previous = before[id];
    if (!previous) {
      changes.push({ id: id, kind: 'create', models: [next.model] });
      return;
    }
    if (canonicalValue_(previous) !== canonicalValue_(next)) {
      // Renaming the model is two claims: the old program and the new one.
      changes.push({ id: id, kind: 'update', models: [previous.model, next.model] });
    }
  });
  Object.keys(before).forEach(function(id) {
    if (after[id]) return;
    changes.push({ id: id, kind: 'delete', models: [before[id].model] });
  });
  return changes;
}

/** Roster entries a save adds, rewrites or removes. */
function changedRosterEntries_(previousMembers, nextMembers) {
  const before = {};
  const after = {};
  (Array.isArray(previousMembers) ? previousMembers : []).forEach(function(member, index) {
    before[String((member && member.id) || '#' + index)] = member;
  });
  (Array.isArray(nextMembers) ? nextMembers : []).forEach(function(member, index) {
    after[String((member && member.id) || '#' + index)] = member;
  });

  const changes = [];
  Object.keys(after).forEach(function(id) {
    const label = String((after[id] && after[id].name) || id);
    if (!before[id]) changes.push({ id: id, kind: 'create', label: label });
    else if (canonicalValue_(before[id]) !== canonicalValue_(after[id])) {
      changes.push({ id: id, kind: 'update', label: label });
    }
  });
  Object.keys(before).forEach(function(id) {
    if (after[id]) return;
    changes.push({ id: id, kind: 'delete', label: String((before[id] && before[id].name) || id) });
  });
  return changes;
}

/** Email of the spreadsheet owner, or '' when the file cannot say (shared drive, no access). */
function spreadsheetOwnerEmail_(ss) {
  try {
    const owner = ss.getOwner();
    const email = owner ? String(owner.getEmail() || '') : '';
    if (email) return email;
  } catch (err) {}
  // Shared drives often expose no owner. Fall back to configured/script-property
  // owner so deployments there can still gate first seed and owner-only changes.
  if (CONFIG.OWNER_EMAIL) return String(CONFIG.OWNER_EMAIL);
  try {
    const props = PropertiesService.getScriptProperties();
    const fromProp = props ? String(props.getProperty('FFM_OWNER_EMAIL') || '') : '';
    if (fromProp) return fromProp;
  } catch (e) {}
  return '';
}

/** The file's owner: the only account that may change the roster or work outside its own programs. */
function isSpreadsheetOwner_(ss, email) {
  const owner = identityKey_(spreadsheetOwnerEmail_(ss));
  return !!owner && owner === identityKey_(email);
}

/** One program change, named the way the person reading the refusal knows it. */
function describeProgramChange_(change) {
  const verb = change.kind === 'create' ? 'add ' : change.kind === 'delete' ? 'remove ' : 'change ';
  const seen = {};
  const models = [];
  (change.models || []).forEach(function(model) {
    const key = identityKey_(model);
    if (!key || seen[key]) return;
    seen[key] = true;
    models.push(String(model).trim());
  });
  const model = models.length ? models.join(' → ') : 'a program with no model';
  return verb + change.id + ' (' + model + ')';
}

/** The program models a member owns, spelled as the roster spells them. */
function ownedModelNames_(member) {
  const seen = {};
  const names = [];
  if (!member) return names;
  [member.products, member.externalProducts].forEach(function(list) {
    (Array.isArray(list) ? list : []).forEach(function(product) {
      const key = identityKey_(product);
      if (!key || seen[key]) return;
      seen[key] = true;
      names.push(String(product).trim());
    });
  });
  return names;
}

/** Settings named the way the refusal names them. */
const SETTINGS_LABELS = {
  defaultPortfolio: 'the default portfolio',
  defaultView: 'the opening page',
  defaultScope: 'the default scope',
  gateApprovers: 'the gate approval matrix',
  disabledModules: 'the module visibility',
  disabledFeatures: 'the feature visibility',
  showKpiCards: 'the KPI card visibility',
  disabledKpiCards: 'the individual KPI card visibility',
  kpiCardOrder: 'the KPI card order',
  overviewLayout: 'the Program Overview layout',
  kpiTargets: 'the KPI targets'
};

/**
 * Defaults for keys an older store does not carry. A client that adds one at its
 * default value is filling the slice out, not changing shared setup, so a
 * non-owner save stays allowed after the new keys ship.
 */
const SETTINGS_DEFAULTS = {
  defaultPortfolio: 'ALL',
  defaultView: 'overview',
  defaultScope: { family: 'ALL', model: 'ALL', phase: 'ALL', side: 'ALL', process: 'ALL' },
  disabledModules: [],
  disabledFeatures: {},
  showKpiCards: true,
  disabledKpiCards: [],
  kpiCardOrder: ['fpy', 'fy', 'eff', 'mih', 'claims', 'saving'],
  overviewLayout: 'classic',
  kpiTargets: { fpy: 98, fy: 99.5, efficiency: 90, customerClaims: 5, annualSavingThb: 10000000, mihAchievement: 100 }
};

/** The setting's value, or its default when the store predates the key. */
function settingsValue_(settings, key) {
  if (settings && settings[key] !== undefined) return settings[key];
  return Object.prototype.hasOwnProperty.call(SETTINGS_DEFAULTS, key)
    ? SETTINGS_DEFAULTS[key]
    : null;
}

/**
 * The settings this save changes, spelled for the refusal. `settings` is shared
 * workspace setup — the portfolio everyone opens on, and who must sign each gate
 * — so it is owner data like the roster: a member who could rewrite it could
 * appoint themselves to a gate, or empty the scope a reviewer depends on.
 */
function changedSettings_(previousSettings, nextSettings) {
  // A store written before this slice existed has nothing shared to overwrite:
  // whichever client saves first is establishing the settings, not changing them.
  if (!previousSettings || typeof previousSettings !== 'object') return [];
  // An omitted `settings` slice wipes every setting, so treat it as an empty
  // object rather than "no changes".
  const safeNext = (nextSettings && typeof nextSettings === 'object') ? nextSettings : {};
  const before = previousSettings;
  const keys = Array.from(new Set(Object.keys(before).concat(Object.keys(safeNext))));
  return keys
    .filter(function(key) {
      return canonicalValue_(settingsValue_(before, key)) !==
        canonicalValue_(settingsValue_(safeNext, key));
    })
    .map(function(key) { return SETTINGS_LABELS[key] || key; });
}

/**
 * Whether `actorEmail` may save `payload` over `previous`.
 * Returns { ok: true, isOwner, actorName, actorRole } or { ok: false, error }.
 * `previous` is `{ projects, teamMembers, gateRecords }` from the store, or null
 * when nothing has been saved yet.
 * The signed-in Google account's email is matched against member.email via
 * `rosterMemberFor_`. The spreadsheet owner (or the CONFIG fallback) is the owner.
 * After owner checks, an exact unmapped-error is returned BEFORE roster/settings/program
 * checks and before the `changes.length === 0` early return.
 */
function authorizeWorkspaceSave_(previous, payload, actorEmail, isOwner, ownerEmail) {
  const member = rosterMemberForActor_(
    previous && previous.teamMembers,
    actorEmail
  );
  // The spreadsheet owner can repair any program or roster entry.
  const effectiveIsOwner = isOwner || identityKey_(actorEmail) === identityKey_(ownerEmail);
  const allowed = {
    ok: true,
    isOwner: effectiveIsOwner,
    actorName: String((member && member.name) || ''),
    actorRole: String((member && member.role) || '')
  };

  // Nothing on file yet: this is the first seed, which establishes the roster it
  // would otherwise have to be judged by. Gate it to the owner when an owner can
  // be determined, so a non-owner cannot seed (or overwrite) an empty store.
  if (!previous) {
    if (effectiveIsOwner) {
      return allowed;
    }
    return {
      ok: false,
      error: 'this workspace has no saved state yet, and seeding it is restricted ' +
        'to the workspace owner. Ask the owner to open FFM NPI Ops and save once.'
    };
  }

  // The file's owner can repair any program or roster entry, and needs no roster
  // entry of their own to do it.
  if (effectiveIsOwner) return allowed;

  // Exact unmapped error: account not on the roster, before any roster/settings/program checks.
  if (!member) {
    return {
      ok: false,
      error: 'your account (' + actorEmail + ') is not on the team roster, so it owns no program. ' +
        'Ask the spreadsheet owner to add you in Team & Workload with the programs you own, then reload.'
    };
  }

  // The roster is owner data: who is on it, their role, the address the app
  // recognises them by, and the programs they own. Only the spreadsheet owner can
  // change who is on the roster, their role, their email or the programs they own.
  const rosterChanges = changedRosterEntries_(previous.teamMembers, payload && payload.teamMembers);
  if (rosterChanges.length > 0) {
    return {
      ok: false,
      error: 'the team roster is owner data, and this save changes ' + rosterChanges.length +
        ' roster entr' + (rosterChanges.length === 1 ? 'y' : 'ies') + ' (' +
        rosterChanges.slice(0, 3).map(function(change) { return change.label; }).join(', ') +
        '). Only the spreadsheet owner can change who is on the roster, their role, their email or the programs they own.'
    };
  }

  // Strip legacy identity-mode settings before checking shared-setting changes.
  // Older payloads or stores can carry `identityMode` / `ownerMemberId` keys that
  // must not affect permission decisions.
  const previousSettings = previous && previous.settings ? stripLegacyIdentitySettings_(previous.settings) : null;
  const nextSettings = payload && payload.settings ? stripLegacyIdentitySettings_(payload.settings) : {};
  const settingsChanges = changedSettings_(previousSettings, nextSettings);
  if (settingsChanges.length > 0) {
    const named = settingsChanges.length === 1
      ? settingsChanges[0]
      : settingsChanges.slice(0, -1).join(', ') + ' and ' + settingsChanges[settingsChanges.length - 1];
    return {
      ok: false,
      error: 'app settings are workspace-wide setup, and this save changes ' + named +
        '. Only the spreadsheet owner can change them.'
    };
  }

  const productChanges = changedProductEntries_(previous.products, payload && payload.products);
  if (productChanges.length > 0) {
    return {
      ok: false,
      error: 'the product master decides who owns a model, and this save changes ' +
        productChanges.length + ' product' + (productChanges.length === 1 ? '' : 's') + ' (' +
        productChanges.slice(0, 3).map(function(change) {
          return change.kind + ' ' + change.label;
        }).join(', ') +
        '). Only the spreadsheet owner can change the product registry or its PL / PE owners.'
    };
  }

  const changes = changedProjects_(previous.projects, payload && payload.projects);
  if (changes.length === 0) return allowed;

  if (!member) {
    return {
      ok: false,
      error: 'your account (' + actorEmail + ') is not on the team roster, so it owns no program. ' +
        'Ask the spreadsheet owner to add you in Team & Workload with the programs you own, then reload.'
    };
  }

  const productOwners = productOwnersByModel_(previous.products, previous.teamMembers);
  const refused = changes.filter(function(change) {
    return !(change.models || []).every(function(model) {
      return ownsModel_(member, model, productOwners);
    });
  });
  if (refused.length === 0) return allowed;

  // What this member actually holds: the roster's product list plus every model
  // the product master assigns them as PL / PE.
  const memberId = String(member.id || '').trim();
  const registryModels = Object.keys(productOwners)
    .filter(function(key) { return productOwners[key].indexOf(memberId) !== -1; })
    .map(function(key) { return key.toUpperCase(); });
  const owned = Array.from(new Set(ownedModelNames_(member).concat(registryModels)));
  return {
    ok: false,
    error: 'you can only change programs you own: ' + refused.slice(0, 3).map(describeProgramChange_).join(', ') +
      (refused.length > 3 ? ' and ' + (refused.length - 3) + ' more' : '') + '. ' +
      describeOwnership_(productOwners, refused, previous.teamMembers) +
      ' You are responsible for ' + (owned.length ? owned.join(', ') : 'no program') + ' today.'
  };
}

/**
 * Every signature this save records or erases, one entry per approver whose
 * decision moved. A dossier this save created, or a gate it did not have before,
 * produces nothing: seeding a dossier is not somebody approving. Likewise a
 * decision carried forward unchanged is not a new signature.
 */
function signOffSignatureEdits_(previousGateRecords, nextGateRecords) {
  // Nothing on file means nothing to remove or re-decide.
  if (!previousGateRecords || typeof previousGateRecords !== 'object') return [];
  const DECISIONS = { Approved: true, Conditional: true, Rejected: true };
  const edits = [];
  const safeNext = (nextGateRecords && typeof nextGateRecords === 'object') ? nextGateRecords : {};

  // Walk the union of projects, lines and gates so that a gate present in
  // `previous` but absent in `next` (including an entirely omitted
  // `gateRecords` slice) is still inspected for removed signatures.
  const projectIds = Array.from(new Set(
    Object.keys(previousGateRecords).concat(Object.keys(safeNext))
  ));
  projectIds.forEach(function(projectId) {
    const nextLines = (safeNext[projectId] && typeof safeNext[projectId] === 'object') ? safeNext[projectId] : {};
    const previousLines = (previousGateRecords[projectId] && typeof previousGateRecords[projectId] === 'object') ? previousGateRecords[projectId] : {};
    const lineKeys = Array.from(new Set(
      Object.keys(nextLines).concat(Object.keys(previousLines))
    ));
    lineKeys.forEach(function(lineKey) {
      const nextGates = (nextLines[lineKey] && typeof nextLines[lineKey] === 'object') ? nextLines[lineKey] : {};
      const previousGates = (previousLines[lineKey] && typeof previousLines[lineKey] === 'object') ? previousLines[lineKey] : {};
      const gateIds = Array.from(new Set(
        Object.keys(nextGates).concat(Object.keys(previousGates))
      ));
      gateIds.forEach(function(gateId) {
        const dossier = nextGates[gateId];
        const before = previousGates[gateId];
        if (!before || typeof before !== 'object') return;

        // Gate removed entirely: every decided approver in `before` is a removal.
        if (!dossier || typeof dossier !== 'object') {
          (Array.isArray(before.approvers) ? before.approvers : []).forEach(function(approver) {
            if (!approver) return;
            const decision = String(approver.decision || '');
            if (!DECISIONS[decision]) return;
            edits.push({
              kind: 'removal',
              projectId: projectId,
              line: lineKey,
              gateId: gateId,
              approver: String(approver.name || ''),
              role: String(approver.role || ''),
              decision: decision,
              remark: ''
            });
          });
          return;
        }

        // Approvers are matched by name: the name is what the signature carries.
        const beforeDecisions = {};
        (Array.isArray(before.approvers) ? before.approvers : []).forEach(function(approver) {
          beforeDecisions[identityKey_(approver && approver.name)] = String((approver && approver.decision) || '');
        });

        const stillThere = {};
        (Array.isArray(dossier.approvers) ? dossier.approvers : []).forEach(function(approver) {
          if (!approver) return;
          const nameKey = identityKey_(approver.name);
          stillThere[nameKey] = true;
          const decision = String(approver.decision || '');
          if (!DECISIONS[decision]) return;
          if (beforeDecisions[nameKey] === decision) return;
          edits.push({
            kind: 'decision',
            projectId: projectId,
            line: lineKey,
            gateId: gateId,
            approver: String(approver.name || ''),
            role: String(approver.role || ''),
            decision: decision,
            remark: String(approver.remark || '')
          });
        });

        // Erasing a colleague's decision is not a way around the rule above: a
        // signature that disappears is still that person's signature.
        (Array.isArray(before.approvers) ? before.approvers : []).forEach(function(approver) {
          if (!approver) return;
          const nameKey = identityKey_(approver.name);
          const decision = String(approver.decision || '');
          if (!DECISIONS[decision] || stillThere[nameKey]) return;
          edits.push({
            kind: 'removal',
            projectId: projectId,
            line: lineKey,
            gateId: gateId,
            approver: String(approver.name || ''),
            role: String(approver.role || ''),
            decision: decision,
            remark: ''
          });
        });
      });
    });
  });
  return edits;
}

/**
 * Signature edits that are not the actor's to make. A signature row names the
 * person who signed it, so it may only carry the signed-in user's own identity.
 * The app signs with the Workspace email (the modal states that), while older
 * rows and the roster use the member's name, so both are the actor's own; an
 * account with neither can record or erase nothing.
 */
function foreignSignOffEdits_(previousGateRecords, nextGateRecords, actorName, actorEmail) {
  const own = {};
  [actorName, actorEmail].forEach(function(value) {
    const key = identityKey_(value);
    if (key) own[key] = true;
  });
  return signOffSignatureEdits_(previousGateRecords, nextGateRecords).filter(function(edit) {
    const signer = identityKey_(edit.approver);
    return !signer || own[signer] !== true;
  });
}

/** Safe, retry-stable identifier for one logical save. */
function newSaveAttemptId_() {
  try {
    if (typeof Utilities !== 'undefined' && typeof Utilities.getUuid === 'function') {
      return 'SA-' + Utilities.getUuid();
    }
  } catch (e) {}
  return 'SA-' + new Date().getTime().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

/**
 * Cpk record ids that appear more than once in a save payload, in the order
 * they first repeat. Edit, delete and restore find a reading by id, so a
 * duplicate id can point at the wrong reading. Empty ids are not checked here.
 */
function duplicateCpkRecordIds_(payload) {
  const records = payload && Array.isArray(payload.cpkRecords) ? payload.cpkRecords : [];
  const seen = {};
  const duplicates = [];
  records.forEach(function(record) {
    if (!record || typeof record !== 'object') return;
    const id = record.id === undefined || record.id === null ? '' : String(record.id).trim();
    if (!id) return;
    const key = '$' + id;
    if (!seen[key]) {
      seen[key] = 1;
      return;
    }
    if (seen[key] === 1) duplicates.push(id);
    seen[key] += 1;
  });
  return duplicates;
}

/**
 * Persists all workspace slices to `_FFM_STATE_STORE`, the single authoritative
 * copy of the workspace. Mirror tabs are derived reports and are only rebuilt
 * when `refreshMirrors` is true (explicit manual save or seed), which keeps the
 * debounced autosave cheap.
 */
function saveWorkspaceState(payloadJson, summary, expectedRevision, refreshMirrors, saveAttemptId) {
  // Reject unauthenticated saves server-side: the web app runs as the accessing
  // user, and a save with no identity could not be attributed or defended.
  const payload = typeof payloadJson === 'string' ? JSON.parse(payloadJson) : payloadJson;
  const userEmail = requireSaveActorEmail_(getActiveUserEmail_());
  const duplicateCpkIds = duplicateCpkRecordIds_(payload);
  if (duplicateCpkIds.length > 0) {
    const shown = duplicateCpkIds.slice(0, 5).join(', ');
    throw new Error(
      'Save refused: Cpk readings must have unique IDs. Duplicate ID' +
      (duplicateCpkIds.length === 1 ? '' : 's') + ': ' + shown +
      (duplicateCpkIds.length > 5 ? ' (and ' + (duplicateCpkIds.length - 5) + ' more)' : '') +
      '. No workspace change was saved.'
    );
  }

  const defectPictureBytes = (Array.isArray(payload.masterDefectModes) ? payload.masterDefectModes : [])
    .reduce(function(total, mode) {
      const pictures = mode && Array.isArray(mode.pictures) ? mode.pictures : [];
      return total + pictures.reduce(function(sum, picture) {
        return sum + (typeof picture === 'string' ? picture.length : 0);
      }, 0);
    }, 0);
  if (defectPictureBytes > CONFIG.DEFECT_PICTURE_MAX_WORKSPACE_BYTES) {
    throw new Error(
      'Save refused: defect pictures across all modes exceed the 2 MB workspace limit. ' +
      'Remove some pictures before saving. No workspace change was saved.'
    );
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(CONFIG.LOCK_TIMEOUT_MS)) {
    throw new Error('Another user is currently saving to the Google Sheet. Please retry in a few seconds.');
  }

  try {
    ensureAllTabs_();
    const ss = getSpreadsheet_();
    const stateSheet = getOrCreateSheet_(ss, CONFIG.STATE_SHEET);
    const nowIso = new Date().toISOString();
    const actorLabel = userEmail;
    const executorEmail = getExecutorEmail_();

    // Read current revision, keeping the rows so the copy being replaced can
    // be archived before the store is rewritten.
    let prevRevision = 0;
    let prevLastSavedBy = '';
    let prevLastSavedAt = '';
    let previousRows = [];
    if (stateSheet.getLastRow() >= 2) {
      const existing = stateSheet.getDataRange().getValues();
      previousRows = existing.slice(1).filter(function(row) {
        return String(row[0] || '').trim();
      });
      for (let i = 0; i < previousRows.length; i++) {
        if (String(previousRows[i][0]) === '__META__') {
          try {
            const m = JSON.parse(String(previousRows[i][4] || '{}'));
            prevRevision = Number(m.revision) || 0;
            prevLastSavedBy = String(m.lastSavedBy || '');
            prevLastSavedAt = String(m.lastSavedAt || '');
          } catch (e) {}
          break;
        }
      }
    }

    // The gate decisions already on file, so the ledger records only what this
    // save actually changed — a save that carries dossiers forward writes nothing.
    const previousGateRecords = previousRows.length > 0
      ? previousSlice_(previousRows, 'gateRecords')
      : null;

    // Reject a stale client instead of silently overwriting another user's save.
    if (expectedRevision !== undefined && expectedRevision !== null &&
        Number(expectedRevision) !== prevRevision) {
      return {
        ok: false,
        conflict: true,
        revision: prevRevision,
        lastSavedBy: prevLastSavedBy,
        lastSavedAt: prevLastSavedAt
      };
    }

    // Permissions are judged on the store as it stands, never on the payload:
    // otherwise a save could grant itself the roster entry it needs to pass.
    const previousSettings = previousRows.length > 0
      ? {
          projects: previousSlice_(previousRows, 'projects'),
          teamMembers: previousSlice_(previousRows, 'teamMembers'),
          products: previousSlice_(previousRows, 'products'),
          settings: stripLegacyIdentitySettings_(previousSlice_(previousRows, 'settings')),
          gateRecords: previousGateRecords
        }
      : null;
    const permissions = authorizeWorkspaceSave_(
      previousSettings,
      payload,
      userEmail,
      isSpreadsheetOwner_(ss, userEmail),
      spreadsheetOwnerEmail_(ss)
    );
    if (!permissions.ok) {
      throw new Error('Save refused: ' + permissions.error);
    }

    const foreignSignatures = foreignSignOffEdits_(
      previousGateRecords,
      payload.gateRecords,
      permissions.actorName,
      userEmail
    );
    if (foreignSignatures.length > 0) {
      const first = foreignSignatures[0];
      const where = (GATE_LEDGER_LABELS[first.gateId] || first.gateId) +
        ' on ' + first.projectId + ' · ' + first.line;
      throw new Error(
        'Save refused: a signature can only name the signed-in user. This save ' +
        (first.kind === 'removal' ? 'erases ' : 'records ') + first.decision +
        ' by ' + (String(first.approver || '').trim() || 'an unnamed approver') + ' at ' + where +
        (foreignSignatures.length > 1 ? ' (and ' + (foreignSignatures.length - 1) + ' other signature)' : '') +
        '. ' + (permissions.actorName
          ? 'You are on the roster as ' + permissions.actorName + ' (' + actorLabel +
            '), so only your own decisions can be saved.'
          : 'Your account is not on the team roster, so it has no name to sign with.')
      );
    }

    const nextRevision = prevRevision + 1;
    const attemptId = (String(saveAttemptId || '').trim() || newSaveAttemptId_()).slice(0, CONFIG.SAVE_ATTEMPT_ID_MAX_LENGTH);
    const metaObj = {
      revision: nextRevision,
      lastSavedAt: nowIso,
      lastSavedBy: actorLabel,
      appVersion: 'v2.1.0-GAS',
      slices: PERSISTED_SLICES.filter(function(slice) { return payload[slice] !== undefined; })
    };

    const rows = [];
    const appendChunked = function(key, obj) {
      const str = JSON.stringify(obj === undefined ? null : obj);
      const totalChunks = Math.max(1, Math.ceil(str.length / CONFIG.CHUNK_SIZE));
      for (let c = 0; c < totalChunks; c++) {
        const part = str.substring(c * CONFIG.CHUNK_SIZE, (c + 1) * CONFIG.CHUNK_SIZE);
        rows.push([key, c, totalChunks, nowIso, part]);
      }
    };

    appendChunked('__META__', metaObj);
    PERSISTED_SLICES.forEach(function(slice) {
      if (payload[slice] !== undefined) {
        appendChunked(slice, payload[slice]);
      }
    });

    // Build the ledger rows before the store is touched: building them is pure,
    // so a malformed dossier fails the save while nothing has committed. The
    // append follows before the store commit (see below).
    let signOffRows = [];
    if (previousGateRecords && payload.gateRecords && typeof payload.gateRecords === 'object') {
      signOffRows = signOffLedgerRows(previousGateRecords, payload.gateRecords, payload.projects, {
        timestamp: nowIso,
        revision: nextRevision,
        userEmail: actorLabel,
        actorRole: permissions.actorRole,
        saveAttemptId: attemptId
      });
    }

    // The ledger is the audit trail, so write it before the mutable store. If
    // this append fails the save is refused while the old state is still intact:
    // a signature can never be committed without its immutable ledger row. A row
    // carries the save attempt id but starts without a commit marker; retrying
    // the same attempt cannot duplicate it, and a failed state write leaves it
    // visibly uncommitted. Keep any legacy count gap across this save so a later
    // reconcile can still see it.
    const ledgerBefore = ledgerRowCount_(ss);
    const ledgerGap = Math.max(0, readLedgerExpectation_() - ledgerBefore);
    let ledgerAppended = 0;
    if (signOffRows.length > 0) {
      try {
        ledgerAppended = appendSignOffLedgerOnce_(ss, signOffRows);
      } catch (err) {
        throw new Error(
          'Save refused: SignOffLog could not be written (' + errorMessage_(err) + '). ' +
          'No workspace change was saved.'
        );
      }
    }

    // Keep a copy of every record this save changes or deletes, before the
    // state commit. Restoring one is a normal save later, so nothing is lost.
    // A failed write refuses the save while the old state is still intact.
    if (prevRevision > 0 && previousRows.length > 0) {
      const previousRecordSlices = {};
      RECORD_HISTORY_SLICES.forEach(function(slice) {
        const prev = previousSlice_(previousRows, slice);
        if (prev !== null && prev !== undefined) previousRecordSlices[slice] = prev;
      });
      const recordEntries = recordHistoryEntries_(previousRecordSlices, payload, {
        revision: nextRevision,
        savedAt: nowIso,
        savedBy: actorLabel
      });
      if (recordEntries.length > 0) {
        try {
          appendRecordHistory_(ss, recordEntries);
        } catch (err) {
          throw new Error(
            'Save refused: record history could not be written (' + errorMessage_(err) + '). ' +
            'No workspace change was saved.'
          );
        }
      }
    }

    // Keep the copy being replaced: every save is undoable from the history tab.
    if (prevRevision > 0 && previousRows.length > 0) {
      archiveStateRevision_(ss, prevRevision, previousRows);
    }

    // Write the header and rows in one setValues call, then put the pre-save
    // rows back if that write fails. Without the restore, a failure after
    // clearContents leaves the authoritative store empty or partial.
    const writeStateRows = function(dataRows) {
      const values = [STATE_STORE_HEADERS].concat(dataRows);
      stateSheet.clearContents();
      stateSheet.getRange(1, 1, values.length, STATE_STORE_HEADERS.length).setValues(values);
    };
    try {
      writeStateRows(rows);
    } catch (err) {
      try {
        writeStateRows(previousRows);
      } catch (restoreErr) {
        throw new Error(
          'Save refused: _FFM_STATE_STORE could not be written (' + errorMessage_(err) + '). ' +
          'The previous revision could not be restored automatically (' + errorMessage_(restoreErr) + '). ' +
          (prevRevision > 0 ? 'Revision #' + prevRevision + ' is preserved in ' + CONFIG.STATE_HISTORY_SHEET + '.' : '')
        );
      }
      throw new Error(
        'Save refused: _FFM_STATE_STORE could not be written (' + errorMessage_(err) + '). ' +
        (prevRevision > 0
          ? 'The previous revision was restored; no workspace change was saved.'
          : 'No workspace state had been committed yet; the store was reset.')
      );
    }

    // State is committed. Stamp the attempt's ledger rows in one range so a
    // retry that appended nothing is also marked. A marker failure is reported
    // but cannot undo the commit; reconciliation will surface those rows.
    let commitMarkerError = '';
    if (signOffRows.length > 0) {
      try {
        markSignOffAttemptCommitted_(ss, attemptId, nowIso);
      } catch (markerErr) {
        commitMarkerError = errorMessage_(markerErr);
        console.error('SignOffLog commit marker could not be set: ' + commitMarkerError);
      }
    }

    // The ledger row is already in place. Update the count only after the store
    // commits; carrying the pre-existing gap forward keeps a legacy repair visible
    // instead of hiding it behind this successful save.
    markLedgerExpectation_(ledgerBefore + ledgerAppended + ledgerGap);

    const warnings = [];
    if (commitMarkerError) {
      warnings.push(
        'The signed-off decisions are saved, but their ledger commit marker could not be written (' +
        commitMarkerError + '). They will be reported as uncommitted until the ledger can be repaired.'
      );
    }

    // Mirror tabs are derived reports: rebuild them only on an explicit save.
    if (refreshMirrors) {
      try {
        syncMirrorSheets_(ss, payload);
        markMirrorsRefreshed_(nextRevision, nowIso);
      } catch (err) {
        console.error('Mirror refresh failed: ' + errorMessage_(err));
      }
    }

    // Append AuditLog entry. Sanitize the whole row against formula injection,
    // not just the free-text summary.
    const auditSheet = getOrCreateSheet_(ss, CONFIG.AUDIT_SHEET);
    try {
      auditSheet.appendRow(safeSheetRow_([
        nowIso,
        actorLabel,
        nextRevision,
        'SAVE',
        summary || 'Workspace sync',
        executorEmail
      ]));
    } catch (err) {
      warnings.push(
        'The workspace change was saved, but the AuditLog entry could not be written (' +
          errorMessage_(err) + ').'
      );
    }

    return {
      ok: true,
      revision: nextRevision,
      lastSavedAt: nowIso,
      lastSavedBy: actorLabel,
      userEmail: userEmail,
      saveAttemptId: attemptId,
      signOffLedger: { appended: ledgerAppended, error: commitMarkerError },
      warnings: warnings
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Rows for the gate decisions this save changed. Only a change of decision is a
 * new event: an unchanged dossier produces nothing, so replaying or retrying a
 * save cannot duplicate history. A gate that did not exist before is skipped too
 * — creating a program seeds sample decisions, which is not somebody approving.
 * With no previous store (the very first seed) there is nothing to compare and
 * nothing is written. Approval and rejection are recorded with the signed-in
 * email of the person who saved, and with the approver named on the dossier.
 */
function signOffLedgerRows(previousGateRecords, nextGateRecords, projects, meta) {
  if (!previousGateRecords || !nextGateRecords) return [];
  const models = {};
  (projects || []).forEach(function(project) {
    if (project && project.id) models[project.id] = String(project.model || '');
  });

  // One row per decision, never per erasure: a removed signature has no decision
  // of its own to record, and the ledger is append-only.
  return signOffSignatureEdits_(previousGateRecords, nextGateRecords)
    .filter(function(edit) { return edit.kind === 'decision'; })
    .map(function(edit) {
      return [
        meta.timestamp,
        meta.revision,
        edit.projectId,
        models[edit.projectId] || '',
        edit.line,
        GATE_LEDGER_LABELS[edit.gateId] || edit.gateId,
        edit.approver,
        // The signer's roster role when the save path resolved one: the roster is
        // the authority on who signed, not the slot the client filled in.
        String(meta.actorRole || edit.role || ''),
        edit.decision,
        edit.remark,
        meta.userEmail,
        String(meta.saveAttemptId || ''),
        ''
      ];
    });
}

/** One slice of the store already on file, or null when it was never written. */
function previousSlice_(rows, key) {
  const chunks = [];
  (rows || []).forEach(function(row) {
    if (String(row[0] || '') !== key) return;
    chunks.push({ idx: Number(row[1]) || 0, count: Number(row[2]) || 0, text: String(row[4] || '') });
  });
  const parsed = parseChunkGroup_(chunks);
  return parsed.ok ? parsed.value : null;
}

/** Appends decision rows; their commit marker is stamped later, never their decision fields. */
function appendSignOffLedger_(ss, rows) {
  if (!rows || rows.length === 0) return 0;
  const sheet = getOrCreateSheet_(ss, CONFIG.SIGN_OFF_SHEET);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, SIGN_OFF_LEDGER_HEADERS.length).setValues([SIGN_OFF_LEDGER_HEADERS]);
    sheet.getRange(1, 1, 1, SIGN_OFF_LEDGER_HEADERS.length).setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  // Grow the tab when it is full so the append does not throw.
  const startRow = sheet.getLastRow() + 1;
  const maxRows = sheet.getMaxRows();
  if (startRow + rows.length - 1 > maxRows) {
    sheet.insertRowsAfter(maxRows, startRow + rows.length - 1 - maxRows);
  }
  sheet
    .getRange(startRow, 1, rows.length, SIGN_OFF_LEDGER_HEADERS.length)
    .setValues(rows.map(safeSheetRow_));
  return rows.length;
}

/**
 * Appends only the rows the tab does not already hold. A new decision is keyed
 * by its save attempt plus the program, line, gate, approver and decision, so a
 * retry after a failed state write reuses the same attempt id instead of
 * duplicating the row. Legacy rows without an attempt id keep the revision-based
 * key. The caller decides whether an append failure should fail the save; the
 * save path writes this before the mutable store.
 */
function appendSignOffLedgerOnce_(ss, rows) {
  if (!rows || rows.length === 0) return 0;
  const known = {};
  readSignOffLedgerRecords_(ss).forEach(function(row) {
    const key = row.attemptId
      ? ledgerAttemptRowKey_(row.attemptId, row.programId, row.line, row.gate, row.approver, row.decision)
      : ledgerRowKey_(row.revision, row.programId, row.line, row.gate, row.approver, row.decision);
    known[key] = true;
  });
  const fresh = [];
  rows.forEach(function(row) {
    const key = row[11]
      ? ledgerAttemptRowKey_(row[11], row[2], row[4], row[5], row[6], row[8])
      : ledgerRowKey_(row[1], row[2], row[4], row[5], row[6], row[8]);
    if (known[key]) return;
    known[key] = true;
    fresh.push(row);
  });
  return appendSignOffLedger_(ss, fresh);
}

/**
 * Stamps the commit timestamp on every ledger row written by one save attempt.
 * The decision columns are never changed; this is the marker that says the state
 * write for that attempt succeeded. A failure here is reported by the save but
 * does not undo the state commit, and reconciliation will surface the rows.
 */
function markSignOffAttemptCommitted_(ss, attemptId, committedAt) {
  if (!attemptId) return 0;
  const sheet = ss.getSheetByName(CONFIG.SIGN_OFF_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return 0;
  const values = sheet
    .getRange(2, 1, sheet.getLastRow() - 1, SIGN_OFF_LEDGER_HEADERS.length)
    .getValues();
  let first = -1;
  let last = -1;
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][11] || '').trim() !== attemptId) continue;
    if (first < 0) first = i;
    last = i;
  }
  if (first < 0) return 0;
  const markerColumn = SIGN_OFF_LEDGER_HEADERS.length; // CommittedAt is the last ledger column.
  const markers = sheet.getRange(2 + first, markerColumn, last - first + 1, 1).getValues();
  let marked = 0;
  for (let i = first; i <= last; i++) {
    if (String(values[i][11] || '').trim() !== attemptId) continue;
    markers[i - first][0] = committedAt;
    marked++;
  }
  if (marked > 0) {
    sheet.getRange(2 + first, markerColumn, markers.length, 1).setValues(markers);
  }
  return marked;
}

/**
 * Ledger identity of one decision: the revision that recorded it plus the four
 * things the row names. Two epochs of the same approver on the same gate are two
 * rows, so the revision is part of the key; without it a re-approval would look
 * like a duplicate of the earlier one.
 */
function ledgerRowKey_(revision, programId, line, gate, approver, decision) {
  return [
    String(Number(revision) || 0),
    String(programId || '').trim(),
    String(line || '').trim(),
    String(gate || '').trim(),
    identityKey_(approver),
    String(decision || '').trim()
  ].join('\u0000');
}

/**
 * Retry identity: a save attempt can revisit a decision without appending the
 * same row again, even if a caller resends it with a different revision.
 */
function ledgerAttemptRowKey_(attemptId, programId, line, gate, approver, decision) {
  return [
    String(attemptId || '').trim(),
    String(programId || '').trim(),
    String(line || '').trim(),
    String(gate || '').trim(),
    identityKey_(approver),
    String(decision || '').trim()
  ].join('\u0000');
}

/**
 * Every archived revision as a snapshot, oldest first, parsed like the live store.
 * A snapshot whose chunks do not reassemble is dropped rather than guessed at.
 */
function historySnapshots_(rows) {
  const byRevision = new Map();
  (rows || []).forEach(function(row) {
    const revision = Number(row[1]) || 0;
    const key = String(row[0] || '').trim();
    if (!revision || !key) return;
    let snapshot = byRevision.get(revision);
    if (!snapshot) {
      snapshot = { revision: revision, savedAt: '', savedBy: '', chunks: {} };
      byRevision.set(revision, snapshot);
    }
    if (!snapshot.chunks[key]) snapshot.chunks[key] = [];
    snapshot.chunks[key].push({
      idx: Number(row[2]) || 0,
      count: Number(row[3]) || 0,
      text: String(row[5] || '')
    });
    if (!snapshot.savedAt && row[4]) snapshot.savedAt = String(row[4]);
    if (!snapshot.savedBy && row[6]) snapshot.savedBy = String(row[6]);
  });

  const snapshots = [];
  byRevision.forEach(function(snapshot) {
    const data = {};
    let corrupted = false;
    PERSISTED_SLICES.forEach(function(slice) {
      const parsed = parseChunkGroup_(snapshot.chunks[slice]);
      if (parsed.ok) data[slice] = parsed.value;
      else if (!parsed.missing) corrupted = true;
    });
    if (corrupted) return;
    const meta = parseChunkGroup_(snapshot.chunks['__META__']);
    const metaValue = meta.ok && meta.value ? meta.value : {};
    snapshots.push({
      revision: snapshot.revision,
      savedAt: String(metaValue.lastSavedAt || snapshot.savedAt || ''),
      savedBy: String(metaValue.lastSavedBy || snapshot.savedBy || ''),
      data: data
    });
  });
  return snapshots.sort(function(a, b) {
    return a.revision - b.revision;
  });
}

/**
 * Decisions a consecutive pair of snapshots recorded that the ledger does not
 * hold. The first 11 columns match what the save would have written; the repair
 * carries no save-attempt id and is stamped committed because the archived state
 * proves the save committed. Only decisions are repaired.
 */
function missingSignOffLedgerRows_(snapshots, ledgerRows) {
  const known = {};
  (ledgerRows || []).forEach(function(row) {
    if (row && row.decision) {
      known[ledgerRowKey_(row.revision, row.programId, row.line, row.gate, row.approver, row.decision)] = true;
    }
  });

  const out = [];
  const seen = {};
  for (let i = 1; i < (snapshots || []).length; i += 1) {
    const previous = snapshots[i - 1];
    const next = snapshots[i];
    // Only adjacent revisions are a save. A gap means the history no longer holds
    // the state that save replaced, and diffing across it would attribute one
    // save's decisions to another revision.
    if (next.revision !== previous.revision + 1) continue;

    const models = {};
    (next.data.projects || []).forEach(function(project) {
      if (project && project.id) models[project.id] = String(project.model || '');
    });
    // The save recorded the signer's roster role and the saver's email; both are
    // derived here from the same roster the save read.
    const actor = rosterMemberFor_(next.data.teamMembers, next.savedBy);

    signOffSignatureEdits_(previous.data.gateRecords, next.data.gateRecords)
      .filter(function(edit) {
        return edit.kind === 'decision';
      })
      .forEach(function(edit) {
        const gate = GATE_LEDGER_LABELS[edit.gateId] || edit.gateId;
        const key = ledgerRowKey_(next.revision, edit.projectId, edit.line, gate, edit.approver, edit.decision);
        if (known[key] || seen[key]) return;
        seen[key] = true;
        out.push([
          next.savedAt || new Date().toISOString(),
          next.revision,
          edit.projectId,
          models[edit.projectId] || '',
          edit.line,
          gate,
          edit.approver,
          String((actor && actor.role) || edit.role || ''),
          edit.decision,
          edit.remark,
          String(next.savedBy || ''),
          '',
          next.savedAt || new Date().toISOString()
        ]);
      });
  }
  return out;
}

/**
 * Self-healing SignOffLog for legacy gaps.
 *
 * New saves write the ledger before the store commits, so a failed append refuses
 * the save rather than leaving a committed signature without an audit row. This
 * repair still covers rows lost by an older post-commit save or removed by a hand
 * edit — on the next load, under the same lock a save takes, by replaying the
 * archived revisions against the tab and appending only the decisions missing.
 *
 * The cheap checks come first: script properties remember how many rows the tab
 * should hold, and the ledger is read to look for uncommitted attempt rows. A
 * healthy store never touches the archived history; only a clean count mismatch
 * pays for the replay.
 */
function reconcileSignOffLedger() {
  const userEmail = getActiveUserEmail_();
  if (!userEmail) {
    return { ok: false, appended: 0, error: 'Sign-in required: the ledger is only readable by the accessing domain account.' };
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(CONFIG.LOCK_TIMEOUT_MS)) {
    return { ok: false, appended: 0, locked: true, error: 'Another user is currently saving to the Google Sheet. Please retry in a few seconds.' };
  }

  try {
    const ss = getSpreadsheet_();
    const state = loadWorkspaceState();
    if (!state.initialized) {
      return {
        ok: false,
        appended: 0,
        corrupted: Boolean(state.corrupted),
        error: state.error || 'The workspace store has not been saved yet, so there is no ledger to reconcile.'
      };
    }

    const actual = ledgerRowCount_(ss);
    const expected = readLedgerExpectation_();
    const ledgerRecords = readSignOffLedgerRecords_(ss);
    const uncommittedRows = ledgerRecords.filter(function(row) {
      return Boolean(String(row.attemptId || '').trim()) && !String(row.committedAt || '').trim();
    });

    // A row that was written before a failed state write is not a decision the
    // workspace committed. Report it; never count it as a baseline or repair it
    // silently. This is checked even when the stored count matches, because a
    // failed marker write can leave the count misleadingly healthy.
    if (uncommittedRows.length > 0) {
      return {
        ok: true,
        appended: 0,
        revision: state.revision,
        inSync: false,
        uncommittedCount: uncommittedRows.length,
        uncommitted: uncommittedRows.map(function(row) {
          return {
            timestamp: row.timestamp,
            revision: row.revision,
            programId: row.programId,
            program: row.program,
            line: row.line,
            gate: row.gate,
            approver: row.approver,
            decision: row.decision,
            attemptId: row.attemptId
          };
        }),
        reason:
          uncommittedRows.length + ' SignOffLog decision row(s) belong to a save attempt whose state write did not commit. ' +
          'The ledger was left untouched for review; retry the failed save or remove the row after checking it.'
      };
    }

    if (actual === expected) {
      return { ok: true, appended: 0, revision: state.revision, inSync: true };
    }

    const historySheet = ss.getSheetByName(CONFIG.STATE_HISTORY_SHEET);
    const snapshots = historySheet && historySheet.getLastRow() >= 2
      ? historySnapshots_(historySheet.getRange(2, 1, historySheet.getLastRow() - 1, 7).getValues())
          .filter(function(snapshot) { return snapshot.revision < state.revision; })
      : [];

    // Nothing to replay against: the tab disagrees with the counter, but the state
    // that would say what is missing is gone. Report it instead of inventing rows.
    if (snapshots.length === 0) {
      return {
        ok: true,
        appended: 0,
        revision: state.revision,
        inSync: false,
        reason: 'No archived revision to compare against, so the ledger was left as it is.'
      };
    }

    snapshots.push({
      revision: state.revision,
      savedAt: String(state.lastSavedAt || ''),
      savedBy: String(state.lastSavedBy || ''),
      data: state.data
    });

    const rows = missingSignOffLedgerRows_(snapshots, ledgerRecords);
    if (rows.length === 0) {
      // The gap was not a missing decision (a hand-added row, or an append that
      // was written and then cleared). Re-baseline so the check stays cheap.
      markLedgerExpectation_(actual);
      return { ok: true, appended: 0, revision: state.revision, inSync: true, rebaselined: true };
    }

    const appended = appendSignOffLedgerOnce_(ss, rows);
    markLedgerExpectation_(actual + appended);

    try {
      getOrCreateSheet_(ss, CONFIG.AUDIT_SHEET).appendRow(safeSheetRow_([
        new Date().toISOString(),
        userEmail,
        state.revision,
        'SIGN_OFF_LEDGER_RECONCILED',
        appended + ' gate decision(s) restored to SignOffLog from the archived revisions',
        getExecutorEmail_()
      ]));
    } catch (err) {
      console.error('AuditLog could not record the ledger reconciliation: ' + errorMessage_(err));
    }

    return { ok: true, appended: appended, revision: state.revision, inSync: true };
  } catch (err) {
    return { ok: false, appended: 0, error: errorMessage_(err) };
  } finally {
    lock.releaseLock();
  }
}

function errorMessage_(err) {
  if (err && err.message) return String(err.message);
  return String(err || 'unknown error');
}

/**
 * Copies the state rows that are about to be overwritten into
 * `_FFM_STATE_HISTORY`, so a save can be undone. Only the newest
 * CONFIG.HISTORY_LIMIT revisions are kept.
 */
function archiveStateRevision_(ss, revision, rows) {
  const sheet = getOrCreateSheet_(ss, CONFIG.STATE_HISTORY_SHEET);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, 7).setValues([['SliceKey', 'Revision', 'ChunkIndex', 'ChunkCount', 'SavedAt', 'PayloadChunk', 'SavedBy']]);
    sheet.getRange(1, 1, 1, 7).setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }

  let savedBy = '';
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) === '__META__' && Number(rows[i][1]) === 0) {
      try {
        savedBy = String(JSON.parse(String(rows[i][4] || '{}')).lastSavedBy || '');
      } catch (e) {}
      break;
    }
  }

  const out = rows.map(function(row) {
    return [
      String(row[0] || ''), revision, Number(row[1]) || 0, Number(row[2]) || 0,
      String(row[3] || ''), String(row[4] || ''), savedBy
    ];
  });
  if (out.length === 0) return;
  // setValues fails on a range past the grid end, and the history tab can run
  // out of rows, so grow it to hold the block first.
  const startRow = sheet.getLastRow() + 1;
  const maxRows = sheet.getMaxRows();
  const neededRows = startRow + out.length - 1;
  if (neededRows > maxRows) {
    sheet.insertRowsAfter(maxRows, neededRows - maxRows);
  }
  sheet.getRange(startRow, 1, out.length, 7).setValues(out);
  pruneStateHistory_(sheet, CONFIG.HISTORY_LIMIT);
}

/**
 * Revision keys to delete when more than `keep` are stored. Snapshots are
 * archived oldest first, so only the oldest block(s) are ever dropped.
 */
function historyRevisionsToDrop_(order, keep) {
  const list = Array.isArray(order) ? order : [];
  const excess = list.length - Math.max(1, Number(keep) || 1);
  return excess > 0 ? list.slice(0, excess) : [];
}

function pruneStateHistory_(sheet, keep) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const count = lastRow - 1;
  const revisions = sheet.getRange(2, 2, count, 1).getValues();
  const order = [];
  revisions.forEach(function(cell) {
    const key = String(cell[0] || '');
    if (key && order.indexOf(key) === -1) order.push(key);
  });
  const drop = historyRevisionsToDrop_(order, keep);
  if (drop.length === 0) return;
  const dropSet = {};
  drop.forEach(function(key) { dropSet[String(key)] = true; });
  // Delete by revision set (bottom-up so row indices stay valid), rather than
  // assuming the dropped rows form an oldest-first prefix.
  for (let i = count - 1; i >= 0; i--) {
    if (dropSet[String(revisions[i][0] || '')]) {
      sheet.deleteRow(i + 2);
    }
  }
}

/**
 * Revision list for the History panel: the live revision plus the archived ones,
 * newest first. Reads only the small metadata columns, never the payloads.
 */
function listStateRevisions() {
  try {
  const current = loadWorkspaceState();
  const sheet = getSpreadsheet_().getSheetByName(CONFIG.STATE_HISTORY_SHEET);
  const revisions = [];
  if (sheet && sheet.getLastRow() >= 2) {
    const count = sheet.getLastRow() - 1;
    const keys = sheet.getRange(2, 2, count, 1).getValues();
    const times = sheet.getRange(2, 5, count, 1).getValues();
    const bys = sheet.getRange(2, 7, count, 1).getValues();
    for (let i = 0; i < count; i++) {
      const revision = Number(keys[i][0]) || 0;
      if (!revision || revisions.some(function(r) { return r.revision === revision; })) continue;
      revisions.push({
        revision: revision,
        lastSavedAt: times[i][0] ? String(times[i][0]) : null,
        lastSavedBy: bys[i][0] ? String(bys[i][0]) : null
      });
    }
  }
  return {
    ok: true,
    limit: CONFIG.HISTORY_LIMIT,
    current: current.initialized
      ? { revision: current.revision, lastSavedAt: current.lastSavedAt, lastSavedBy: current.lastSavedBy }
      : null,
    revisions: revisions.sort(function(a, b) { return b.revision - a.revision; })
  };
  } catch (err) {
    return {
      ok: false,
      error: (err && err.message) ? err.message : String(err || 'the revision list could not be read'),
      limit: CONFIG.HISTORY_LIMIT,
      current: null,
      revisions: []
    };
  }
}

/**
 * One archived revision, reassembled exactly like the live store. Read-only:
 * restoring is a normal save of this payload, so it becomes a new revision and
 * the state it replaces stays in history.
 */
function loadStateRevision(revision) {
  try {
  const target = Number(revision);
  if (!target) return { ok: false, error: 'No revision number was supplied.' };
  const sheet = getSpreadsheet_().getSheetByName(CONFIG.STATE_HISTORY_SHEET);
  if (!sheet || sheet.getLastRow() < 2) {
    return { ok: false, error: 'No archived revisions yet.' };
  }

  const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 7).getValues();
  const grouped = {};
  let savedAt = null;
  let savedBy = null;
  values.forEach(function(row) {
    if (Number(row[1]) !== target) return;
    const key = String(row[0] || '').trim();
    if (!key) return;
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push({ idx: Number(row[2]) || 0, count: Number(row[3]) || 0, text: String(row[5] || '') });
    if (!savedAt && row[4]) savedAt = String(row[4]);
    if (!savedBy && row[6]) savedBy = String(row[6]);
  });

  const data = {};
  let corrupted = false;
  PERSISTED_SLICES.forEach(function(slice) {
    const result = parseChunkGroup_(grouped[slice]);
    if (result.ok) data[slice] = result.value;
    else if (!result.missing) corrupted = true;
  });

  if (Object.keys(data).length === 0) {
    return { ok: false, error: 'Revision ' + target + ' is no longer in the history.' };
  }
  if (corrupted) {
    return { ok: false, error: 'Revision ' + target + ' is stored incompletely and was not loaded.' };
  }
  return { ok: true, revision: target, lastSavedAt: savedAt, lastSavedBy: savedBy, data: data };
  } catch (err) {
    return { ok: false, error: (err && err.message) ? err.message : String(err || 'the revision could not be read') };
  }
}

/**
 * A short, readable name for one record in the change history. Falls back to
 * the record id so no entry is listed without a label.
 */
function recordHistoryLabel_(slice, record) {
  if (!record || typeof record !== 'object') return '';
  const text = function(value) {
    if (value === undefined || value === null) return '';
    return String(value).trim();
  };
  const first = function(keys) {
    for (let i = 0; i < keys.length; i++) {
      const value = text(record[keys[i]]);
      if (value) return value;
    }
    return '';
  };
  const parts = [];
  if (slice === 'projects') {
    parts.push(first(['model', 'name', 'id']), text(record.phase));
  } else if (slice === 'tasks') {
    parts.push(first(['title', 'name', 'id']));
  } else if (slice === 'products') {
    parts.push(first(['model', 'name', 'id']));
  } else if (slice === 'masterProcesses') {
    parts.push(first(['name', 'id']));
  } else if (slice === 'masterDefectModes') {
    parts.push(first(['name', 'id']));
  } else if (slice === 'masterSpecs') {
    parts.push(first(['name', 'code', 'id']));
  } else if (slice === 'productionRecords') {
    parts.push(first(['model', 'id']), [text(record.config), text(record.side)].filter(Boolean).join(' '));
  } else if (slice === 'cpkRecords') {
    parts.push(first(['model', 'id']), text(record.date));
  } else if (slice === 'costProjects') {
    parts.push(first(['title', 'name', 'id']));
  } else if (slice === 'customerFeedback') {
    parts.push(first(['model', 'id']), first(['issueItem', 'title']));
  } else if (slice === 'internalFaca') {
    parts.push(first(['facaId', 'id']), first(['model']), first(['failure', 'issueItem', 'title']));
  } else {
    parts.push(first(['name', 'title', 'model', 'id']));
  }
  const label = parts.filter(Boolean).join(' · ') || first(['id']);
  return label.slice(0, 160);
}

/** Deterministic JSON so a key-order change alone is not saved as an edit. */
function recordHistoryStableJson_(value) {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return '[' + value.map(recordHistoryStableJson_).join(',') + ']';
  }
  const keys = Object.keys(value).sort();
  return '{' + keys.map(function(key) {
    return JSON.stringify(key) + ':' + recordHistoryStableJson_(value[key]);
  }).join(',') + '}';
}

/** Stable key for one Cpk reading: a reading is one model · phase · side · config · spec · date cell. */
function cpkReadingKey_(record) {
  const part = function(value) {
    return String(value === null || value === undefined ? '' : value);
  };
  return [
    record && record.model,
    record && record.phase,
    record && record.side,
    record && record.config,
    record && record.specId,
    record && record.date
  ].map(part).join('\u0000');
}

/** Current Cpk readings from the state store, or [] when the store or slice is missing. */
function currentCpkRecords_() {
  try {
    const sheet = getSpreadsheet_().getSheetByName(CONFIG.STATE_SHEET);
    if (!sheet || sheet.getLastRow() < 2) return [];
    const rows = sheet.getRange(1, 1, sheet.getLastRow(), 5).getValues();
    const records = previousSlice_(rows, 'cpkRecords');
    return Array.isArray(records) ? records : [];
  } catch (err) {
    return [];
  }
}

/** The current Cpk reading that names the same reading cell as an old copy. */
function currentCpkRecordFor_(record, currentRecords) {
  if (!record || !Array.isArray(currentRecords) || currentRecords.length === 0) return null;
  const key = cpkReadingKey_(record);
  for (let i = 0; i < currentRecords.length; i++) {
    const current = currentRecords[i];
    if (!current || !String(current.id === undefined || current.id === null ? '' : current.id).trim()) continue;
    if (cpkReadingKey_(current) === key) return current;
  }
  return null;
}

/** Parses the payload chunks of the requested history entries only. */
function recordHistoryPayloads_(sheet, wanted) {
  const payloads = {};
  const ids = Object.keys(wanted || {});
  if (!sheet || ids.length === 0) return payloads;
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return payloads;
  const rows = sheet.getRange(2, 1, lastRow - 1, 12).getValues();
  const chunks = {};
  rows.forEach(function(row) {
    const id = String(row[0] || '').trim();
    if (!wanted[id]) return;
    if (!chunks[id]) chunks[id] = [];
    chunks[id].push({
      idx: Number(row[9]) || 0,
      count: Number(row[10]) || 0,
      text: String(row[11] || '')
    });
  });
  ids.forEach(function(id) {
    const parsed = parseChunkGroup_(chunks[id]);
    if (parsed.ok && parsed.value && typeof parsed.value === 'object') payloads[id] = parsed.value;
  });
  return payloads;
}

/** Top-level field names that differ between the old and the new record. */
function recordHistoryChangedFields_(before, after) {
  const left = before && typeof before === 'object' ? before : {};
  const right = after && typeof after === 'object' ? after : {};
  const seen = {};
  const changed = [];
  [left, right].forEach(function(obj) {
    Object.keys(obj).forEach(function(key) {
      if (seen[key]) return;
      seen[key] = true;
      if (recordHistoryStableJson_(left[key]) !== recordHistoryStableJson_(right[key])) {
        changed.push(key);
      }
    });
  });
  return changed.slice(0, 40).join(', ').slice(0, 500);
}

/**
 * Old copies for the records this save changes or deletes. A new record has no
 * old copy to keep; an unchanged record writes nothing.
 */
function recordHistoryEntries_(previousSlices, nextPayload, meta) {
  const entries = [];
  const previous = previousSlices && typeof previousSlices === 'object' ? previousSlices : {};
  const next = nextPayload && typeof nextPayload === 'object' ? nextPayload : {};
  const revision = Number(meta && meta.revision) || 0;
  const savedAt = String((meta && meta.savedAt) || '');
  const savedBy = String((meta && meta.savedBy) || '');
  RECORD_HISTORY_SLICES.forEach(function(slice) {
    const before = Array.isArray(previous[slice]) ? previous[slice] : null;
    if (!before || before.length === 0) return;
    // One id can name several saved copies: older Cpk uploads reused an id
    // across dates. Pair each copy separately; keeping one record per id
    // compared a copy with a different copy that shared its id and wrote a
    // false "updated" copy on every save.
    const afterById = {};
    const afterItems = [];
    (Array.isArray(next[slice]) ? next[slice] : []).forEach(function(record) {
      if (!record || typeof record !== 'object') return;
      const id = record.id === undefined || record.id === null ? '' : String(record.id);
      if (!id) return;
      const after = { record: record, json: JSON.stringify(record), used: false };
      if (!afterById[id]) afterById[id] = [];
      afterById[id].push(after);
      afterItems.push(after);
    });
    const beforeItems = [];
    before.forEach(function(record) {
      if (!record || typeof record !== 'object') return;
      const id = record.id === undefined || record.id === null ? '' : String(record.id);
      if (!id) return;
      beforeItems.push({ id: id, record: record, json: JSON.stringify(record) });
    });
    const takeAfter = function(item, exact) {
      const queue = afterById[item.id] || [];
      for (let i = 0; i < queue.length; i++) {
        if (queue[i].used) continue;
        // The fast compare covers the normal unchanged record; the stable
        // compare only runs when the raw JSON differs, so key order alone is
        // not an edit.
        if (exact && queue[i].json !== item.json &&
            recordHistoryStableJson_(queue[i].record) !== recordHistoryStableJson_(item.record)) continue;
        queue[i].used = true;
        return queue[i].record;
      }
      return null;
    };
    // A renamed Cpk copy keeps its reading key while its id changes, so pair it
    // with the same reading before falling back to the shared id queue.
    const takeAfterCpkKey = function(item) {
      if (slice !== 'cpkRecords') return null;
      const key = cpkReadingKey_(item.record);
      for (let i = 0; i < afterItems.length; i++) {
        const candidate = afterItems[i];
        if (candidate.used) continue;
        if (cpkReadingKey_(candidate.record) !== key) continue;
        candidate.used = true;
        return candidate.record;
      }
      return null;
    };
    // Unchanged copies match first, so a changed key order or a reordered list
    // is not an edit. Remaining copies pair in list order; no partner = deleted.
    const unmatched = [];
    beforeItems.forEach(function(item) {
      if (!takeAfter(item, true)) unmatched.push(item);
    });
    unmatched.forEach(function(item) {
      let after = slice === 'cpkRecords' ? takeAfterCpkKey(item) : null;
      if (!after) after = takeAfter(item, false);
      const hasAfter = Boolean(after);
      let changedFields = '';
      if (hasAfter) {
        const afterId = after.id === undefined || after.id === null ? '' : String(after.id);
        const renamed = slice === 'cpkRecords' && afterId !== item.id;
        const comparable = renamed ? Object.assign({}, after, { id: item.record.id }) : after;
        changedFields = recordHistoryChangedFields_(item.record, comparable);
        // A pure id rename changes no reading value, so it is not a reading edit.
        if (renamed && !changedFields) return;
      }
      const entryRecordId = hasAfter && after.id !== undefined && after.id !== null && String(after.id) !== ''
        ? String(after.id)
        : item.id;
      entries.push({
        historyId: 'RH-' + revision + '-' + slice + '-' + entryRecordId,
        revision: revision,
        slice: slice,
        recordId: entryRecordId,
        label: recordHistoryLabel_(slice, item.record),
        action: hasAfter ? 'updated' : 'deleted',
        changedFields: hasAfter ? changedFields : '',
        savedAt: savedAt,
        savedBy: savedBy,
        payloadJson: item.json
      });
    });
  });
  return entries;
}

/** One sheet row per chunk, like the state store, to stay under the cell limit. */
function recordHistoryRows_(entries) {
  const rows = [];
  (entries || []).forEach(function(entry) {
    const json = String(entry.payloadJson || '');
    const chunkCount = Math.max(1, Math.ceil(json.length / CONFIG.CHUNK_SIZE));
    for (let c = 0; c < chunkCount; c++) {
      rows.push([
        entry.historyId,
        entry.revision,
        entry.slice,
        entry.recordId,
        safeSheetText_(String(entry.label || '')),
        entry.action,
        String(entry.changedFields || ''),
        entry.savedAt || '',
        entry.savedBy || '',
        c,
        chunkCount,
        json.substring(c * CONFIG.CHUNK_SIZE, (c + 1) * CONFIG.CHUNK_SIZE)
      ]);
    }
  });
  return rows;
}

/**
 * Drops the oldest entries above the per-record and total limits. Rows of one
 * entry are appended together, so a dropped entry is deleted as row ranges.
 */
function pruneRecordHistory_(sheet, keepPerRecord, maxEntries) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const count = lastRow - 1;
  const values = sheet.getRange(2, 1, count, 4).getValues();
  const entries = [];
  values.forEach(function(row, index) {
    const historyId = String(row[0] || '');
    if (!historyId) return;
    const rowNumber = index + 2;
    const last = entries[entries.length - 1];
    if (last && last.historyId === historyId) {
      last.endRow = rowNumber;
      return;
    }
    entries.push({
      historyId: historyId,
      slice: String(row[2] || ''),
      recordId: String(row[3] || ''),
      startRow: rowNumber,
      endRow: rowNumber
    });
  });
  if (entries.length === 0) return;
  const keep = Math.max(1, Number(keepPerRecord) || 1);
  const max = Math.max(1, Number(maxEntries) || 1);
  const dropped = {};
  const perRecord = {};
  for (let i = entries.length - 1; i >= 0; i--) {
    const key = entries[i].slice + '\u0000' + entries[i].recordId;
    perRecord[key] = (perRecord[key] || 0) + 1;
    if (perRecord[key] > keep) dropped[entries[i].historyId] = true;
  }
  let kept = entries.filter(function(entry) { return !dropped[entry.historyId]; }).length;
  for (let i = 0; i < entries.length && kept > max; i++) {
    if (dropped[entries[i].historyId]) continue;
    dropped[entries[i].historyId] = true;
    kept -= 1;
  }
  let i = entries.length - 1;
  while (i >= 0) {
    if (!dropped[entries[i].historyId]) { i -= 1; continue; }
    let start = entries[i].startRow;
    let end = entries[i].endRow;
    while (i > 0 && dropped[entries[i - 1].historyId] && entries[i - 1].endRow === start - 1) {
      i -= 1;
      start = entries[i].startRow;
    }
    const rowCount = end - start + 1;
    if (typeof sheet.deleteRows === 'function') {
      sheet.deleteRows(start, rowCount);
    } else {
      for (let r = end; r >= start; r--) sheet.deleteRow(r);
    }
    i -= 1;
  }
}

/** Writes the old copies, then trims the tab to its limits. */
function appendRecordHistory_(ss, entries) {
  if (!entries || entries.length === 0) return 0;
  const sheet = getOrCreateSheet_(ss, CONFIG.RECORD_HISTORY_SHEET);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, RECORD_HISTORY_HEADERS.length).setValues([RECORD_HISTORY_HEADERS]);
    sheet.getRange(1, 1, 1, RECORD_HISTORY_HEADERS.length).setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  // A failed save can leave an entry whose revision the next attempt reuses, so
  // make every HistoryID unique before writing. Two copies never share a key.
  const used = {};
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const existing = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    existing.forEach(function(row) {
      const key = String(row[0] || '');
      if (key) used[key] = true;
    });
  }
  const unique = [];
  entries.forEach(function(entry) {
    const base = String(entry.historyId || '');
    if (!base) return;
    let historyId = base;
    let suffix = 2;
    while (used[historyId]) {
      historyId = base + '-' + suffix;
      suffix += 1;
    }
    used[historyId] = true;
    const copy = {};
    Object.keys(entry).forEach(function(key) { copy[key] = entry[key]; });
    copy.historyId = historyId;
    unique.push(copy);
  });
  const rows = recordHistoryRows_(unique);
  if (rows.length === 0) return 0;
  // Grow the tab when it is full so the append does not throw.
  const historyStartRow = sheet.getLastRow() + 1;
  const historyMaxRows = sheet.getMaxRows();
  if (historyStartRow + rows.length - 1 > historyMaxRows) {
    sheet.insertRowsAfter(historyMaxRows, historyStartRow + rows.length - 1 - historyMaxRows);
  }
  sheet.getRange(historyStartRow, 1, rows.length, RECORD_HISTORY_HEADERS.length).setValues(rows);
  try {
    pruneRecordHistory_(sheet, CONFIG.RECORD_HISTORY_KEEP_PER_RECORD, CONFIG.RECORD_HISTORY_MAX_ENTRIES);
  } catch (err) {
    console.error('Record history prune failed: ' + errorMessage_(err));
  }
  return unique.length;
}

/** Reads the metadata columns of one entry row; shared by list and load. */
function recordHistoryMeta_(row, historyId) {
  return {
    historyId: String(historyId || '').trim(),
    revision: Number(row[1]) || 0,
    slice: String(row[2] || '').trim(),
    recordId: String(row[3] || ''),
    label: String(row[4] || '').replace(/^'(?=[=+\-@\t\r])/, ''),
    action: String(row[5] || ''),
    changedFields: String(row[6] || '').split(',').map(function(part) { return part.trim(); }).filter(Boolean),
    savedAt: String(row[7] || ''),
    savedBy: String(row[8] || '')
  };
}

/**
 * History entries for the Change history panel, newest first. Reads only the
 * metadata columns, never the record payload chunks. Filters: slice, recordId.
 */
function listRecordHistory(filters) {
  try {
    const options = filters && typeof filters === 'object' ? filters : {};
    const sliceFilter = String(options.slice || '').trim();
    const recordIdFilter = options.recordId === undefined || options.recordId === null ? '' : String(options.recordId);
    const rawLimit = Number(options.limit);
    const limit = Math.min(Math.max(Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : CONFIG.RECORD_HISTORY_LIST_LIMIT, 1), 2000);
    const ss = getSpreadsheet_();
    let isOwner = false;
    try {
      isOwner = isSpreadsheetOwner_(ss, getActiveUserEmail_());
    } catch (err) {}
    const sheet = ss.getSheetByName(CONFIG.RECORD_HISTORY_SHEET);
    const result = {
      ok: true,
      isOwner: isOwner,
      keepPerRecord: CONFIG.RECORD_HISTORY_KEEP_PER_RECORD,
      maxEntries: CONFIG.RECORD_HISTORY_MAX_ENTRIES,
      stats: { entries: 0, rows: 0 },
      entries: []
    };
    if (!sheet || sheet.getLastRow() < 2) return result;
    const count = sheet.getLastRow() - 1;
    const values = sheet.getRange(2, 1, count, 9).getValues();
    const seen = {};
    const metas = [];
    values.forEach(function(row, index) {
      const meta = recordHistoryMeta_(row, row[0]);
      if (!meta.historyId || seen[meta.historyId]) return;
      seen[meta.historyId] = true;
      meta.order = index;
      metas.push(meta);
    });
    // Old Cpk copies can carry the shared id that was renamed for this reading.
    // Match their old copy key to the current Cpk reading so they list under the
    // renamed id and compare with that reading.
    if (metas.some(function(meta) { return meta.slice === 'cpkRecords'; })) {
      const currentCpk = currentCpkRecords_();
      const currentIds = currentCpk
        .map(function(record) {
          return record && record.id !== undefined && record.id !== null ? String(record.id).trim() : '';
        })
        .filter(Boolean);
      const wanted = {};
      metas.forEach(function(meta) {
        if (meta.slice !== 'cpkRecords' || !meta.recordId) return;
        if (currentIds.some(function(id) { return id.indexOf(meta.recordId + '-') === 0; })) {
          wanted[meta.historyId] = true;
        }
      });
      if (Object.keys(wanted).length > 0) {
        const payloads = recordHistoryPayloads_(sheet, wanted);
        metas.forEach(function(meta) {
          if (!wanted[meta.historyId]) return;
          const match = currentCpkRecordFor_(payloads[meta.historyId], currentCpk);
          if (match) meta.recordId = String(match.id).trim();
        });
      }
    }
    const entries = [];
    metas.forEach(function(meta) {
      if (sliceFilter && sliceFilter !== 'ALL' && meta.slice !== sliceFilter) return;
      if (recordIdFilter && meta.recordId !== recordIdFilter) return;
      entries.push(meta);
    });
    result.stats = { entries: Object.keys(seen).length, rows: count };
    entries.sort(function(a, b) { return (b.revision - a.revision) || (b.order - a.order); });
    result.entries = entries.slice(0, limit).map(function(entry) {
      return {
        historyId: entry.historyId,
        revision: entry.revision,
        slice: entry.slice,
        recordId: entry.recordId,
        label: entry.label,
        action: entry.action,
        changedFields: entry.changedFields,
        savedAt: entry.savedAt,
        savedBy: entry.savedBy
      };
    });
    return result;
  } catch (err) {
    return {
      ok: false,
      error: (err && err.message) ? err.message : String(err || 'the change history could not be read'),
      isOwner: false,
      keepPerRecord: CONFIG.RECORD_HISTORY_KEEP_PER_RECORD,
      maxEntries: CONFIG.RECORD_HISTORY_MAX_ENTRIES,
      stats: { entries: 0, rows: 0 },
      entries: []
    };
  }
}

/** One old record copy, reassembled from its chunks. Read-only: restore is a normal save. */
function loadRecordHistoryEntry(historyId) {
  try {
    const id = String(historyId || '').trim();
    if (!id) return { ok: false, error: 'No history entry was supplied.' };
    const sheet = getSpreadsheet_().getSheetByName(CONFIG.RECORD_HISTORY_SHEET);
    if (!sheet || sheet.getLastRow() < 2) {
      return { ok: false, error: 'This history copy is no longer available.' };
    }
    const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 12).getValues();
    let entry = null;
    const chunks = [];
    values.forEach(function(row) {
      if (String(row[0] || '').trim() !== id) return;
      if (!entry) entry = recordHistoryMeta_(row, id);
      chunks.push({ idx: Number(row[9]) || 0, count: Number(row[10]) || 0, text: String(row[11] || '') });
    });
    if (!entry) return { ok: false, error: 'This history copy is no longer available.' };
    const parsed = parseChunkGroup_(chunks);
    if (!parsed.ok) {
      return { ok: false, error: 'This history copy is stored incompletely and was not loaded.' };
    }
    if (!parsed.value || typeof parsed.value !== 'object') {
      return { ok: false, error: 'This history copy is not a valid record.' };
    }
    if (entry.slice === 'cpkRecords') {
      const match = currentCpkRecordFor_(parsed.value, currentCpkRecords_());
      if (match) {
        entry.recordId = String(match.id).trim();
        parsed.value = Object.assign({}, parsed.value, { id: entry.recordId });
      }
    }
    return { ok: true, entry: entry, record: parsed.value };
  } catch (err) {
    return { ok: false, error: (err && err.message) ? err.message : String(err || 'the history copy could not be read') };
  }
}

/**
 * Owner-only cleanup: clears every saved record copy and keeps the header row
 * with its freeze and formatting. It clears contents instead of deleting rows
 * because Google Sheets refuses to delete every non-frozen row. Takes the
 * script lock so a save cannot append during the clear, and counts the copies
 * before clearing them for the toast.
 */
function clearRecordHistory() {
  try {
    const ss = getSpreadsheet_();
    if (!isSpreadsheetOwner_(ss, getActiveUserEmail_())) {
      return {
        ok: false,
        error: 'Only the spreadsheet owner can clear the change history.',
        stats: { entries: 0, rows: 0 }
      };
    }
    const sheet = ss.getSheetByName(CONFIG.RECORD_HISTORY_SHEET);
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(CONFIG.LOCK_TIMEOUT_MS)) {
      return {
        ok: false,
        error: 'Another user is currently saving to the Google Sheet. Please retry in a few seconds.'
      };
    }
    try {
      if (!sheet || sheet.getLastRow() < 2) {
        return { ok: true, removedEntries: 0, stats: { entries: 0, rows: 0 } };
      }
      const count = sheet.getLastRow() - 1;
      const values = sheet.getRange(2, 1, count, 1).getValues();
      const seen = {};
      values.forEach(function(row) {
        const id = String(row[0] || '').trim();
        if (id) seen[id] = true;
      });
      const removedEntries = Object.keys(seen).length;
      sheet.getRange(2, 1, count, RECORD_HISTORY_HEADERS.length).clearContent();
      return { ok: true, removedEntries: removedEntries, stats: { entries: 0, rows: 0 } };
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return {
      ok: false,
      error: (err && err.message) ? err.message : String(err || 'the change history could not be cleared')
    };
  }
}

/**
 * Rebuilds the human-readable mirror tabs from the authoritative
 * `_FFM_STATE_STORE` payload, never from a client payload. Takes the same
 * script lock as a save, so it is safe to run while others are editing.
 *
 * An unreadable store is reported like `loadWorkspaceState` reports it
 * (`corrupted`, `error`), so callers can share one message helper.
 */
function refreshMirrorSheets() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(CONFIG.LOCK_TIMEOUT_MS)) {
    throw new Error('Another user is currently saving to the Google Sheet. Please retry in a few seconds.');
  }
  try {
    // syncMirrorSheets_ creates the tabs it writes, so ensureAllTabs_ is not needed here.
    const state = loadWorkspaceState();
    if (!state.initialized) {
      return { ok: false, corrupted: Boolean(state.corrupted), error: state.error || null };
    }
    syncMirrorSheets_(getSpreadsheet_(), state.data);
    const refreshedAt = new Date().toISOString();
    markMirrorsRefreshed_(state.revision, refreshedAt);
    return { ok: true, revision: state.revision, refreshedAt: refreshedAt };
  } finally {
    lock.releaseLock();
  }
}

/** Freshness stamp written by markMirrorsRefreshed_ and read by the menu. */
function readMirrorStatus_() {
  const props = PropertiesService.getScriptProperties();
  return {
    revision: Number(props.getProperty(CONFIG.MIRROR_REVISION_PROP)) || 0,
    refreshedAt: props.getProperty(CONFIG.MIRROR_REFRESHED_PROP) || null
  };
}

/** Honest wording: an unreadable store is not the same as an empty one. */
function describeUninitializedStore_(state) {
  if (state && state.corrupted) {
    return 'The workspace store could not be read: ' +
      (state.error || 'its stored chunks are incomplete or invalid') +
      '\n\nNothing was rebuilt. Restore the store before refreshing the reporting tabs.';
  }
  return 'The workspace store is empty: no workspace has been saved to the Sheet yet, so there is nothing to rebuild.';
}

function refreshMirrorSheetsFromMenu_() {
  const ui = SpreadsheetApp.getUi();
  try {
    const state = loadWorkspaceState();
    if (!state.initialized) {
      ui.alert('Mirror Tabs', describeUninitializedStore_(state), ui.ButtonSet.OK);
      return;
    }

    const status = readMirrorStatus_();
    const freshness = status.refreshedAt && status.revision
      ? 'Reporting tabs were last rebuilt from Rev #' + status.revision + ' at ' + status.refreshedAt + '.'
      : 'The reporting tabs have never been rebuilt from the store.';
    const prompt = freshness + '\nThe store is at Rev #' + state.revision + '.\n\nRebuild the reporting tabs now?';

    if (ui.alert('Mirror Tabs', prompt, ui.ButtonSet.YES_NO) !== ui.Button.YES) {
      return;
    }

    const res = refreshMirrorSheets();
    // !ok here means the store stopped being readable between prompt and rebuild.
    ui.alert('Mirror Tabs', res.ok
      ? 'Reporting tabs rebuilt from stored state (Rev #' + res.revision + ') at ' + res.refreshedAt + '.'
      : describeUninitializedStore_(res), ui.ButtonSet.OK);
  } catch (err) {
    ui.alert('Mirror Tabs', 'Refresh failed: ' + (err && err.message ? err.message : err), ui.ButtonSet.OK);
  }
}

function markMirrorsRefreshed_(revision, refreshedAt) {
  try {
    PropertiesService.getScriptProperties().setProperties({
      [CONFIG.MIRROR_REVISION_PROP]: String(revision),
      [CONFIG.MIRROR_REFRESHED_PROP]: String(refreshedAt)
    });
  } catch (e) {}
}

/**
 * Writes clean, filterable tabular snapshots to human-readable tabs
 */
function syncMirrorSheets_(ss, payload) {
  const startedAt = Date.now();
  const TIME_BUDGET_MS = 5 * 60 * 1000; // stay under the 6-min GAS execution limit
  const ROW_BATCH = 2000;
  const checkBudget = function() {
    if (Date.now() - startedAt > TIME_BUDGET_MS) {
      throw new Error('Mirror refresh aborted: it was taking too long. Try again, or refresh one tab at a time.');
    }
  };
  const writeTable = function(tabName, headers, dataRows) {
    checkBudget();
    const sh = getOrCreateSheet_(ss, tabName);
    sh.clearContents();
    // Row 1 is a permanent warning: these tabs are derived reports, not inputs.
    sh.getRange(1, 1).setValue(MIRROR_WARNING_TEXT);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#fef3c7').setFontColor('#92400e');
    sh.getRange(2, 1, 1, headers.length).setValues([headers]);
    sh.getRange(2, 1, 1, headers.length).setFontWeight('bold').setBackground('#1e293b').setFontColor('#ffffff');
    sh.setFrozenRows(2);
    if (dataRows.length === 0) return;
    const safeRows = dataRows.map(safeSheetRow_);
    // Write in batches so a single huge setValues call cannot blow past limits.
    let offset = 0;
    while (offset < safeRows.length) {
      checkBudget();
      const chunk = safeRows.slice(offset, offset + ROW_BATCH);
      sh.getRange(offset + 3, 1, chunk.length, headers.length).setValues(chunk);
      offset += chunk.length;
    }
  };

  if (Array.isArray(payload.projects)) {
    const rows = payload.projects.map(function(p) {
      return [
        p.id || '', p.family || '', p.model || '', p.phase || '', p.side || '',
        p.status || '', p.currentGateId || '', p.leader || '',
        p.pm || '', p.owner || '', (p.buildMatrix || []).length
      ];
    });
    writeTable('Projects', ['ID', 'Family', 'Model', 'Phase', 'Side', 'Status', 'CurrentGate', 'Leader', 'Manager', 'PE', 'ConfigLines'], rows);
  }

  if (Array.isArray(payload.tasks)) {
    const rows = payload.tasks.map(function(t) {
      return [
        t.id || '', t.projectId || '', t.gateId || '', t.processStep || '', t.category || '',
        t.title || '', t.owner || '', t.priority || '', t.status || '', t.dueDate || ''
      ];
    });
    writeTable('Tasks', ['ID', 'ProjectID', 'GateID', 'ProcessStep', 'Category', 'Title', 'Owner', 'Priority', 'Status', 'DueDate'], rows);
  }

  if (Array.isArray(payload.productionRecords)) {
    const rows = payload.productionRecords.map(function(r) {
      const defects = Array.isArray(r.defectItems) ? r.defectItems : [];
      const fallout = defects.length
        ? defects.reduce(function(s, d) { return s + (Number(d.falloutQty) || 0); }, 0)
        : (Number(r.fallout) || 0);
      const salvage = defects.length
        ? defects.reduce(function(s, d) {
            const f = Math.max(0, Number(d.falloutQty) || 0);
            return s + Math.min(f, Math.max(0, Number(d.salvageQty) || 0));
          }, 0)
        : Math.min(fallout, Number(r.salvage) || 0);
      const inp = Number(r.input) || 0;
      const fpy = inp > 0 ? (((inp - fallout) / inp) * 100).toFixed(2) + '%' : '';
      const fy = inp > 0 ? (((inp - fallout + salvage) / inp) * 100).toFixed(2) + '%' : '';
      // Planned and downtime hours are mirror-only columns: without them the tab
      // cannot be downloaded and re-imported, because UPH and efficiency divide
      // by the planned time and the import refuses a row that has none.
      const planned = Number(r.plannedTimeHr) || 0;
      const events = Array.isArray(r.downtimeEvents) ? r.downtimeEvents : [];
      const downtimeMin = events.length
        ? events.reduce(
            function(s, e) { return s + Math.max(0, Number(e && e.durationMin) || 0); },
            0
          )
        : Math.max(0, (Number(r.downtimeHr) || 0) * 60);
      const downtimeHr = (downtimeMin / 60).toFixed(2);
      const modes = [];
      defects.forEach(function(d) {
        const mode = String((d && d.mode) || '').trim();
        if (mode && modes.indexOf(mode) < 0) modes.push(mode);
      });
      const categories = [];
      const reasons = [];
      events.forEach(function(e) {
        const category = String((e && e.category) || '').trim();
        const reason = String((e && e.reason) || '').trim();
        if (category && categories.indexOf(category) < 0) categories.push(category);
        if (reason && reasons.indexOf(reason) < 0) reasons.push(reason);
      });
      const defectItems = defects.map(function(d) {
        return {
          mode: String((d && d.mode) || '').trim(),
          falloutQty: Math.max(0, Number(d && d.falloutQty) || 0),
          salvageQty: Math.max(0, Number(d && d.salvageQty) || 0)
        };
      });
      const downtimeEvents = events.map(function(e) {
        return {
          category: String((e && e.category) || '').trim(),
          reason: String((e && e.reason) || '').trim(),
          durationMin: Number(e && e.durationMin) || 0
        };
      });
      return [
        r.id || '', r.date || '', r.model || '', r.phase || '', r.side || '',
        r.config || '', r.station || '', inp, planned, fallout, salvage, downtimeHr, fpy, fy,
        r.createdBy || '', r.createdAt || '', r.updatedBy || '', r.updatedAt || '',
        modes.join('; '), categories.join('; '), reasons.join('; '),
        defectItems.length ? JSON.stringify(defectItems) : '',
        downtimeEvents.length ? JSON.stringify(downtimeEvents) : ''
      ];
    });
    writeTable(
      'ProductionRecords',
      ['ID', 'Date', 'Model', 'Phase', 'Side', 'Config', 'Station', 'InputQty', 'PlannedHr', 'Fallout', 'Salvage', 'DowntimeHr', 'FPY', 'FY', 'LoggedBy', 'LoggedAt', 'UpdatedBy', 'UpdatedAt', 'DefectMode', 'DowntimeCategory', 'DowntimeReason', 'DefectItems', 'DowntimeEvents'],
      rows
    );
  }

  if (Array.isArray(payload.masterSpecs)) {
    const rows = payload.masterSpecs.map(function(s) {
      const revisions = Array.isArray(s.revisions) ? s.revisions : [];
      return [
        s.id || '', s.code || '', s.name || '', s.unit || '',
        s.lsl ?? '', s.nominal ?? '', s.usl ?? '', s.category || '', s.model || '',
        s.effectiveFrom || '', revisions.length || 1
      ];
    });
    writeTable('MasterSpecs', ['ID', 'ParamCode', 'Parameter', 'Unit', 'LSL', 'Nominal', 'USL', 'Category', 'Model', 'LimitsEffectiveFrom', 'LimitRevisions'], rows);
  }

  if (Array.isArray(payload.holidays)) {
    const rows = payload.holidays.map(function(h) {
      return [h.id || '', h.date || '', h.name || '', h.type || 'holiday'];
    });
    writeTable('Holidays', ['ID', 'Date', 'Name', 'Type'], rows);
  }

  if (Array.isArray(payload.cpkRecords)) {
    const rows = payload.cpkRecords.map(function(c) {
      return [
        c.id || '', c.model || '', c.phase || '', c.side || '', c.config || '',
        c.specId || '', c.mean ?? '', c.stdDev ?? '', c.sampleSize ?? '', c.date || '',
        c.lsl ?? '', c.usl ?? '', c.cpkTarget ?? '', c.specRevisionId || ''
      ];
    });
    writeTable('CpkRecords', ['ID', 'Model', 'Phase', 'Side', 'Config', 'ParamCode', 'Mean', 'StdDev', 'SampleSize', 'MeasuredDate', 'LSL', 'USL', 'CpkTarget', 'SpecRevision'], rows);
  }

  if (Array.isArray(payload.costProjects)) {
    const rows = payload.costProjects.map(function(c) {
      return [
        c.id || '', c.title || '', c.category || '', c.model || '',
        c.feasibility || '', c.stage || '', c.hcReduction ?? 0,
        c.annualMaterialSavingThb ?? 0, c.quotedCostThb ?? 0, c.owner || '',
        // DueDate closes the loop with the sheet sync: a date typed in the app
        // survives the download to the mirror and the read back from it.
        c.dueDate || '',
        // GateDueDates keeps the per-stage due dates readable in the sheet; the
        // object itself stays keyed by stage name in the stored payload.
        c.stageDueDates && typeof c.stageDueDates === 'object'
          ? JSON.stringify(c.stageDueDates)
          : ''
      ];
    });
    writeTable('CostProjects', ['ID', 'Title', 'Category', 'Model', 'Feasibility', 'Stage', 'HCReduction', 'AnnualMatSavingTHB', 'QuotedCostTHB', 'Owner', 'DueDate', 'GateDueDates'], rows);
  }

  if (Array.isArray(payload.customerFeedback)) {
    const rows = payload.customerFeedback.map(function(f) {
      return [
        f.id || '', f.facaNo || '', f.feedbackDate || '', f.location || '',
        f.model || '', f.phase || '', f.issueCategory || '', f.issueItem || '',
        f.ngQty ?? 0, f.nmbStatus || '', f.customerStatus || '', f.owner || '',
        // Appended after the existing columns so a sheet formula that points at
        // Owner keeps pointing at Owner; the link mirrors what the app shows.
        f.driveLink || ''
      ];
    });
    writeTable('CustomerFeedback', ['ID', 'FACA#', 'Date', 'Location', 'Model', 'Phase', 'Category', 'IssueItem', 'NGQty', 'NMBStatus', 'CustomerStatus', 'Owner', 'DriveLink'], rows);
  }

  if (Array.isArray(payload.internalFaca)) {
    const rows = payload.internalFaca.map(function(f) {
      return [
        f.id || '', f.facaId || '', f.dateOpened || '', f.model || '', f.failure || '',
        f.severity || '', f.riskLevel || '', f.status || '', f.responsibility || '',
        f.dueDate || '', f.closedDate || '', f.driveLink || '',
        Array.isArray(f.sourceRecordIds) ? f.sourceRecordIds.join(' | ') : ''
      ];
    });
    writeTable('InternalFACA', ['ID', 'FACA#', 'Date', 'Model', 'Failure', 'Severity', 'Risk', 'Status', 'Owner', 'DueDate', 'ClosedDate', 'DriveLink', 'SourceRecords'], rows);
  }

  if (Array.isArray(payload.teamMembers)) {
    writeTable(TEAM_MASTER_TAB, TEAM_MASTER_HEADERS, teamAssignmentRows_(payload));
  }
}
