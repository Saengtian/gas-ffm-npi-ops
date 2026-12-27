/**
 * Rendered check for the workspace-wide defect picture cap in the add modal:
 * a picture that would push the total across all defect modes over 2 MB is
 * refused, while a picture within the remaining space is accepted.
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
  const pngBytes = Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII='),
    (char) => char.charCodeAt(0)
  );
  const imageFile = (name) => new File([pngBytes], name, { type: 'image/png' });
  const upload = async () => {
    const input = document.getElementById('add-defect-mode-pictures');
    const transfer = new DataTransfer();
    transfer.items.add(imageFile('one.png'));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 60 && !document.querySelector('img[alt="Pictures"]') && !alertText(); i += 1) await sleep(100);
    await sleep(100);
  };

  // 1. Existing modes already use the whole 2 MB workspace cap.
  const cap = 2 * 1024 * 1024;
  const big = 'x'.repeat(200000);
  const fullMode = (id, code, name) => ({
    id, code, name, station: 'Fan Assembly',
    pictures: [big, big, big, big, 'y'.repeat(100000)]
  });
  const saved = [];
  FFM.mount('AddDefectModeModal', {
    initialCode: 'DM-010',
    initialStation: 'Fan Assembly',
    stations: ['Fan Assembly', 'Final Inspection (OQC)'],
    existingModes: [
      fullMode('m1', 'DM-001', 'One'),
      fullMode('m2', 'DM-002', 'Two'),
      { id: 'm3', code: 'DM-003', name: 'Three', station: 'Fan Assembly', pictures: [big, 'z'.repeat(cap - 2000000 - 20)] }
    ],
    onClose: () => {},
    onSave: (form) => saved.push(form)
  });
  await sleep(250);
  await typeInto(document.getElementById('add-defect-mode-name'), 'Blocked Mode');
  await choose(document.getElementById('add-defect-mode-station'), 'Fan Assembly');
  await upload();
  result.blockedError = alertText();
  result.blockedPreviewCount = document.querySelectorAll('img[alt="Pictures"]').length;
  result.blockedSavedCount = saved.length;
  result.blockedErrors = FFM.errors.slice(0, 3);
  FFM.unmount();

  // 2. With room left under the cap, the same picture is accepted.
  const roomySaved = [];
  FFM.mount('AddDefectModeModal', {
    initialCode: 'DM-011',
    initialStation: 'Fan Assembly',
    stations: ['Fan Assembly', 'Final Inspection (OQC)'],
    existingModes: [fullMode('m1', 'DM-001', 'One')],
    onClose: () => {},
    onSave: (form) => roomySaved.push(form)
  });
  await sleep(250);
  await typeInto(document.getElementById('add-defect-mode-name'), 'Allowed Mode');
  await choose(document.getElementById('add-defect-mode-station'), 'Fan Assembly');
  await upload();
  result.roomyError = alertText();
  result.roomyPreviewCount = document.querySelectorAll('img[alt="Pictures"]').length;
  const roomyForm = document.querySelector('form[aria-labelledby="dialog-add-defect-mode-title"]');
  roomyForm.querySelector('button[type="submit"]').click();
  await sleep(120);
  result.roomySaved = roomySaved.map((form) => ({
    code: form.code,
    name: form.name,
    station: form.station,
    pictureCount: Array.isArray(form.pictures) ? form.pictures.length : -1
  }));
  result.roomyErrors = FFM.errors.slice(0, 3);
  FFM.unmount();

  return result;
})()`;

const harness = await buildHarness(['AddDefectModeModal']);
const server = createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(harness);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await startBrowser(VIEWPORT).catch((error) => {
  console.error(`FAIL rendered defect picture workspace cap: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (browser) {
    await browser.navigate(url);
    const result = await browser.evaluate(PROBE);
    assert.equal(result.blockedError, 'Pictures across all defect modes must stay under 2 MB in total.', 'upload over the workspace cap is refused');
    assert.equal(result.blockedPreviewCount, 0, 'refused picture is not previewed');
    assert.equal(result.blockedSavedCount, 0, 'refused picture is not saved');
    assert.deepEqual(result.blockedErrors, [], 'modal renders without errors at the cap');
    assert.equal(result.roomyError, '', 'upload under the workspace cap has no error');
    assert.equal(result.roomyPreviewCount, 1, 'allowed picture is previewed');
    assert.deepEqual(result.roomySaved, [
      { code: 'DM-011', name: 'Allowed Mode', station: 'Fan Assembly', pictureCount: 1 }
    ], 'mode under the workspace cap saves with its picture');
    assert.deepEqual(result.roomyErrors, [], 'modal renders without errors under the cap');
    console.log('PASS rendered defect picture workspace cap');
  }
} catch (error) {
  console.error(`FAIL rendered defect picture workspace cap: ${error.message}`);
  process.exitCode = 1;
} finally {
  await browser?.close?.();
  server.close();
  if (server.closeAllConnections) server.closeAllConnections();
}
