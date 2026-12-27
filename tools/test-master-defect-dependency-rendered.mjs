/**
 * Rendered check for the master defect list modal and the process delete guard:
 * duplicate checks and station edits in the master defect modal, and process
 * delete blocked with the dependent defect modes listed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1280, height: 900 };

const PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  const result = {};
  const inputSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const selectSetter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  const typeInto = async (element, value) => {
    element.focus();
    inputSetter.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(40);
  };
  const choose = async (element, value) => {
    selectSetter.call(element, value);
    element.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(40);
  };
  const alertText = () => (document.querySelector('[role="alert"]') || {}).innerText || '';

  // 1. Master Defect Modes modal: duplicate checks and station edits.
  const saved = [];
  FFM.mount('MasterDefectModesModal', {
    modes: [
      { id: 'm1', code: 'DM-001', name: 'Scratch', station: 'Fan Assembly', pictures: [] },
      { id: 'm2', code: 'DM-002', name: 'Dent', station: 'Final Inspection (OQC)', pictures: [] },
      { id: 'm3', code: 'DM-003', name: 'Scratch', station: 'Final Inspection (OQC)', pictures: [] }
    ],
    records: [
      { id: 'R1', station: 'Fan Assembly', defectItems: [{ id: 'd1', mode: 'Scratch' }] },
      { id: 'R2', station: 'Final Inspection (OQC)', defectItems: [{ id: 'd2', mode: 'Dent' }] }
    ],
    stations: ['Fan Assembly', 'Final Inspection (OQC)', 'Bearing Assy (FDB)'],
    onClose: () => {},
    onSave: (form, id) => saved.push({ form, id: id || null }),
    onDelete: () => {}
  });
  await sleep(250);

  const newCode = document.getElementById('master-defect-mode-new-code');
  const newName = document.getElementById('master-defect-mode-new-name');
  const newStation = document.getElementById('master-defect-mode-new-station');
  const addForm = newCode.closest('form');
  const addButton = addForm.querySelector('button[type="submit"]');
  const addMode = async (code, name, station) => {
    await typeInto(newCode, code);
    await typeInto(newName, name);
    await choose(newStation, station);
    addButton.click();
    await sleep(120);
  };

  await addMode('DM-001', 'Burr', 'Bearing Assy (FDB)');
  result.addDupCodeError = alertText();
  result.savedAfterDupCode = saved.length;

  await addMode('DM-004', 'Scratch', 'Fan Assembly');
  result.addDupNameError = alertText();
  result.savedAfterDupName = saved.length;

  await addMode('DM-004', 'Dent', 'Fan Assembly');
  result.savedAfterOtherStation = saved.slice();

  const editButton = (index) => [...document.querySelectorAll('.max-h-72 button[aria-label^="Edit "]')][index];
  const rowPart = () => document.querySelector('.max-h-72');
  const editCode = () => rowPart().querySelector('input[aria-label="ID"]');
  const editName = () => rowPart().querySelector('input[aria-label="Defect Mode"]');
  const editStation = () => rowPart().querySelector('select[aria-label="Station"]');
  const saveEdit = async () => {
    const button = [...rowPart().querySelectorAll('button')].find((b) => b.innerText.trim() === 'Save');
    button.click();
    await sleep(120);
  };

  // Edit Dent at OQC: duplicate code, then duplicate name in the same station.
  editButton(1).click();
  await sleep(120);
  await typeInto(editCode(), 'DM-003');
  await saveEdit();
  result.editDupCodeError = alertText();
  result.savedAfterEditDupCode = saved.length;

  await typeInto(editCode(), 'DM-002');
  await typeInto(editName(), 'Scratch');
  await saveEdit();
  result.editDupNameError = alertText();
  result.savedAfterEditDupName = saved.length;

  // Move Dent to a station without that name: save succeeds with the new station.
  await typeInto(editName(), 'Dent');
  await choose(editStation(), 'Bearing Assy (FDB)');
  await saveEdit();
  result.savedAfterStationMove = saved[saved.length - 1];

  // Edit Scratch at Fan Assembly: the row itself is not a duplicate.
  editButton(0).click();
  await sleep(120);
  await typeInto(editCode(), 'DM-010');
  await saveEdit();
  result.savedAfterSelfEdit = saved[saved.length - 1];

  // Move OQC Scratch to Fan Assembly: duplicate name there is refused.
  editButton(2).click();
  await sleep(120);
  await choose(editStation(), 'Fan Assembly');
  await saveEdit();
  result.editStationConflictError = alertText();
  result.savedAfterStationConflict = saved.length;

  // Move OQC Scratch to a station without that name: save succeeds.
  await choose(editStation(), 'Bearing Assy (FDB)');
  await saveEdit();
  result.savedAfterFreeStationMove = saved[saved.length - 1];

  result.defectErrors = FFM.errors.slice(0, 3);
  FFM.unmount();

  // 2. Master Processes modal: delete blocked with the dependent modes listed.
  const deleted = [];
  FFM.mount('MasterProcessesModal', {
    processes: [
      { id: 'p-fan', name: 'Fan Assembly' },
      { id: 'p-oqc', name: 'Final Inspection (OQC)' },
      { id: 'p-fdb', name: 'Bearing Assy (FDB)' }
    ],
    records: [],
    specs: [],
    defectModes: [
      { id: 'm1', code: 'DM-001', name: 'Scratch', station: 'Fan Assembly', pictures: [] },
      { id: 'm2', code: 'DM-002', name: 'Dent', station: 'Fan Assembly', pictures: [] },
      { id: 'm3', code: 'DM-003', name: 'Scratch', station: 'Final Inspection (OQC)', pictures: [] }
    ],
    onClose: () => {},
    onSave: () => {},
    onDelete: (id) => deleted.push(id)
  });
  await sleep(250);
  result.processRowText = document.querySelector('.max-h-72').innerText;
  [...document.querySelectorAll('button[aria-label^="Delete"]')][0].click();
  await sleep(120);
  result.deleteBlockedError = alertText();
  result.deletedAfterBlocked = deleted.slice();
  [...document.querySelectorAll('button[aria-label^="Delete"]')][2].click();
  await sleep(120);
  result.deletedWithoutDependents = deleted.slice();
  result.processErrors = FFM.errors.slice(0, 3);
  FFM.unmount();

  return result;
})()`;

const harness = await buildHarness(['MasterDefectModesModal', 'MasterProcessesModal']);
const server = createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(harness);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await startBrowser(VIEWPORT).catch((error) => {
  console.error(`FAIL rendered master defect dependency: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (browser) {
    await browser.navigate(url);
    const result = await browser.evaluate(PROBE);
    assert.equal(result.addDupCodeError, 'A defect mode code DM-001 already exists.', 'duplicate code is refused');
    assert.equal(result.savedAfterDupCode, 0, 'duplicate code is not saved');
    assert.equal(result.addDupNameError, 'A defect mode named Scratch already exists for this process or station.', 'duplicate name in the same station is refused');
    assert.equal(result.savedAfterDupName, 0, 'duplicate name is not saved');
    assert.deepEqual(result.savedAfterOtherStation, [
      { form: { code: 'DM-004', name: 'Dent', station: 'Fan Assembly' }, id: null }
    ], 'same name in another station is allowed');

    assert.equal(result.editDupCodeError, 'A defect mode code DM-003 already exists.', 'edit refuses a duplicate code');
    assert.equal(result.savedAfterEditDupCode, 1, 'edit with duplicate code is not saved');
    assert.equal(result.editDupNameError, 'A defect mode named Scratch already exists for this process or station.', 'edit refuses a duplicate name in the same station');
    assert.equal(result.savedAfterEditDupName, 1, 'edit with duplicate name is not saved');
    assert.deepEqual(result.savedAfterStationMove, {
      form: { code: 'DM-002', name: 'Dent', station: 'Bearing Assy (FDB)' },
      id: 'm2'
    }, 'edit saves a new station');
    assert.deepEqual(result.savedAfterSelfEdit, {
      form: { code: 'DM-010', name: 'Scratch', station: 'Fan Assembly' },
      id: 'm1'
    }, 'edit skips the row itself in duplicate checks');
    assert.equal(result.editStationConflictError, 'A defect mode named Scratch already exists for this process or station.', 'moving a mode to a station with the same name is refused');
    assert.equal(result.savedAfterStationConflict, 3, 'conflicting station move is not saved');
    assert.deepEqual(result.savedAfterFreeStationMove, {
      form: { code: 'DM-003', name: 'Scratch', station: 'Bearing Assy (FDB)' },
      id: 'm3'
    }, 'moving a mode to a free station saves');
    assert.deepEqual(result.defectErrors, [], 'defect modal renders without errors');

    assert.match(result.processRowText, /Defect modes: DM-001 · Scratch, DM-002 · Dent/, 'process row lists its defect modes');
    assert.equal(result.deleteBlockedError, 'Cannot delete Fan Assembly: used by defect mode(s): DM-001 · Scratch, DM-002 · Dent.', 'delete is blocked with the dependent modes listed');
    assert.deepEqual(result.deletedAfterBlocked, [], 'process with dependent defect modes is not deleted');
    assert.deepEqual(result.deletedWithoutDependents, ['p-fdb'], 'process without dependents is deleted');
    assert.deepEqual(result.processErrors, [], 'process modal renders without errors');
    console.log('PASS rendered master defect checks and process delete dependency');
  }
} catch (error) {
  console.error(`FAIL rendered master defect dependency: ${error.message}`);
  process.exitCode = 1;
} finally {
  await browser?.close?.();
  server.close();
  if (server.closeAllConnections) server.closeAllConnections();
}
