/**
 * Rendered check for the Production Records process tabs and the Master
 * Processes modal: one tab per process in line order, and add, rename and
 * delete (with the in-use and duplicate guards) through the real dialog.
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
  const record = (id, station, input) => ({
    id, model: 'X4151', familyGroup: 'MB14"', phase: 'EVT', config: 'ME11', side: 'RHS',
    date: '2026-12-20', station, input, plannedTimeHr: 4,
    defectItems: [], downtimeEvents: []
  });
  const rows = [
    record('R-FAN', 'Fan Assembly', 90),
    record('R-FDB', 'Bearing Assy (FDB)', 100),
    record('R-OQC', 'Final Inspection (OQC)', 80)
  ];

  // 1. Edit Record modal: one tab per process, in line order.
  FFM.mount('NewProductionRecordModal', {
    initialRecord: rows[0],
    existingRecords: rows,
    onClose: () => {},
    onSubmit: () => {}
  });
  await sleep(250);
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  result.tabLabels = tabs.map((tab) => tab.innerText.trim());
  result.selectedBefore = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
  tabs[2].click();
  await sleep(150);
  result.selectedAfter = [...document.querySelectorAll('[role="tab"]')].findIndex(
    (tab) => tab.getAttribute('aria-selected') === 'true'
  );
  result.panelInput = document.querySelector('[role="tabpanel"] input[type="number"]').value;
  result.panelStation = document.querySelector('[role="tabpanel"] select').value;
  result.editErrors = FFM.errors.slice(0, 2);
  FFM.unmount();

  // 2. Master Processes modal CRUD.
  const saved = [];
  const deleted = [];
  FFM.mount('MasterProcessesModal', {
    processes: [
      { id: 'proc-bearing-assy-fdb', name: 'Bearing Assy (FDB)' },
      { id: 'proc-fan-assembly', name: 'Fan Assembly' }
    ],
    records: [{ station: 'Fan Assembly' }],
    onClose: () => {},
    onSave: (name, id) => saved.push({ name, id }),
    onDelete: (id) => deleted.push(id)
  });
  await sleep(250);
  const input = document.getElementById('master-process-new-name');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const typeInto = async (element, value) => {
    element.focus();
    setter.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(80);
  };
  await typeInto(input, 'Laser Marking');
  input.closest('form').querySelector('button[type="submit"]').click();
  await sleep(120);
  result.added = saved.slice();

  await typeInto(document.getElementById('master-process-new-name'), 'fan assembly');
  document.getElementById('master-process-new-name').closest('form').querySelector('button[type="submit"]').click();
  await sleep(120);
  result.duplicateError = (document.querySelector('[role="alert"]') || {}).innerText || '';
  result.savedAfterDuplicate = saved.length;

  const deleteButtons = [...document.querySelectorAll('button[aria-label^="Delete"]')];
  deleteButtons[1].click();
  await sleep(120);
  result.inUseError = (document.querySelector('[role="alert"]') || {}).innerText || '';
  result.deletedAfterInUse = deleted.length;

  const editButtons = [...document.querySelectorAll('button[aria-label^="Edit"]')];
  editButtons[0].click();
  await sleep(120);
  const editInput = document.querySelector('.max-h-72 input');
  await typeInto(editInput, 'Bearing Sub-Assy');
  const saveButton = [...document.querySelectorAll('.max-h-72 button')].find((b) => b.innerText.trim() === 'Save');
  saveButton.click();
  await sleep(120);
  result.edited = saved[saved.length - 1];

  const deleteButtons2 = [...document.querySelectorAll('button[aria-label^="Delete"]')];
  deleteButtons2[0].click();
  await sleep(120);
  result.deleted = deleted.slice();
  result.masterErrors = FFM.errors.slice(0, 2);
  FFM.unmount();

  // 2b. A process used by a master spec cannot be deleted.
  const specDeleted = [];
  FFM.mount('MasterProcessesModal', {
    processes: [
      { id: 'proc-fan-assembly', name: 'Fan Assembly' },
      { id: 'proc-bearing-assy-fdb', name: 'Bearing Assy (FDB)' }
    ],
    records: [],
    specs: [{ id: 'S1', station: 'Fan Assembly' }],
    onClose: () => {},
    onSave: () => {},
    onDelete: (id) => specDeleted.push(id)
  });
  await sleep(250);
  result.specUsageText = document.querySelector('.max-h-72').innerText;
  [...document.querySelectorAll('button[aria-label^="Delete"]')][0].click();
  await sleep(120);
  result.specInUseError = (document.querySelector('[role="alert"]') || {}).innerText || '';
  result.specDeleted = specDeleted.slice();
  result.specErrors = FFM.errors.slice(0, 2);
  FFM.unmount();

  // 3. Production Records view exposes the Master processes button.
  let opened = 0;
  FFM.mount('ProductionRecordsView', {
    records: rows,
    masterProcesses: [
      { id: 'proc-bearing-assy-fdb', name: 'Bearing Assy (FDB)' },
      { id: 'proc-custom', name: 'Laser Marking' }
    ],
    onOpenNewRecord: () => {},
    onEditRecord: () => {},
    onDeleteRecord: () => {},
    onManageProcesses: () => { opened += 1; }
  });
  await sleep(350);
  const manage = [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Master processes');
  result.manageButton = Boolean(manage);
  if (manage) manage.click();
  await sleep(100);
  result.manageOpened = opened;
  const filter = document.querySelector('select[aria-label="Filter by Station or Process"]');
  result.filterOptions = filter ? [...filter.options].map((o) => o.value) : [];
  result.viewErrors = FFM.errors.slice(0, 2);
  FFM.unmount();

  return result;
})()`;

const harness = await buildHarness(['NewProductionRecordModal', 'MasterProcessesModal', 'ProductionRecordsView']);
const server = createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(harness);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await startBrowser(VIEWPORT).catch((error) => {
  console.error(`FAIL rendered production processes: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    console.log('SKIP rendered production processes: no Chrome or Edge found on this machine');
  } else {
    await browser.navigate(url);
    const result = await browser.evaluate(PROBE);
    assert.ok(!result.error, result.error || 'probe failed');
    assert.deepEqual(result.tabLabels, ['Bearing Assy (FDB)', 'Fan Assembly', 'Final Inspection (OQC)'], 'tabs follow line order');
    assert.equal(result.selectedBefore, 0, 'first process tab is open');
    assert.equal(result.selectedAfter, 2, 'clicking a tab opens that process');
    assert.equal(result.panelStation, 'Final Inspection (OQC)', 'panel shows the selected process');
    assert.equal(result.panelInput, '80', 'panel shows the selected process input');
    assert.deepEqual(result.editErrors, [], 'record modal renders without errors');

    assert.deepEqual(result.added, [{ name: 'Laser Marking', id: null }], 'add calls onSave');
    assert.match(result.duplicateError, /already exists/i, 'duplicate process is refused');
    assert.equal(result.savedAfterDuplicate, 1, 'duplicate is not saved');
    assert.match(result.inUseError, /used in 1 production record/i, 'delete of a used process is refused');
    assert.equal(result.deletedAfterInUse, 0, 'used process is not deleted');
    assert.deepEqual(result.edited, { name: 'Bearing Sub-Assy', id: 'proc-bearing-assy-fdb' }, 'rename calls onSave with the id');
    assert.deepEqual(result.deleted, ['proc-bearing-assy-fdb'], 'unused process is deleted');
    assert.deepEqual(result.masterErrors, [], 'master modal renders without errors');
    assert.match(result.specUsageText, /Used in 1 spec/i, 'master modal shows spec usage');
    assert.match(result.specInUseError, /used in 1 master spec/i, 'delete of a process used by a master spec is refused');
    assert.deepEqual(result.specDeleted, [], 'spec-used process is not deleted');
    assert.deepEqual(result.specErrors, [], 'master modal renders without errors with specs');

    assert.equal(result.manageButton, true, 'Master processes button is shown');
    assert.equal(result.manageOpened, 1, 'Master processes button opens the dialog');
    assert.deepEqual(result.filterOptions, ['ALL', 'Bearing Assy (FDB)', 'Laser Marking', 'Fan Assembly', 'Final Inspection (OQC)'], 'station filter follows the master list and old records');
    assert.deepEqual(result.viewErrors, [], 'view renders without errors');
    console.log('PASS rendered production process tabs and master processes CRUD');
  }
} finally {
  await browser?.close?.();
  server.close();
  if (server.closeAllConnections) server.closeAllConnections();
}
