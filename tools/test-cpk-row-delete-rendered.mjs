/**
 * Clicking a Cpk spec row's label cell asks before it deletes, and on confirm
 * removes every reading for that variable while leaving the Master Spec and
 * the other rows untouched.
 *
 * Column deletion already asked first; the row label was inert, so this drives
 * the new row modal the way a person would and pins what it removes.
 *
 * Skipped, loudly, when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1440, height: 1000 };

// Demo seeds: enough runs per variant for the demo workspace to build a matrix
// with several context columns instead of a single seed run.
const DEMO = '{ runsPerVariant: 4, readingsPerSpec: 3, seed: 11 }';

/**
 * Sets the demo workspace, mounts <App/> and opens Record -> Cpk. Every probe
 * starts from here, so it enters the view the way a person would.
 */
const BOOT = `
  window.__FFM_DEMO__ = ${DEMO};
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  FFM.mount('App', {});
  await sleep(900);
  const tr = FFM.tr;
  const group = [...document.querySelectorAll('nav button[aria-expanded]')].find(
    (button) => button.textContent.indexOf(tr('nav.record')) >= 0
  );
  if (!group) return { error: 'the Record nav group was not rendered' };
  group.click();
  await sleep(250);
  const item = [...document.querySelectorAll('nav button')].find(
    (button) => button.textContent.trim() === tr('nav.cpk')
  );
  if (!item) return { error: 'the Cpk nav item was not rendered' };
  item.click();
  await sleep(800);
  // A load-time notice (such as the roster entries missing an address) is not
  // part of what this probe measures: dismiss it so the toast assertions below
  // observe only what the probe's own clicks produce.
  const bootNotice = document.querySelector('button[aria-label="Dismiss notification"]');
  if (bootNotice) {
    bootNotice.click();
    await sleep(100);
  }
`;

/**
 * Everything a probe compares: the spec rows and their counted cells, the
 * family rollup, the Master Specs count on its tab, the open dialog and the
 * toast. Cells that carry a provisional star or a reference dagger are not
 * plain numbers and stay out of `cells`.
 */
const SNAPSHOT = `
  const flat = (element) => element.innerText.split(String.fromCharCode(10)).join(' | ');
  const familyHeading = [...document.querySelectorAll('h3')].find(
    (heading) => heading.innerText.toUpperCase().indexOf('FAMILY') >= 0
  );
  if (!familyHeading) return { error: 'no Cpk family section was rendered' };
  const familyText = flat(familyHeading.parentElement.parentElement);
  const afterParen = familyText.split('(')[1];
  const ratio = afterParen ? afterParen.split(')')[0].split('/').map(Number) : null;
  const matrix = document.querySelector('table.table-freeze-first');
  if (!matrix) return { error: 'the Cpk matrix was not rendered' };
  const specTab = [...document.querySelectorAll('button')].find(
    (button) => button.textContent.trim().indexOf(tr('cpkTab.specs')) === 0
  );
  const modal = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-delete-cpk-row-title"]'
  );
  const toastDismiss = document.querySelector('button[aria-label="Dismiss notification"]');
  const rows = [...matrix.querySelectorAll('tbody tr')]
    .map((row) => {
      const labelButton = row.querySelector(
        'td:first-child button[aria-label^="' + tr('cpk.deleteRow') + ':"]'
      );
      if (!labelButton) return null;
      const cells = [...row.querySelectorAll('td button')]
        .filter((button) => button !== labelButton)
        .map((button) => button.innerText.trim())
        .filter((text) => text && !Number.isNaN(Number(text)));
      return { label: labelButton.getAttribute('aria-label'), cells };
    })
    .filter(Boolean);
  return {
    rows,
    green: ratio ? ratio[0] : null,
    total: ratio ? ratio[1] : null,
    specTab: specTab ? specTab.textContent.trim() : null,
    cells: [...matrix.querySelectorAll('tbody td button')]
      .map((button) => button.innerText.trim())
      .filter((text) => text && !Number.isNaN(Number(text))),
    modal: modal
      ? {
          title: (modal.querySelector('h3') || {}).innerText
            ? modal.querySelector('h3').innerText.trim()
            : null,
          text: flat(modal),
          count: Number((modal.innerText.match(/\\d+/) || ['0'])[0]),
          buttons: [...modal.querySelectorAll('button')].map((button) => button.innerText.trim())
        }
      : null,
    toast: toastDismiss
      ? toastDismiss.parentElement.innerText.split(String.fromCharCode(10)).join(' | ')
      : null,
    errors: window.__FFM.errors.slice(0, 3)
  };
`;

const FIRST_SNAPSHOT = `(async () => { ${BOOT} ${SNAPSHOT} })()`;

/**
 * Opens the confirmation dialog on the first spec row that holds a counted
 * reading (a plain number: no provisional star, no reference dagger).
 */
const OPEN_ROW = `
  const before = (() => { ${SNAPSHOT} })();
  if (before.error) return before;
  const target = before.rows.filter((row) => row.cells.length > 0)[0];
  if (!target) return { error: 'no counted Cpk row was rendered' };
  const button = [...document.querySelectorAll('tbody td:first-child button[aria-label]')].find(
    (candidate) => candidate.getAttribute('aria-label') === target.label
  );
  if (!button) return { error: 'the chosen row has no delete button' };
  button.click();
  await sleep(500);
  return {
    before,
    open: (() => { ${SNAPSHOT} })(),
    label: target.label,
    value: target.cells[0],
    rowCells: target.cells.length
  };
`;

/** Cancel must leave the matrix exactly as it was, with no toast. */
const CANCEL_PROBE = `(async () => {
  ${BOOT}
  const opened = await (async () => { ${OPEN_ROW} })();
  if (opened.error) return opened;
  const dialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-delete-cpk-row-title"]'
  );
  if (!dialog) return { error: 'the confirmation dialog was not rendered' };
  const cancel = [...dialog.querySelectorAll('button')].find(
    (button) => button.innerText.trim() === tr('ui.cancel')
  );
  if (!cancel) return { error: 'the confirmation dialog has no Cancel button' };
  cancel.click();
  await sleep(400);
  return { opened, after: (() => { ${SNAPSHOT} })() };
})()`;

/** Confirm deletes the row's readings and reports the count in a toast. */
const CONFIRM_PROBE = `(async () => {
  ${BOOT}
  const opened = await (async () => { ${OPEN_ROW} })();
  if (opened.error) return opened;
  const dialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-delete-cpk-row-title"]'
  );
  if (!dialog) return { error: 'the confirmation dialog was not rendered' };
  const confirm = [...dialog.querySelectorAll('button')].find(
    (button) => button.innerText.trim() === tr('cpk.deleteRowConfirm')
  );
  if (!confirm) return { error: 'the confirmation dialog has no Delete button' };
  confirm.click();
  await sleep(600);
  return { opened, after: (() => { ${SNAPSHOT} })() };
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
  console.error(`FAIL rendered Cpk row delete: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered Cpk row delete: no Chrome or Edge found on this machine');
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
      const initial = await browser.evaluate(FIRST_SNAPSHOT);
      if (initial?.error) throw new Error(initial.error);
      if (initial.errors?.length) throw new Error(`console errors: ${initial.errors.join(' | ')}`);

      await browser.navigate(url);
      const cancelled = await browser.evaluate(CANCEL_PROBE);
      if (cancelled?.error) throw new Error(cancelled.error);
      if (cancelled.opened?.error) throw new Error(cancelled.opened.error);
      if (cancelled.after?.error) throw new Error(cancelled.after.error);
      if (cancelled.after?.errors?.length) throw new Error(`console errors: ${cancelled.after.errors.join(' | ')}`);

      await browser.navigate(url);
      const confirmed = await browser.evaluate(CONFIRM_PROBE);
      if (confirmed?.error) throw new Error(confirmed.error);
      if (confirmed.opened?.error) throw new Error(confirmed.opened.error);
      if (confirmed.after?.error) throw new Error(confirmed.after.error);
      if (confirmed.after?.errors?.length) throw new Error(`console errors: ${confirmed.after.errors.join(' | ')}`);

      test('the matrix starts with one delete button per spec row and no dialog', () => {
        assert.ok(initial.rows.length > 1, `only ${initial.rows.length} spec rows rendered`);
        assert.equal(
          new Set(initial.rows.map((row) => row.label)).size,
          initial.rows.length,
          'two rows share a delete label'
        );
        assert.equal(initial.modal, null, 'the confirmation dialog rendered before any delete');
        assert.equal(initial.toast, null, 'a toast rendered before any delete');
        assert.ok(initial.total > 0, 'the family rollup has no counted cells to compare against');
        assert.ok(initial.specTab, 'the Master Specs tab was not rendered');
        assert.ok(initial.cells.length > 0, 'no counted reading was rendered');
      });

      test('the row label asks before anything is deleted', () => {
        assert.ok(cancelled.opened.open.modal, 'clicking the row label did not open the confirmation dialog');
        assert.equal(
          cancelled.opened.open.modal.title,
          'Delete Cpk row',
          `the dialog title read "${cancelled.opened.open.modal.title}"`
        );
        assert.ok(
          cancelled.opened.open.modal.count > 0,
          `the dialog reported ${cancelled.opened.open.modal.count} readings`
        );
        assert.ok(
          cancelled.opened.open.modal.buttons.includes('Delete row'),
          `the dialog buttons were ${JSON.stringify(cancelled.opened.open.modal.buttons)}`
        );
        assert.ok(
          cancelled.opened.open.modal.buttons.includes('Cancel'),
          `the dialog buttons were ${JSON.stringify(cancelled.opened.open.modal.buttons)}`
        );
        assert.deepEqual(
          cancelled.opened.open.rows,
          cancelled.opened.before.rows,
          'opening the dialog changed the rows'
        );
        assert.deepEqual(
          cancelled.opened.open.cells,
          cancelled.opened.before.cells,
          'opening the dialog changed the readings'
        );
      });

      test('Cancel leaves the matrix exactly as it was', () => {
        assert.equal(cancelled.after.modal, null, 'Cancel left the dialog open');
        assert.deepEqual(cancelled.after.rows, cancelled.opened.before.rows, 'Cancel removed a row');
        assert.deepEqual(cancelled.after.cells, cancelled.opened.before.cells, 'Cancel changed the readings');
        assert.equal(cancelled.after.total, cancelled.opened.before.total, 'Cancel changed the family rollup');
        assert.ok(
          cancelled.after.cells.includes(cancelled.opened.value),
          `Cancel lost the reading (${cancelled.opened.value}) it should have kept`
        );
        assert.equal(cancelled.after.toast, null, `Cancel still showed a toast: ${cancelled.after.toast}`);
      });

      test('Confirm removes the row, its readings, and nothing else', () => {
        const { before } = confirmed.opened;
        const { after } = confirmed;
        assert.equal(
          after.rows.length,
          before.rows.length - 1,
          `${after.rows.length} rows after deleting one of ${before.rows.length}`
        );
        assert.ok(
          !after.rows.some((row) => row.label === confirmed.opened.label),
          `the deleted row still has its delete button (${confirmed.opened.label})`
        );
        for (const label of before.rows
          .map((row) => row.label)
          .filter((entry) => entry !== confirmed.opened.label)) {
          assert.ok(
            after.rows.some((row) => row.label === label),
            `${label} disappeared with the deleted row`
          );
        }
        assert.equal(
          after.cells.length,
          before.cells.length - confirmed.opened.rowCells,
          `the matrix kept ${after.cells.length} readings, expected ${before.cells.length - confirmed.opened.rowCells}`
        );
        assert.equal(after.modal, null, 'the dialog stayed open after Confirm');
        assert.equal(after.specTab, before.specTab, 'deleting a row changed the Master Specs count');
      });

      test('the family rollup drops the readings the dialog counted', () => {
        assert.ok(
          confirmed.after.total < confirmed.opened.before.total,
          `the rollup still counts ${confirmed.after.total} readings, down from ${confirmed.opened.before.total}`
        );
        assert.ok(
          confirmed.after.green <= confirmed.opened.before.green,
          'the green count rose after deleting a row'
        );
      });

      test('the toast reports the row deleted and how many readings went', () => {
        const toast = confirmed.after.toast || '';
        assert.ok(
          toast.indexOf('Deleted Cpk row') >= 0,
          `the toast read "${toast}"`
        );
        assert.ok(
          toast.indexOf(`${confirmed.opened.open.modal.count} reading(s)`) >= 0,
          `the toast read "${toast}", the dialog counted ${confirmed.opened.open.modal.count}`
        );
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered Cpk row delete: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
