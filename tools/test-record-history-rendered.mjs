/**
 * Rendered check for the Change history panel: the entry list with updated and
 * deleted copies, filters, one-record mode, old-copy preview and the restore
 * confirmation step. The server save is covered by test-record-history.mjs.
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
  const entries = [
    {
      historyId: 'RH-5-masterSpecs-SPEC-1', revision: 5, slice: 'masterSpecs', recordId: 'SPEC-1',
      label: 'Length', action: 'updated', changedFields: ['usl', 'lsl'],
      savedAt: '2026-12-22T08:30:00.000Z', savedBy: 'boss@minebea.co.th'
    },
    {
      historyId: 'RH-4-customerFeedback-CF-2', revision: 4, slice: 'customerFeedback', recordId: 'CF-2',
      label: 'X4151 · Noise', action: 'deleted', changedFields: [],
      savedAt: '2026-12-21T09:00:00.000Z', savedBy: 'eng@minebea.co.th'
    },
    {
      historyId: 'RH-3-products-PROD-1', revision: 3, slice: 'products', recordId: 'PROD-1',
      label: 'X4152', action: 'updated', changedFields: ['pe'],
      savedAt: '2026-12-20T10:00:00.000Z', savedBy: 'boss@minebea.co.th'
    }
  ];
  const entryButtons = () => [...document.querySelectorAll('button[aria-pressed]')];
  const buttonByText = (text) =>
    [...document.querySelectorAll('button')].find((button) => (button.innerText || '').trim() === text);
  const setSelect = (select, value) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
    setter.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };

  // 1. List renders newest first with updated and deleted labels.
  const selected = [];
  FFM.mount('RecordHistoryPanel', {
    entries,
    onSelect: (id) => selected.push(id),
    onClose: () => {},
    onShowAll: () => {}
  });
  await sleep(250);
  result.intro = /Each save keeps a copy of a record/.test(document.body.innerText);
  result.entryCount = entryButtons().length;
  const texts = entryButtons().map((button) => button.innerText.replace(/\\s+/g, ' '));
  result.firstEntry = texts[0] || '';
  result.secondEntry = texts[1] || '';
  result.hasLimits = /Keeps the last 10 copies per record, up to 5000 entries in total/.test(document.body.innerText);
  entryButtons()[0].click();
  await sleep(80);
  result.selected = selected.slice();
  FFM.unmount();

  // 2. Preview shows the old copy; restore asks for confirmation first.
  const restored = [];
  FFM.mount('RecordHistoryPanel', {
    entries,
    selected: 'RH-5-masterSpecs-SPEC-1',
    selectedMeta: entries[0],
    record: { id: 'SPEC-1', name: 'Length', lsl: 9.5, usl: 10.5 },
    onSelect: () => {},
    onRestore: (id) => restored.push(id),
    onClose: () => {}
  });
  await sleep(250);
  const pre = document.querySelector('dialog, [role="dialog"] pre');
  result.previewJson = pre ? pre.textContent.replace(/\\s+/g, ' ') : '';
  result.hasCopyHeading = /Old copy before Rev #5/.test(document.body.innerText);
  result.changedLine = /Changed: usl, lsl/.test(document.body.innerText);
  const restoreBtn = buttonByText('Restore this copy');
  result.hasRestoreButton = Boolean(restoreBtn);
  if (restoreBtn) restoreBtn.click();
  await sleep(100);
  result.confirmShown = /The current record, or its deletion, will be replaced/.test(document.body.innerText);
  result.restoredBeforeConfirm = restored.length;
  const yesBtn = buttonByText('Yes, restore this copy');
  result.hasConfirmButton = Boolean(yesBtn);
  if (yesBtn) yesBtn.click();
  await sleep(100);
  result.restored = restored.slice();
  FFM.unmount();

  // 3. A blocked sync disables restore and shows the reason.
  FFM.mount('RecordHistoryPanel', {
    entries,
    selected: 'RH-5-masterSpecs-SPEC-1',
    selectedMeta: entries[0],
    record: { id: 'SPEC-1', name: 'Length', lsl: 9.5, usl: 10.5 },
    blockedReason: 'Wait for the current sync to finish.',
    onSelect: () => {}, onRestore: () => {}, onClose: () => {}
  });
  await sleep(250);
  const blockedBtn = buttonByText('Restore this copy');
  result.blockedDisabled = Boolean(blockedBtn && blockedBtn.disabled);
  result.blockedText = /Wait for the current sync to finish/.test(document.body.innerText);
  FFM.unmount();

  // 4. Filters narrow the list by type, action and search text.
  FFM.mount('RecordHistoryPanel', { entries, onSelect: () => {}, onClose: () => {} });
  await sleep(250);
  setSelect(document.querySelector('select[aria-label="Record type"]'), 'products');
  await sleep(120);
  result.typeFiltered = entryButtons().map((button) => button.innerText.replace(/\\s+/g, ' '));
  setSelect(document.querySelector('select[aria-label="Record type"]'), 'ALL');
  setSelect(document.querySelector('select[aria-label="Action"]'), 'deleted');
  await sleep(120);
  result.actionFiltered = entryButtons().map((button) => button.innerText.replace(/\\s+/g, ' '));
  setSelect(document.querySelector('select[aria-label="Action"]'), 'ALL');
  await sleep(80);
  const searchInput = document.querySelector('input[aria-label="Search label or record ID"]');
  const inputSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  inputSetter.call(searchInput, 'Noise');
  searchInput.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(120);
  result.searchFiltered = entryButtons().map((button) => button.innerText.replace(/\\s+/g, ' '));
  inputSetter.call(searchInput, 'no-such-record');
  searchInput.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(120);
  result.noMatches = /No history entries match these filters/.test(document.body.innerText);
  FFM.unmount();

  // 5. One-record mode names the record and offers Show all records.
  const showAllCalls = [];
  FFM.mount('RecordHistoryPanel', {
    filter: { slice: 'products', recordId: 'PROD-1' },
    entries: [entries[2]],
    onShowAll: () => showAllCalls.push(1),
    onSelect: () => {}, onClose: () => {}
  });
  await sleep(250);
  result.oneRecord = /Showing history for one record/.test(document.body.innerText);
  result.oneRecordLabel = /Products · PROD-1 · X4152/.test(document.body.innerText.replace(/\\s+/g, ' '));
  result.noTypeSelectInOneRecord = !document.querySelector('select[aria-label="Record type"]');
  const showAllBtn = buttonByText('Show all records');
  if (showAllBtn) showAllBtn.click();
  await sleep(80);
  result.showAllCalls = showAllCalls.length;
  FFM.unmount();

  result.errors = FFM.errors.slice(0, 3);
  return result;
})()`;

const harness = await buildHarness(['RecordHistoryPanel']);
const server = createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(harness);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await startBrowser(VIEWPORT).catch((error) => {
  console.error(`FAIL rendered change history: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    console.log('SKIP rendered change history: no Chrome or Edge found on this machine');
  } else {
    await browser.navigate(url);
    const result = await browser.evaluate(PROBE);
    assert.ok(!result.error, result.error || 'probe failed');
    assert.equal(result.intro, true, 'panel explains that each save keeps an old copy');
    assert.equal(result.hasLimits, true, 'panel states the agreed limits');
    assert.equal(result.entryCount, 3, 'all history entries are listed');
    assert.match(result.firstEntry, /Length/, 'newest entry is first');
    assert.match(result.firstEntry, /Updated/, 'an updated copy is marked Updated');
    assert.match(result.firstEntry, /Master specs/);
    assert.match(result.firstEntry, /Changed: usl, lsl/);
    assert.match(result.secondEntry, /Deleted/, 'a deleted record copy is marked Deleted');
    assert.match(result.secondEntry, /Customer feedback/);
    assert.deepEqual(result.selected, ['RH-5-masterSpecs-SPEC-1'], 'picking an entry loads that copy');
    assert.match(result.previewJson, /"name": "Length"/, 'the old copy is shown');
    assert.match(result.previewJson, /"usl": 10.5/);
    assert.equal(result.hasCopyHeading, true, 'preview names the revision the copy came from');
    assert.equal(result.changedLine, true, 'preview lists the changed fields');
    assert.equal(result.hasRestoreButton, true, 'restore button is shown');
    assert.equal(result.confirmShown, true, 'restore asks for confirmation');
    assert.equal(result.restoredBeforeConfirm, 0, 'nothing is restored before confirmation');
    assert.equal(result.hasConfirmButton, true, 'confirm button is shown');
    assert.deepEqual(result.restored, ['RH-5-masterSpecs-SPEC-1'], 'confirmation restores the selected copy');
    assert.equal(result.blockedDisabled, true, 'restore is disabled while a sync is running');
    assert.equal(result.blockedText, true, 'the sync wait reason is shown');
    assert.equal(result.typeFiltered.length, 1, 'type filter shows one record type');
    assert.match(result.typeFiltered[0], /X4152/);
    assert.equal(result.actionFiltered.length, 1, 'action filter shows deleted copies only');
    assert.match(result.actionFiltered[0], /X4151 · Noise/);
    assert.equal(result.searchFiltered.length, 1, 'search text filters the list');
    assert.match(result.searchFiltered[0], /X4151 · Noise/);
    assert.equal(result.noMatches, true, 'an empty filter result explains itself');
    assert.equal(result.oneRecord, true, 'one-record mode is named');
    assert.equal(result.oneRecordLabel, true, 'one-record mode names the record type and id');
    assert.equal(result.noTypeSelectInOneRecord, true, 'one-record mode hides the redundant record type filter');
    assert.equal(result.showAllCalls, 1, 'Show all records asks for the full list');
    assert.deepEqual(result.errors, [], 'the panel renders without console errors');
    console.log('PASS rendered change history panel lists, previews and restores old copies');
  }
} finally {
  await browser?.close?.();
  server.close();
  if (server.closeAllConnections) server.closeAllConnections();
}
