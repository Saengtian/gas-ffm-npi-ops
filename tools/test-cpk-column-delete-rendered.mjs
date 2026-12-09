/**
 * Deleting a Cpk column is permanent, so only a real browser can prove the
 * contract the confirmation dialog makes: the column header asks first, Cancel
 * leaves the matrix untouched, Confirm removes that column's readings and
 * nothing else, and the Master Specs behind the matrix stay.
 *
 * The old view hid columns and offered a restore chip, so this test replaces
 * the hide/restore probes: there is no restore button any more, and the count
 * the dialog shows has to reach the toast that reports what was deleted.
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
 * Everything a probe compares: the family rollup, the per-column delete
 * buttons, the counted readings, the Master Specs count on its tab, the open
 * dialog and the toast. Cells that carry a provisional star or a reference
 * dagger are not plain numbers and stay out of `cells`.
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
    '[role="dialog"][aria-labelledby="dialog-delete-cpk-column-title"]'
  );
  const toastDismiss = document.querySelector('button[aria-label="Dismiss notification"]');
  const deleteLabels = [...matrix.querySelectorAll('thead tr:last-child th')]
    .map((cell) => cell.querySelector('button[aria-label]'))
    .filter(Boolean)
    .map((button) => button.getAttribute('aria-label'));
  const headerLabels = [...matrix.querySelectorAll('thead tr:last-child th')].map((cell) => ({
    text: cell.innerText.trim(),
    context: cell.querySelector('button[aria-label]')?.getAttribute('aria-label') || ''
  }));
  return {
    familyText,
    headerLabels,
    green: ratio ? ratio[0] : null,
    total: ratio ? ratio[1] : null,
    specTab: specTab ? specTab.textContent.trim() : null,
    columns: deleteLabels,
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
 * Opens the confirmation dialog on the column that holds the first counted
 * reading (a plain number: no provisional star, no reference dagger), so the
 * probe follows a reading that actually counts towards the rollup.
 */
const OPEN_DIALOG = `
  const before = (() => { ${SNAPSHOT} })();
  if (before.error) return before;
  const cellButton = [...document.querySelectorAll('tbody td button')].find((button) => {
    const text = button.innerText.trim();
    return text && !Number.isNaN(Number(text)) && text.indexOf('*') < 0 && text.indexOf(String.fromCharCode(8224)) < 0;
  });
  if (!cellButton) return { error: 'no counted Cpk cell was rendered' };
  const cell = cellButton.closest('td');
  const row = cell.closest('tr');
  // The label cell sits at index 0 of a body row; the column headers hold only
  // context columns, so the column position is the index minus one.
  const columnIndex = [...row.children].indexOf(cell) - 1;
  const table = cellButton.closest('table');
  const headRow = table.querySelector('thead tr:last-child');
  const deleteButton = headRow.children[columnIndex].querySelector(
    'button[aria-label^="' + tr('cpk.deleteColumn') + ':"]'
  );
  if (!deleteButton) return { error: 'no delete button on the counted column' };
  const value = cellButton.innerText.trim();
  const label = deleteButton.getAttribute('aria-label');
  deleteButton.click();
  await sleep(500);
  return { before, open: (() => { ${SNAPSHOT} })() , value, label };
`;

/** Cancel must leave the matrix exactly as it was, with no toast. */
const CANCEL_PROBE = `(async () => {
  ${BOOT}
  const state = (async () => { ${OPEN_DIALOG} })();
  const opened = await state;
  if (opened.error) return opened;
  const dialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-delete-cpk-column-title"]'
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

/** Confirm deletes the column, its readings, and reports the count in a toast. */
const CONFIRM_PROBE = `(async () => {
  ${BOOT}
  const opened = await (async () => { ${OPEN_DIALOG} })();
  if (opened.error) return opened;
  const dialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-delete-cpk-column-title"]'
  );
  if (!dialog) return { error: 'the confirmation dialog was not rendered' };
  const confirm = [...dialog.querySelectorAll('button')].find(
    (button) => button.innerText.trim() === tr('cpk.deleteColumnConfirm')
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
  console.error(`FAIL rendered Cpk column delete: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered Cpk column delete: no Chrome or Edge found on this machine');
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

      test('the matrix starts with one delete button per context column and no dialog', () => {
        assert.ok(initial.columns.length > 1, `only ${initial.columns.length} columns rendered`);
        assert.equal(new Set(initial.columns).size, initial.columns.length, 'two columns share a delete label');
        assert.equal(initial.modal, null, 'the confirmation dialog rendered before any delete');
        assert.equal(initial.toast, null, 'a toast rendered before any delete');
        assert.ok(initial.total > 0, 'the family rollup has no counted cells to compare against');
        assert.ok(initial.specTab, 'the Master Specs tab was not rendered');
        assert.ok(initial.cells.length > 0, 'no counted reading was rendered');
      });

      test('each column header reads as ConfigSide and deletes when clicked', () => {
        assert.ok(initial.headerLabels.length > 0, 'no column headers rendered');
        for (const header of initial.headerLabels) {
          const parts = header.context.split(': ').slice(1).join(': ').split(' · ');
          const side = parts[parts.length - 1];
          const config = parts[parts.length - 2] || '';
          const sideLetter = side === 'RHS' ? 'R' : side === 'LHS' ? 'L' : side;
          const expected = config.toUpperCase().endsWith(sideLetter.toUpperCase())
            ? config
            : `${config}${sideLetter}`;
          assert.equal(
            header.text,
            expected,
            `the header read "${header.text}" instead of "${expected}" (${header.context})`
          );
        }
      });

      test('the column header asks before anything is deleted', () => {
        assert.ok(cancelled.opened.open.modal, 'clicking the column header did not open the confirmation dialog');
        assert.equal(
          cancelled.opened.open.modal.title,
          'Delete Cpk column',
          `the dialog title read "${cancelled.opened.open.modal.title}"`
        );
        assert.ok(
          cancelled.opened.open.modal.count > 0,
          `the dialog reported ${cancelled.opened.open.modal.count} readings`
        );
        assert.ok(
          cancelled.opened.open.modal.buttons.includes('Delete column'),
          `the dialog buttons were ${JSON.stringify(cancelled.opened.open.modal.buttons)}`
        );
        assert.ok(
          cancelled.opened.open.modal.buttons.includes('Cancel'),
          `the dialog buttons were ${JSON.stringify(cancelled.opened.open.modal.buttons)}`
        );
        assert.deepEqual(
          cancelled.opened.open.columns,
          cancelled.opened.before.columns,
          'opening the dialog changed the delete buttons'
        );
        assert.deepEqual(
          cancelled.opened.open.cells,
          cancelled.opened.before.cells,
          'opening the dialog changed the readings'
        );
      });

      test('Cancel leaves the matrix exactly as it was', () => {
        assert.equal(cancelled.after.modal, null, 'Cancel left the dialog open');
        assert.deepEqual(cancelled.after.columns, cancelled.opened.before.columns, 'Cancel removed a column');
        assert.deepEqual(cancelled.after.cells, cancelled.opened.before.cells, 'Cancel changed the readings');
        assert.equal(cancelled.after.total, cancelled.opened.before.total, 'Cancel changed the family rollup');
        assert.ok(
          cancelled.after.cells.includes(cancelled.opened.value),
          `Cancel lost the reading (${cancelled.opened.value}) it should have kept`
        );
        assert.equal(cancelled.after.toast, null, `Cancel still showed a toast: ${cancelled.after.toast}`);
      });

      test('Confirm removes the column, its readings, and nothing else', () => {
        const { before } = confirmed.opened;
        const { after } = confirmed;
        assert.ok(before.cells.includes(confirmed.opened.value), 'the probe did not pick a rendered reading');
        assert.equal(
          after.columns.length,
          before.columns.length - 1,
          `${after.columns.length} delete buttons after deleting one of ${before.columns.length}`
        );
        assert.ok(
          !after.columns.includes(confirmed.opened.label),
          `the deleted column still has its delete button (${confirmed.opened.label})`
        );
        for (const label of before.columns.filter((entry) => entry !== confirmed.opened.label)) {
          assert.ok(after.columns.includes(label), `${label} disappeared with the deleted column`);
        }
        assert.ok(
          !after.cells.includes(confirmed.opened.value),
          `the deleted column still shows its reading (${confirmed.opened.value})`
        );
        assert.equal(after.modal, null, 'the dialog stayed open after Confirm');
        assert.equal(after.specTab, before.specTab, 'deleting a column changed the Master Specs count');
      });

      test('the family rollup drops the readings the dialog counted', () => {
        assert.ok(
          confirmed.after.total < confirmed.opened.before.total,
          `the rollup still counts ${confirmed.after.total} readings, down from ${confirmed.opened.before.total}`
        );
        assert.ok(
          confirmed.after.green <= confirmed.opened.before.green,
          'the green count rose after deleting a column'
        );
      });

      test('the toast reports the column deleted and how many readings went', () => {
        const toast = confirmed.after.toast || '';
        assert.ok(
          toast.indexOf('Deleted Cpk column') >= 0,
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
  console.error(`FAIL rendered Cpk column delete: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
