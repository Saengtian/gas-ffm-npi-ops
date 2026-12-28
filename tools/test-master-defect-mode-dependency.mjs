/**
 * Master defect mode and process dependency checks:
 * duplicate and station rules, moving a defect mode to another station without
 * renaming old-station rows, same-station rename, process rename carrying
 * defect mode stations, and process delete blocked with the dependent modes.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8').replace(/\r\n/g, '\n');
const app = readFileSync(join(ROOT, 'Part2_App.html'), 'utf8').replace(/\r\n/g, '\n');

function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found`);
  const end = source.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return source.slice(start, end + 2);
}

const limitsStart = source.indexOf('const DEFECT_PICTURE_LIMITS = {');
assert.ok(limitsStart !== -1, 'DEFECT_PICTURE_LIMITS not found');
const limitsEnd = source.indexOf('};', limitsStart) + 2;
const limitsSource = source.slice(limitsStart, limitsEnd);

const helpers = new Function(`
  const INITIAL_DEFECT_MODES = [];
  const INITIAL_MASTER_PROCESSES = [];
  ${limitsSource}
  ${extractFunction('masterProcessId')}
  ${extractFunction('normalizeMasterProcesses')}
  ${extractFunction('masterDefectModeId')}
  ${extractFunction('trimDefectPictureWorkspace')}
  ${extractFunction('normalizeMasterDefectModes')}
  ${extractFunction('defectPictureBytesTotal')}
  ${extractFunction('defectPictureWorkspaceError')}
  ${extractFunction('defectModeValidationError')}
  ${extractFunction('defectModeOptionLabel')}
  ${extractFunction('defectModeUsageCount')}
  ${extractFunction('renameMasterDefectMode')}
  ${extractFunction('renameMasterProcessStation')}
  return {
    masterProcessId,
    normalizeMasterProcesses,
    masterDefectModeId,
    trimDefectPictureWorkspace,
    normalizeMasterDefectModes,
    defectPictureBytesTotal,
    defectPictureWorkspaceError,
    defectModeValidationError,
    defectModeOptionLabel,
    defectModeUsageCount,
    renameMasterDefectMode,
    renameMasterProcessStation,
    DEFECT_PICTURE_LIMITS
  };
`)();

const modes = [
  { id: 'm1', code: 'DM-001', name: 'Scratch', station: 'Fan Assembly', pictures: [] },
  { id: 'm2', code: 'DM-002', name: 'Dent', station: 'Final Inspection (OQC)', pictures: [] },
  { id: 'm3', code: 'DM-003', name: 'Scratch', station: 'Final Inspection (OQC)', pictures: [] }
];

// Shared validation: duplicate code anywhere, duplicate name only in the same station.
assert.deepEqual(
  helpers.defectModeValidationError(modes, { code: 'dm-001', name: 'Burr', station: 'Bearing Assy (FDB)' }),
  { key: 'production.masterDefectModesDuplicateCode', params: { code: 'dm-001' } },
  'duplicate code is refused across stations'
);
assert.deepEqual(
  helpers.defectModeValidationError(modes, { code: 'DM-004', name: 'Scratch', station: 'Fan Assembly' }),
  { key: 'production.masterDefectModesDuplicate', params: { name: 'Scratch' } },
  'duplicate name in the same station is refused'
);
assert.equal(
  helpers.defectModeValidationError(modes, { code: 'DM-004', name: 'Dent', station: 'Fan Assembly' }),
  null,
  'same name in another station is allowed'
);
assert.equal(
  helpers.defectModeValidationError(modes, { code: 'DM-001', name: 'Scratch', station: 'Fan Assembly' }, 'm1'),
  null,
  'edit skips the row itself in duplicate checks'
);
assert.equal(helpers.defectModeOptionLabel(modes[0]), 'DM-001 · Scratch', 'option label shows code and name');

// Workspace picture cap: total across all modes stays under 2 MB, well below the
// 4 MB restore snapshot limit; five full modes would already exceed that limit.
const limits = helpers.DEFECT_PICTURE_LIMITS;
assert.equal(limits.maxWorkspaceBytes, 2 * 1024 * 1024, 'workspace picture cap is 2 MB');
assert.ok(limits.maxWorkspaceBytes < 4 * 1024 * 1024, 'workspace picture cap leaves room under the 4 MB restore limit');
const fullPicture = 'x'.repeat(limits.maxBytes);
const fullMode = (index) => ({
  id: `full-${index}`,
  code: `DM-${index}`,
  name: `Full ${index}`,
  station: 'Fan Assembly',
  pictures: Array.from({ length: limits.maxCount }, () => fullPicture)
});
const fiveFullModes = Array.from({ length: 5 }, (_, index) => fullMode(index + 1));
const fiveFullPayload = JSON.stringify({ masterDefectModes: fiveFullModes });
const twoFullPayload = JSON.stringify({ masterDefectModes: fiveFullModes.slice(0, 2) });
assert.ok(fiveFullPayload.length > 4 * 1024 * 1024, 'five full modes exceed the 4 MB restore snapshot limit');
assert.ok(twoFullPayload.length <= limits.maxWorkspaceBytes, 'two full modes stay under the workspace cap');
assert.equal(
  helpers.defectPictureBytesTotal(fiveFullModes, 'full-1'),
  4 * limits.maxBytes * limits.maxCount,
  'workspace total counts every mode except the skipped one'
);
const nearCapMode = {
  id: 'near-cap', code: 'DM-099', name: 'Near Cap', station: 'Fan Assembly',
  pictures: ['x'.repeat(limits.maxWorkspaceBytes - 10)]
};
assert.deepEqual(
  helpers.defectModeValidationError([nearCapMode], { code: 'DM-100', name: 'Extra', station: 'Fan Assembly', pictures: ['0123456789AB'] }),
  { key: 'production.defectPicturesWorkspace' },
  'pictures that exceed the workspace cap are refused'
);
assert.equal(
  helpers.defectModeValidationError([nearCapMode], { code: 'DM-100', name: 'Extra', station: 'Fan Assembly', pictures: ['0123456789'] }),
  null,
  'pictures that fit the workspace cap are allowed'
);

// Defect row rename applies to one station only.
const rows = [
  { id: 'R1', station: 'Fan Assembly', defectItems: [{ id: 'd1', mode: 'Scratch' }] },
  { id: 'R2', station: 'Final Inspection (OQC)', defectItems: [{ id: 'd1', mode: 'Scratch' }] },
  { id: 'R3', station: 'Fan Assembly', defectItems: [{ id: 'd2', mode: 'Dent' }] }
];
const renamedRows = helpers.renameMasterDefectMode(rows, 'Scratch', 'Scratch 2', 'Fan Assembly');
assert.equal(renamedRows[0].defectItems[0].mode, 'Scratch 2', 'row at the same station gets the new name');
assert.equal(renamedRows[1].defectItems[0].mode, 'Scratch', 'row at another station keeps the old name');
assert.equal(renamedRows[2].defectItems[0].mode, 'Dent', 'other defect rows stay intact');
assert.equal(rows[0].defectItems[0].mode, 'Scratch', 'source rows are not changed');
assert.equal(helpers.renameMasterDefectMode(rows, 'Not A Mode', 'X', 'Fan Assembly'), rows, 'no match keeps the same array');

// Process station rename applies to defect mode stations too.
const movedModes = helpers.renameMasterProcessStation(modes, 'Fan Assembly', 'Fan Sub-Assy');
assert.deepEqual(movedModes.map((mode) => mode.station), ['Fan Sub-Assy', 'Final Inspection (OQC)', 'Final Inspection (OQC)'], 'modes at the old station follow the rename');
assert.deepEqual(movedModes[0].pictures, [], 'mode pictures stay intact');
assert.equal(modes[0].station, 'Fan Assembly', 'source modes are not changed');

const handlersStart = app.indexOf('const handleSaveMasterProcess =');
const handlersEnd = app.indexOf('const handleSaveMasterSpec =', handlersStart);
assert.ok(handlersStart !== -1 && handlersEnd !== -1, 'master process and defect handlers not found');
const handlersSource = app.slice(handlersStart, handlersEnd);

function makeAppHandlers(state) {
  const api = {
    ...helpers,
    toastText: (key, params) => ({ key, params: params || {} })
  };
  const factory = new Function('state', 'api', `
    const {
      normalizeMasterProcesses, masterProcessId, renameMasterProcessStation,
      normalizeMasterDefectModes, defectPictureBytesTotal, defectModeValidationError, masterDefectModeId,
      defectModeOptionLabel, renameMasterDefectMode, DEFECT_PICTURE_LIMITS, toastText
    } = api;
    let masterProcesses = state.masterProcesses;
    let masterDefectModes = state.masterDefectModes;
    let productionRecords = state.productionRecords;
    let masterSpecs = state.masterSpecs;
    const showToast = (message, type) => { state.toasts.push({ message, type }); };
    const setMasterProcesses = (updater) => {
      state.masterProcesses = typeof updater === 'function' ? updater(masterProcesses) : updater;
      masterProcesses = state.masterProcesses;
    };
    const setMasterDefectModes = (updater) => {
      state.masterDefectModes = typeof updater === 'function' ? updater(masterDefectModes) : updater;
      masterDefectModes = state.masterDefectModes;
    };
    const setProductionRecords = (updater) => {
      state.productionRecords = typeof updater === 'function' ? updater(productionRecords) : updater;
      productionRecords = state.productionRecords;
    };
    const setMasterSpecs = (updater) => {
      state.masterSpecs = typeof updater === 'function' ? updater(masterSpecs) : updater;
      masterSpecs = state.masterSpecs;
    };
    ${handlersSource}
    return { handleSaveMasterProcess, handleDeleteMasterProcess, handleSaveMasterDefectMode, handleDeleteMasterDefectMode };
  `);
  return factory(state, api);
}

// Process rename carries production records, master specs and defect mode stations.
const processState = {
  masterProcesses: [
    { id: 'p-fan', name: 'Fan Assembly' },
    { id: 'p-oqc', name: 'Final Inspection (OQC)' }
  ],
  masterDefectModes: [
    { id: 'm1', code: 'DM-001', name: 'Scratch', station: 'Fan Assembly', pictures: [] },
    { id: 'm2', code: 'DM-002', name: 'Dent', station: 'Final Inspection (OQC)', pictures: [] }
  ],
  productionRecords: [
    { id: 'R1', station: 'Fan Assembly', defectItems: [{ id: 'd1', mode: 'Scratch' }] }
  ],
  masterSpecs: [{ id: 'S1', station: 'Fan Assembly' }],
  toasts: []
};
const processApp = makeAppHandlers(processState);
processApp.handleSaveMasterProcess('Fan Sub-Assy', 'p-fan');
assert.deepEqual(processState.masterProcesses.map((p) => p.name), ['Fan Sub-Assy', 'Final Inspection (OQC)'], 'process is renamed');
assert.deepEqual(processState.masterDefectModes.map((mode) => mode.station), ['Fan Sub-Assy', 'Final Inspection (OQC)'], 'process rename updates defect mode stations');
assert.equal(processState.productionRecords[0].station, 'Fan Sub-Assy', 'process rename updates production records');
assert.equal(processState.masterSpecs[0].station, 'Fan Sub-Assy', 'process rename updates master specs');
assert.deepEqual(processState.toasts.at(-1).message, { key: 'production.masterProcessesUpdated', params: { name: 'Fan Sub-Assy' } }, 'process rename shows update toast');

const beforeDuplicate = JSON.stringify(processState.masterProcesses);
processApp.handleSaveMasterProcess('final inspection (oqc)', 'p-fan');
assert.equal(JSON.stringify(processState.masterProcesses), beforeDuplicate, 'duplicate process name is not saved');
assert.equal(processState.toasts.at(-1).message.key, 'production.masterProcessesDuplicate', 'duplicate process name shows an error');

// Same-station defect mode rename updates the rows at that station only.
const renameState = {
  masterProcesses: [{ id: 'p-fan', name: 'Fan Assembly' }, { id: 'p-oqc', name: 'Final Inspection (OQC)' }],
  masterDefectModes: [
    { id: 'm1', code: 'DM-001', name: 'Scratch', station: 'Fan Assembly', pictures: [] },
    { id: 'm2', code: 'DM-002', name: 'Dent', station: 'Final Inspection (OQC)', pictures: [] }
  ],
  productionRecords: [
    { id: 'R1', station: 'Fan Assembly', defectItems: [{ id: 'd1', mode: 'Scratch' }] },
    { id: 'R2', station: 'Final Inspection (OQC)', defectItems: [{ id: 'd1', mode: 'Scratch' }] },
    { id: 'R3', station: 'Fan Assembly', defectItems: [{ id: 'd2', mode: 'Dent' }] }
  ],
  masterSpecs: [],
  toasts: []
};
const renameApp = makeAppHandlers(renameState);
renameApp.handleSaveMasterDefectMode({ code: 'DM-001', name: 'Scratch 2', station: 'Fan Assembly' }, 'm1');
assert.equal(renameState.masterDefectModes[0].name, 'Scratch 2', 'defect mode name is updated');
assert.equal(renameState.productionRecords[0].defectItems[0].mode, 'Scratch 2', 'row at the same station gets the new name');
assert.equal(renameState.productionRecords[1].defectItems[0].mode, 'Scratch', 'row at another station keeps the old name');
assert.equal(renameState.productionRecords[2].defectItems[0].mode, 'Dent', 'other defect rows stay intact');

// Moving a defect mode to another station does not rename old-station rows.
const moveState = {
  masterProcesses: [{ id: 'p-fan', name: 'Fan Assembly' }, { id: 'p-oqc', name: 'Final Inspection (OQC)' }],
  masterDefectModes: [
    { id: 'm1', code: 'DM-001', name: 'Scratch', station: 'Fan Assembly', pictures: ['data:image/jpeg;base64,abc'] },
    { id: 'm2', code: 'DM-002', name: 'Dent', station: 'Final Inspection (OQC)', pictures: [] }
  ],
  productionRecords: [
    { id: 'R1', station: 'Fan Assembly', defectItems: [{ id: 'd1', mode: 'Scratch' }] },
    { id: 'R2', station: 'Final Inspection (OQC)', defectItems: [{ id: 'd1', mode: 'Scratch' }] }
  ],
  masterSpecs: [],
  toasts: []
};
const moveApp = makeAppHandlers(moveState);
const moved = moveApp.handleSaveMasterDefectMode(
  { code: 'DM-001', name: 'Scratch Moved', station: 'Final Inspection (OQC)' },
  'm1'
);
assert.deepEqual(moved, {
  id: 'm1',
  code: 'DM-001',
  name: 'Scratch Moved',
  station: 'Final Inspection (OQC)',
  pictures: ['data:image/jpeg;base64,abc']
}, 'mode moves to the new station and keeps its pictures');
assert.deepEqual(moveState.productionRecords.map((row) => row.defectItems[0].mode), ['Scratch', 'Scratch'], 'moving a mode does not rename old-station rows');
assert.deepEqual(moveState.toasts.at(-1).message, { key: 'production.masterDefectModesUpdated', params: { name: 'Scratch Moved' } }, 'defect mode update shows a toast');

// Process delete is blocked while defect modes use its station, and lists them.
const deleteState = {
  masterProcesses: [
    { id: 'p-fan', name: 'Fan Assembly' },
    { id: 'p-oqc', name: 'Final Inspection (OQC)' },
    { id: 'p-fdb', name: 'Bearing Assy (FDB)' }
  ],
  masterDefectModes: [
    { id: 'm1', code: 'DM-001', name: 'Scratch', station: 'Fan Assembly', pictures: [] },
    { id: 'm2', code: 'DM-002', name: 'Dent', station: 'Fan Assembly', pictures: [] },
    { id: 'm3', code: 'DM-003', name: 'Scratch', station: 'Final Inspection (OQC)', pictures: [] }
  ],
  productionRecords: [],
  masterSpecs: [],
  toasts: []
};
const deleteApp = makeAppHandlers(deleteState);
deleteApp.handleDeleteMasterProcess('p-fan');
assert.deepEqual(deleteState.masterProcesses.map((p) => p.id), ['p-fan', 'p-oqc', 'p-fdb'], 'process with dependent defect modes is not deleted');
assert.deepEqual(deleteState.toasts.at(-1), {
  message: {
    key: 'production.masterProcessesInUseDefectModes',
    params: { name: 'Fan Assembly', modes: 'DM-001 · Scratch, DM-002 · Dent' }
  },
  type: 'error'
}, 'delete error lists the dependent defect modes');
deleteApp.handleDeleteMasterProcess('p-fdb');
assert.deepEqual(deleteState.masterProcesses.map((p) => p.id), ['p-fan', 'p-oqc'], 'process without dependents is deleted');
assert.deepEqual(deleteState.toasts.at(-1).message, { key: 'production.masterProcessesDeleted', params: { name: 'Bearing Assy (FDB)' } }, 'free process delete shows a toast');

// Save handler safety net: pictures are trimmed so the total across all modes stays under the cap.
const bigPicture = 'p'.repeat(200000);
const smallPicture = 's'.repeat(150000);
const pictureState = {
  masterProcesses: [{ id: 'p-fan', name: 'Fan Assembly' }],
  masterDefectModes: [
    { id: 'm1', code: 'DM-001', name: 'One', station: 'Fan Assembly', pictures: [] },
    { id: 'm2', code: 'DM-002', name: 'Two', station: 'Fan Assembly', pictures: Array.from({ length: 5 }, () => bigPicture) },
    { id: 'm3', code: 'DM-003', name: 'Three', station: 'Fan Assembly', pictures: [bigPicture, bigPicture, bigPicture, bigPicture, 't'.repeat(100000)] }
  ],
  productionRecords: [],
  masterSpecs: [],
  toasts: []
};
assert.equal(helpers.defectPictureBytesTotal(pictureState.masterDefectModes), 1900000, 'existing modes hold 1.9 MB of pictures');
const pictureApp = makeAppHandlers(pictureState);
const trimmed = pictureApp.handleSaveMasterDefectMode(
  { code: 'DM-001', name: 'One', station: 'Fan Assembly', pictures: [smallPicture, smallPicture] },
  'm1'
);
assert.deepEqual(trimmed.pictures, [smallPicture], 'save keeps only pictures that fit the workspace cap');
assert.ok(
  helpers.defectPictureBytesTotal(pictureState.masterDefectModes) <= limits.maxWorkspaceBytes,
  'total picture data across all modes stays under the workspace cap after save'
);

// Legacy over-cap workspace: saving one mode trims the whole workspace.
const overCapModes = [
  { id: 'over-1', code: 'DM-101', name: 'Over One', station: 'Fan Assembly', pictures: Array.from({ length: 5 }, () => bigPicture) },
  { id: 'over-2', code: 'DM-102', name: 'Over Two', station: 'Fan Assembly', pictures: Array.from({ length: 5 }, () => bigPicture) },
  { id: 'over-3', code: 'DM-103', name: 'Over Three', station: 'Fan Assembly', pictures: Array.from({ length: 5 }, () => bigPicture) }
];
assert.ok(helpers.defectPictureBytesTotal(overCapModes) > limits.maxWorkspaceBytes, 'legacy workspace starts over the picture cap');
const trimmedWorkspace = helpers.trimDefectPictureWorkspace(overCapModes);
assert.ok(
  helpers.defectPictureBytesTotal(trimmedWorkspace) <= limits.maxWorkspaceBytes,
  'workspace-wide trim brings every mode under the cap'
);
assert.ok(
  trimmedWorkspace.every((mode) => mode.pictures.length <= limits.maxCount),
  'workspace-wide trim keeps the per-mode count cap'
);
const normalizedOverCap = helpers.normalizeMasterDefectModes(overCapModes);
assert.ok(
  helpers.defectPictureBytesTotal(normalizedOverCap) <= limits.maxWorkspaceBytes,
  'normalizing restored data trims over-cap pictures'
);
assert.ok(
  normalizedOverCap[2].pictures.length < overCapModes[2].pictures.length,
  'other over-cap modes lose excess pictures too'
);

const legacyState = {
  masterProcesses: [{ id: 'p-fan', name: 'Fan Assembly' }],
  masterDefectModes: overCapModes,
  productionRecords: [],
  masterSpecs: [],
  toasts: []
};
const legacyApp = makeAppHandlers(legacyState);
legacyApp.handleSaveMasterDefectMode(
  { code: 'DM-102', name: 'Over Two', station: 'Fan Assembly', pictures: [] },
  'over-2'
);
assert.ok(
  helpers.defectPictureBytesTotal(legacyState.masterDefectModes) <= limits.maxWorkspaceBytes,
  'saving one mode trims the whole workspace'
);
assert.ok(
  legacyState.masterDefectModes[2].pictures.length < overCapModes[2].pictures.length,
  'saving one mode also trims older over-cap modes'
);
assert.ok(
  app.includes('withDefectPictureCap(payload || buildWorkspacePayload())'),
  'every saved payload gets the workspace-wide picture trim'
);

// Server save guard blocks any over-cap payload that reaches the backend.
const codeSource = readFileSync(join(ROOT, 'Code.js'), 'utf8');
const saveStart = codeSource.indexOf('function saveWorkspaceState(');
const saveEndMatch = saveStart >= 0 ? /\r?\n}\r?\n/.exec(codeSource.slice(saveStart)) : null;
assert.ok(saveStart >= 0 && saveEndMatch, 'saveWorkspaceState not found');
const saveSource = codeSource.slice(saveStart, saveStart + saveEndMatch.index + saveEndMatch[0].length);
const saveWorkspaceState = new Function(
  'payloadJson', 'summary', 'expectedRevision', 'refreshMirrors', 'saveAttemptId',
  'getActiveUserEmail_', 'requireSaveActorEmail_', 'duplicateCpkRecordIds_',
  'LockService', 'ensureAllTabs_', 'getSpreadsheet_', 'getOrCreateSheet_',
  'getExecutorEmail_', 'previousSlice_', 'CONFIG',
  saveSource + '\nreturn saveWorkspaceState;'
)(
  undefined, undefined, undefined, undefined, undefined,
  () => 'owner@minebea.co.th',
  (email) => String(email || '').trim(),
  () => [],
  { getScriptLock: () => ({ tryLock: () => { throw new Error('lock should not be reached'); }, releaseLock: () => {} }) },
  () => {},
  () => ({}),
  () => ({}),
  () => '',
  () => null,
  { STATE_SHEET: '_FFM_STATE_STORE', LOCK_TIMEOUT_MS: 15000, DEFECT_PICTURE_MAX_WORKSPACE_BYTES: limits.maxWorkspaceBytes }
);
assert.throws(
  () => saveWorkspaceState(JSON.stringify({ masterDefectModes: overCapModes }), 'test save', 1, false, 'SA-1'),
  /Save refused: defect pictures across all modes exceed the 2 MB workspace limit/,
  'server save refuses over-cap defect pictures'
);

console.log('PASS master defect mode and process dependency behavior');
