/**
 * Rendered check for Program Setup & Products: the standalone Initialize
 * Program section is gone, and the Edit Product modal contains the Initialize
 * Program form prefilled from the product.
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
  const products = [
    { id: 'p1', model: 'X4151', familyGroup: 'MB14"', pl: '', pe: '', description: '', characteristics: '', weight: '', photoUrl: '' },
    { id: 'p2', model: 'X4152', familyGroup: 'MB16"', pl: '', pe: '', description: '', characteristics: '', weight: '', photoUrl: '' }
  ];
  const created = [];
  const props = {
    products,
    usageByModel: {},
    members: [],
    canEdit: true,
    onSave: () => ({ ok: true }),
    onDelete: () => true,
    onCreateProgram: (form) => created.push({ model: form.model, familyGroup: form.familyGroup, leader: form.leader })
  };

  // 1. Products switch between board cards and table rows.
  FFM.mount('ProductMasterView', props);
  await sleep(250);
  result.boardCards = document.querySelectorAll('article').length;
  [...document.querySelectorAll('button')].find((b) => b.innerText.trim().toLowerCase() === 'table').click();
  await sleep(150);
  result.tableRows = document.querySelectorAll('table tbody tr').length;
  result.tableHasWeight = document.querySelectorAll('table thead th').length === 8;
  result.tableShowsModel = (document.querySelector('table tbody tr') || {}).innerText || '';
  [...document.querySelectorAll('button')].find((b) => b.innerText.trim().toLowerCase() === 'board').click();
  await sleep(150);
  result.boardCardsAgain = document.querySelectorAll('article').length;
  FFM.unmount();

  // 2. Product modal: Add Product has no Initialize Program section.
  FFM.mount('ProductMasterView', props);
  await sleep(250);
  [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Add Product').click();
  await sleep(150);
  result.addHasInit = Boolean(document.querySelector('[role="dialog"] h4'));
  FFM.unmount();

  // 2. Product modal: Edit Product combines the Initialize Program form.
  FFM.mount('ProductMasterView', props);
  await sleep(250);
  document.querySelector('button[title="Edit X4151"]').click();
  await sleep(200);
  const dialog = document.querySelector('[role="dialog"]');
  result.editWidth = dialog ? dialog.className : '';
  const heading = dialog ? [...dialog.querySelectorAll('h4')].map((h) => h.innerText.trim()) : [];
  result.editHeadings = heading;
  const initSection = dialog ? dialog.querySelector('h4').closest('.rounded-xl') : null;
  const modelInput = initSection ? initSection.querySelector('input[aria-label="Model Code"]') : null;
  result.initModel = modelInput ? modelInput.value : null;
  result.initFamily = initSection ? initSection.querySelectorAll('select')[1].value : null;
  const initButton = dialog
    ? [...dialog.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Initialize Program')
    : null;
  result.hasInitButton = Boolean(initButton);
  if (initButton) {
    initButton.click();
    await sleep(200);
  }
  result.created = created.slice();
  result.dialogClosed = !document.querySelector('[role="dialog"]');
  result.editErrors = FFM.errors.slice(0, 2);
  FFM.unmount();

  // 3. Program Setup page: only Products remains; no standalone Initialize form.
  created.length = 0;
  FFM.mount('ProgramSetupPage', {
    onCreateProgram: props.onCreateProgram,
    products,
    usageByModel: {},
    teamMembers: [],
    canEdit: true,
    onSaveProduct: props.onSave,
    onDeleteProduct: props.onDelete
  });
  await sleep(300);
  result.pageHasStandaloneInit = [...document.querySelectorAll('h3')].some((h) => h.innerText.trim().toLowerCase() === 'initialize npi program (pen-81-0002)');
  result.pageHasProducts = [...document.querySelectorAll('h3')].some((h) => h.innerText.trim().toLowerCase() === 'products');
  document.querySelector('button[title="Edit X4152"]').click();
  await sleep(200);
  const pageDialog = document.querySelector('[role="dialog"]');
  result.pageModalHasInit = Boolean(pageDialog && pageDialog.querySelector('h4'));
  const pageInitSection = pageDialog ? pageDialog.querySelector('h4').closest('.rounded-xl') : null;
  result.pageModalModel = pageInitSection ? pageInitSection.querySelector('input[aria-label="Model Code"]').value : null;
  result.pageModalFamily = pageInitSection ? pageInitSection.querySelectorAll('select')[1].value : null;
  const pageInitButton = pageDialog
    ? [...pageDialog.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Initialize Program')
    : null;
  if (pageInitButton) {
    pageInitButton.click();
    await sleep(200);
  }
  result.pageCreated = created.slice();
  result.pageErrors = FFM.errors.slice(0, 2);
  FFM.unmount();

  return result;
})()`;

const harness = await buildHarness(['ProductMasterView', 'ProgramSetupPage']);
const server = createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(harness);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await startBrowser(VIEWPORT).catch((error) => {
  console.error(`FAIL rendered product init program: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    console.log('SKIP rendered product init program: no Chrome or Edge found on this machine');
  } else {
    await browser.navigate(url);
    const result = await browser.evaluate(PROBE);
    assert.ok(!result.error, result.error || 'probe failed');
    assert.equal(result.boardCards, 2, 'Products opens as a board with one card per product');
    assert.equal(result.tableRows, 2, 'Table view shows one row per product');
    assert.equal(result.tableHasWeight, true, 'Table view has the product columns');
    assert.match(result.tableShowsModel, /X4151/, 'Table view shows the product model');
    assert.equal(result.boardCardsAgain, 2, 'Board view switches back to cards');
    assert.equal(result.addHasInit, false, 'Add Product does not show Initialize Program');
    assert.ok(result.editWidth.includes('max-w-2xl'), 'Edit Product modal widens to hold the program form');
    assert.deepEqual(result.editHeadings.map((h) => h.toLowerCase()), ['initialize program'], 'Edit Product modal has the Initialize Program heading');
    assert.equal(result.initModel, 'X4151', 'program form starts with the product model');
    assert.equal(result.initFamily, 'MB14"', 'program form starts with the product family');
    assert.equal(result.hasInitButton, true, 'Initialize Program button is in the Edit Product modal');
    assert.deepEqual(result.created, [{ model: 'X4151', familyGroup: 'MB14"', leader: 'Saengtian N.' }], 'Initialize Program creates the program from the modal');
    assert.equal(result.dialogClosed, true, 'the modal closes after initializing the program');
    assert.deepEqual(result.editErrors, [], 'product modal renders without errors');

    assert.equal(result.pageHasStandaloneInit, false, 'Program Setup page no longer shows the standalone Initialize Program form');
    assert.equal(result.pageHasProducts, true, 'Program Setup page keeps the Products list');
    assert.equal(result.pageModalHasInit, true, 'Edit Product on Program Setup opens the combined modal');
    assert.equal(result.pageModalModel, 'X4152', 'Program Setup modal uses the edited product model');
    assert.equal(result.pageModalFamily, 'MB16"', 'Program Setup modal uses the edited product family');
    assert.deepEqual(result.pageCreated, [{ model: 'X4152', familyGroup: 'MB16"', leader: 'Saengtian N.' }], 'Program Setup modal initializes the program');
    assert.deepEqual(result.pageErrors, [], 'Program Setup page renders without errors');
    console.log('PASS rendered Edit Product modal includes Initialize Program');
  }
} finally {
  await browser?.close?.();
  server.close();
  if (server.closeAllConnections) server.closeAllConnections();
}
