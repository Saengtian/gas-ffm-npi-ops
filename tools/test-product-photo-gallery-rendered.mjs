/**
 * Clicking a product card's profile photo opens a popup with all its photos.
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
  const photoUrls = [
    'https://example.com/fan-front.jpg',
    'https://drive.google.com/file/d/1AbC_dEf/view?usp=sharing',
    'https://example.com/fan-side.jpg'
  ];
  const products = [
    {
      id: 'p1', model: 'X4151', familyGroup: 'MB14"', pl: '', pe: '',
      description: '', characteristics: '', weight: '',
      photoUrls,
      profilePhotoUrl: photoUrls[1]
    },
    {
      id: 'p2', model: 'X4152', familyGroup: 'MB16"', pl: '', pe: '',
      description: '', characteristics: '', weight: '',
      photoUrls: [], profilePhotoUrl: ''
    }
  ];
  FFM.mount('ProductMasterView', {
    products,
    usageByModel: {},
    members: [],
    canEdit: true,
    onSave: () => ({ ok: true }),
    onDelete: () => true
  });
  await sleep(250);
  result.cardPhotoButtons = document.querySelectorAll('button[aria-label^="View all photos of"]').length;
  result.cardProfileSrc = (document.querySelector('button[aria-label="View all photos of X4151"] img') || {}).src || '';
  result.productWithoutPhotoHasButton = Boolean(document.querySelector('button[aria-label="View all photos of X4152"]'));
  const openButton = document.querySelector('button[aria-label="View all photos of X4151"]');
  if (openButton) openButton.click();
  await sleep(200);
  const dialog = document.querySelector('[role="dialog"][aria-label="Photos of X4151"]');
  result.dialogHeading = dialog ? dialog.querySelector('h3').innerText.trim() : '';
  result.gallerySrcs = dialog ? [...dialog.querySelectorAll('img')].map((img) => img.getAttribute('src')) : [];
  const close = dialog ? dialog.querySelector('button[aria-label="Close photos"]') : null;
  if (close) close.click();
  await sleep(150);
  result.dialogClosed = !document.querySelector('[role="dialog"][aria-label="Photos of X4151"]');
  result.errors = FFM.errors.slice(0, 2);
  FFM.unmount();
  return result;
})()`;

const harness = await buildHarness(['ProductMasterView']);
const server = createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(harness);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await startBrowser(VIEWPORT).catch((error) => {
  console.error(`FAIL rendered product photo gallery: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    console.log('SKIP rendered product photo gallery: no Chrome or Edge found on this machine');
  } else {
    await browser.navigate(url);
    const result = await browser.evaluate(PROBE);
    assert.ok(!result.error, result.error || 'probe failed');
    assert.equal(result.cardPhotoButtons, 1, 'only the product with a profile photo has a photo button');
    assert.equal(result.cardProfileSrc, 'https://drive.google.com/thumbnail?id=1AbC_dEf&sz=w400', 'the card shows the profile photo');
    assert.equal(result.productWithoutPhotoHasButton, false, 'a product with no photos shows no photo button');
    assert.equal(result.dialogHeading, 'Photos of X4151', 'the popup names the product');
    assert.deepEqual(
      result.gallerySrcs,
      [
        'https://example.com/fan-front.jpg',
        'https://drive.google.com/thumbnail?id=1AbC_dEf&sz=w400',
        'https://example.com/fan-side.jpg'
      ],
      'the popup shows all product photos'
    );
    assert.equal(result.dialogClosed, true, 'the close button closes the popup');
    assert.deepEqual(result.errors, [], 'the card and popup render without errors');
    console.log('PASS clicking the profile photo opens a popup with all product photos');
  }
} finally {
  await browser?.close?.();
  server.close();
  if (server.closeAllConnections) server.closeAllConnections();
}
