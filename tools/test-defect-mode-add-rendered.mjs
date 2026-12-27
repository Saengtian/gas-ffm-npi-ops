/**
 * Rendered check for adding a new defect mode from the Defect Mode dropdown.
 * The modal opens with ID, defect mode and process fields, accepts multiple
 * pictures, removes one picture, and selects the new mode in the record row.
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
  const record = {
    id: 'R-1', model: 'X4151', familyGroup: 'MB14"', phase: 'EVT', config: 'ME11', side: 'RHS',
    date: '2026-12-20', station: 'Fan Assembly', input: 100, plannedTimeHr: 4,
    defectItems: [{ id: 'd1', mode: 'Z Para OOS', falloutQty: 5, salvageQty: 1 }],
    downtimeEvents: []
  };
  const saved = [];
  FFM.mount('NewProductionRecordModal', {
    initialRecord: record,
    existingRecords: [record],
    masterProcesses: [
      { id: 'p1', name: 'Bearing Assy (FDB)' },
      { id: 'p2', name: 'Fan Assembly' },
      { id: 'p3', name: 'Final Inspection (OQC)' }
    ],
    masterDefectModes: [
      { id: 'd1', code: 'DM-001', name: 'Z Para OOS', station: 'Fan Assembly', pictures: [] },
      { id: 'd2', code: 'DM-002', name: 'Dent Pillow', station: 'Final Inspection (OQC)', pictures: [] }
    ],
    onCreateDefectMode: (form) => {
      saved.push(form);
      return { id: 'new-defect', ...form };
    },
    onClose: () => {},
    onSubmit: () => {}
  });
  await sleep(250);

  const defectSelect = document.querySelector('select[aria-label="Defect Mode"]');
  result.dropdownTexts = [...defectSelect.options].map((option) => option.textContent);
  const selectSetter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  selectSetter.call(defectSelect, '__add_defect_mode__');
  defectSelect.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(250);

  const codeInput = document.getElementById('add-defect-mode-code');
  const nameInput = document.getElementById('add-defect-mode-name');
  const stationSelect = document.getElementById('add-defect-mode-station');
  const fileInput = document.getElementById('add-defect-mode-pictures');
  result.dialogTitle = (document.getElementById('dialog-add-defect-mode-title') || {}).innerText || '';
  result.fields = {
    codeLabel: (document.querySelector('label[for="add-defect-mode-code"]') || {}).innerText || '',
    nameLabel: (document.querySelector('label[for="add-defect-mode-name"]') || {}).innerText || '',
    stationLabel: (document.querySelector('label[for="add-defect-mode-station"]') || {}).innerText || '',
    code: codeInput ? codeInput.value : null,
    name: nameInput ? nameInput.value : null,
    station: stationSelect ? stationSelect.value : null,
    stationOptions: stationSelect ? [...stationSelect.options].map((option) => option.value) : []
  };
  result.fileMultiple = Boolean(fileInput && fileInput.multiple);
  result.fileAccept = fileInput ? fileInput.accept : '';

  const inputSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  nameInput.focus();
  inputSetter.call(nameInput, 'Motor Lock');
  nameInput.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(80);

  const pngBytes = Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII='),
    (char) => char.charCodeAt(0)
  );
  const imageFile = (name) => new File([pngBytes], name, { type: 'image/png' });
  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(imageFile('one.png'));
  dataTransfer.items.add(imageFile('two.png'));
  dataTransfer.items.add(imageFile('three.png'));
  fileInput.files = dataTransfer.files;
  result.selectedFiles = fileInput.files.length;
  fileInput.dispatchEvent(new Event('change', { bubbles: true }));

  const previews = () => [...document.querySelectorAll('img[alt="Pictures"]')];
  for (let i = 0; i < 60 && previews().length < 3; i += 1) await sleep(100);
  result.previewCount = previews().length;
  result.previewPrefixes = previews().map((img) => img.src.slice(0, 23));
  const removeButtons = [...document.querySelectorAll('button[aria-label^="Remove picture"]')];
  result.removeLabels = removeButtons.map((button) => button.getAttribute('aria-label'));
  if (removeButtons[0]) removeButtons[0].click();
  await sleep(150);
  result.previewCountAfterRemove = previews().length;
  result.removeLabelsAfterRemove = [...document.querySelectorAll('button[aria-label^="Remove picture"]')]
    .map((button) => button.getAttribute('aria-label'));

  const submit = document.querySelector('form[aria-labelledby="dialog-add-defect-mode-title"] button[type="submit"]');
  result.submitLabel = submit ? submit.innerText.trim() : '';
  if (submit) submit.click();
  await sleep(250);
  result.saved = saved.map((form) => ({
    code: form.code,
    name: form.name,
    station: form.station,
    pictureCount: Array.isArray(form.pictures) ? form.pictures.length : -1
  }));
  result.dialogClosed = !document.getElementById('dialog-add-defect-mode-title');
  result.rowValue = defectSelect.value;
  result.errors = FFM.errors.slice(0, 3);
  FFM.unmount();
  return result;
})()`;

const harness = await buildHarness(['NewProductionRecordModal', 'AddDefectModeModal']);
const server = createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(harness);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await startBrowser(VIEWPORT).catch((error) => {
  console.error(`FAIL rendered defect mode add modal: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (browser) {
    await browser.navigate(url);
    const result = await browser.evaluate(PROBE);
    assert.ok(result.dropdownTexts.includes('+ Add new defect mode…'), 'dropdown has the add-new option');
    assert.equal(result.dialogTitle, 'Add Defect Mode', 'add-new opens the defect mode modal');
    assert.deepEqual(result.fields, {
      codeLabel: 'ID',
      nameLabel: 'Defect Mode',
      stationLabel: 'Station',
      code: 'DM-003',
      name: '',
      station: 'Fan Assembly',
      stationOptions: ['', 'Bearing Assy (FDB)', 'Fan Assembly', 'Final Inspection (OQC)']
    }, 'modal opens with ID, defect mode and process fields');
    assert.equal(result.fileMultiple, true, 'picture input accepts multiple files');
    assert.equal(result.fileAccept, 'image/*', 'picture input accepts images');
    assert.equal(result.selectedFiles, 3, 'three files selected');
    assert.equal(result.previewCount, 3, 'all three pictures preview');
    assert.deepEqual(result.previewPrefixes, [
      'data:image/jpeg;base64,',
      'data:image/jpeg;base64,',
      'data:image/jpeg;base64,'
    ], 'pictures are compressed to JPEG previews');
    assert.deepEqual(result.removeLabels, ['Remove picture 1', 'Remove picture 2', 'Remove picture 3'], 'each picture has a remove button');
    assert.equal(result.previewCountAfterRemove, 2, 'removing one picture leaves two previews');
    assert.deepEqual(result.removeLabelsAfterRemove, ['Remove picture 1', 'Remove picture 2'], 'remove labels update after removal');
    assert.equal(result.submitLabel, 'Add', 'submit button adds the mode');
    assert.deepEqual(result.saved, [{ code: 'DM-003', name: 'Motor Lock', station: 'Fan Assembly', pictureCount: 2 }], 'save sends the new mode with the remaining pictures');
    assert.equal(result.dialogClosed, true, 'modal closes after save');
    assert.equal(result.rowValue, 'Motor Lock', 'new defect mode is selected in the row');
    assert.deepEqual(result.errors, [], 'modal renders without errors');
    console.log('PASS rendered defect mode add modal from dropdown with pictures');
  }
} catch (error) {
  console.error(`FAIL rendered defect mode add modal: ${error.message}`);
  process.exitCode = 1;
} finally {
  await browser?.close?.();
  server.close();
  if (server.closeAllConnections) server.closeAllConnections();
}
