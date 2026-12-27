/**
 * Edit Master Specification has a Disable Cpk button. Disabling hides that CTQ
 * from the Process Capability (Cpk) Matrix and keeps its readings and its Master
 * Specification. On the Master Specifications tab the spec is marked "No CTQ";
 * its edit modal then offers Enable Cpk, which brings the row and readings back.
 *
 * Fails loudly when no Chromium is installed., when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1440, height: 1000 };
const DEMO = '{ runsPerVariant: 4, readingsPerSpec: 3, seed: 11 }';

const BOOT = `
  window.__FFM_DEMO__ = ${DEMO};
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  FFM.mount('App', {});
  await sleep(900);
  const tr = FFM.tr;
  const group = document.querySelector('[data-nav-group="record"]');
  if (!group) return { error: 'the Record nav group was not rendered' };
  const item = [...document.querySelectorAll('nav button')].find(
    (button) => button.textContent.trim() === tr('nav.cpk')
  );
  if (!item) return { error: 'the Cpk nav item was not rendered' };
  item.click();
  await sleep(800);
  const bootNotice = document.querySelector('button[aria-label="Dismiss notification"]');
  if (bootNotice) {
    bootNotice.click();
    await sleep(100);
  }
`;

const SNAPSHOT = `
  const matrix = document.querySelector('table.table-freeze-first');
  const specTab = [...document.querySelectorAll('button')].find(
    (button) => button.textContent.trim().indexOf(tr('cpkTab.specs')) === 0
  );
  const modal = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-master-spec-modal-title"]'
  );
  const toastDismiss = document.querySelector('button[aria-label="Dismiss notification"]');
  const rowPrefix = tr('cpk.editSpec') + ':';
  const rows = matrix
    ? [...matrix.querySelectorAll('tbody tr')]
        .map((row) => {
          const labelButton = row.querySelector('td:first-child button[aria-label]');
          if (!labelButton || labelButton.getAttribute('aria-label').indexOf(rowPrefix) !== 0) return null;
          const cells = [...row.querySelectorAll('td button')]
            .filter((button) => button !== labelButton)
            .map((button) => button.innerText.trim())
            .filter((text) => text && !Number.isNaN(Number(text)));
          return { label: labelButton.getAttribute('aria-label'), cells };
        })
        .filter(Boolean)
    : [];
  return {
    rows,
    cells: matrix
      ? [...matrix.querySelectorAll('tbody td button')]
          .map((button) => button.innerText.trim())
          .filter((text) => text && !Number.isNaN(Number(text)))
      : [],
    specCount: specTab ? Number((specTab.textContent.match(/\\((\\d+)\\)/) || [])[1]) : null,
    modal: modal
      ? {
          title: (modal.querySelector('h3') || {}).innerText
            ? modal.querySelector('h3').innerText.trim()
            : null,
          buttons: [...modal.querySelectorAll('button')].map((button) => button.innerText.trim())
        }
      : null,
    toast: toastDismiss
      ? toastDismiss.parentElement.innerText.split(String.fromCharCode(10)).join(' | ')
      : null,
    errors: window.__FFM.errors.slice(0, 3)
  };
`;

const PROBE = `(async () => {
  ${BOOT}
  const snapshot = () => { ${SNAPSHOT} };
  const before = snapshot();
  const target = before.rows.filter((row) => row.cells.length > 0)[0];
  if (!target) return { error: 'no counted Cpk row was rendered' };
  const targetButton = [...document.querySelectorAll('tbody td:first-child button[aria-label]')].find(
    (button) => button.getAttribute('aria-label') === target.label
  );
  if (!targetButton) return { error: 'the chosen row has no Edit Master Specification button' };
  targetButton.click();
  await sleep(450);
  const opened = snapshot();
  const name = target.label.split(': ').slice(1).join(': ').split(' · ').slice(0, -1).join(' · ');
  const code = target.label.split(' · ').slice(-1)[0];

  const dialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-master-spec-modal-title"]'
  );
  if (!dialog) return { error: 'Edit Master Specification did not open' };
  const disable = [...dialog.querySelectorAll('button')].find(
    (button) => button.innerText.trim() === tr('spec.disableCpk')
  );
  if (!disable) return { error: 'Edit Master Specification has no Disable Cpk button' };
  disable.click();
  await sleep(650);
  const disabled = snapshot();

  const specsTab = [...document.querySelectorAll('button')].find(
    (button) => button.textContent.trim().indexOf(tr('cpkTab.specs')) === 0
  );
  if (!specsTab) return { error: 'the Master Specifications tab was not rendered' };
  specsTab.click();
  await sleep(500);
  const specRow = [...document.querySelectorAll('table tbody tr')].find((row) =>
    row.innerText.includes(code)
  );
  if (!specRow) return { error: 'the disabled spec is missing from the Master Specifications tab' };
  const specRowText = specRow.innerText.split(String.fromCharCode(10)).join(' | ');
  const editSpec = specRow.querySelector('button[aria-label^="Edit master specification"]');
  if (!editSpec) return { error: 'the disabled spec row has no edit button' };
  editSpec.click();
  await sleep(450);
  const disabledModal = snapshot();
  const disabledDialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-master-spec-modal-title"]'
  );
  if (!disabledDialog) return { error: 'Edit Master Specification did not reopen for the disabled spec' };
  const enable = [...disabledDialog.querySelectorAll('button')].find(
    (button) => button.innerText.trim() === tr('spec.enableCpk')
  );
  if (!enable) return { error: 'the disabled spec modal has no Enable Cpk button' };
  enable.click();
  await sleep(650);
  const enabled = snapshot();
  const matrixTab = [...document.querySelectorAll('button')].find(
    (button) => button.textContent.trim().indexOf(tr('cpkTab.transposed')) === 0
  );
  if (!matrixTab) return { error: 'the Station × Variable tab was not rendered' };
  matrixTab.click();
  await sleep(550);
  const restored = snapshot();

  return {
    before,
    target,
    name,
    disabledToast: tr('spec.cpkDisabledToast', { name }),
    opened,
    disabled,
    specRowText,
    disabledModal,
    enabled,
    restored
  };
})()`;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

const browser = await startBrowser(VIEWPORT).catch((error) => {
  console.error(`FAIL rendered disable Cpk: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered disable Cpk: no Chrome or Edge found on this machine');
  } else {
    const harness = await buildHarness(['App']);
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(harness);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/`;

    try {
      await browser.navigate(url);
      const result = await browser.evaluate(PROBE);
      if (result?.error) throw new Error(result.error);
      if (result.restored?.errors?.length) throw new Error(`console errors: ${result.restored.errors.join(' | ')}`);

      test('the Edit Master Specification modal shows Disable Cpk for a matrix variable', () => {
        assert.ok(result.opened.modal, 'Edit Master Specification did not open');
        assert.equal(result.opened.modal.title, 'Edit Master Specification');
        assert.ok(
          result.opened.modal.buttons.includes('Disable Cpk'),
          `the modal buttons were ${JSON.stringify(result.opened.modal.buttons)}`
        );
      });

      test('Disable Cpk closes the modal and hides the row from the matrix without deleting data', () => {
        assert.equal(result.disabled.modal, null, 'Disable Cpk left the modal open');
        assert.ok(
          !result.disabled.rows.some((row) => row.label === result.target.label),
          `the disabled spec still has a matrix row (${result.target.label})`
        );
        assert.equal(
          result.disabled.rows.length,
          result.before.rows.length - 1,
          `${result.disabled.rows.length} rows after disabling one of ${result.before.rows.length}`
        );
        assert.equal(
          result.disabled.specCount,
          result.before.specCount,
          'Disable Cpk changed the Master Specifications count'
        );
        assert.ok(
          result.disabled.toast && result.disabled.toast.includes(result.disabledToast),
          `the toast read ${JSON.stringify(result.disabled.toast)}`
        );
      });

      test('the disabled spec stays in Master Specifications marked No CTQ with Enable Cpk', () => {
        assert.ok(
          result.specRowText.includes('No CTQ'),
          `the spec row did not show the No CTQ badge: ${result.specRowText}`
        );
        assert.ok(result.disabledModal.modal, 'Edit Master Specification did not reopen');
        assert.ok(
          result.disabledModal.modal.buttons.includes('Enable Cpk'),
          `the disabled modal buttons were ${JSON.stringify(result.disabledModal.modal.buttons)}`
        );
      });

      test('Enable Cpk restores the matrix row and its readings', () => {
        assert.equal(result.enabled.modal, null, 'Enable Cpk left the modal open');
        assert.ok(
          result.restored.rows.some((row) => row.label === result.target.label),
          `the enabled spec did not return to the matrix (${result.target.label})`
        );
        const restoredRow = result.restored.rows.find((row) => row.label === result.target.label);
        assert.deepEqual(
          restoredRow.cells,
          result.target.cells,
          'the restored row lost its Cpk readings'
        );
        assert.deepEqual(
          result.restored.cells,
          result.before.cells,
          'enabling Cpk did not restore the matrix readings'
        );
        assert.equal(result.restored.specCount, result.before.specCount);
      });
    } finally {
      server.close();
    }
  }
} finally {
  if (browser) browser.close();
}
