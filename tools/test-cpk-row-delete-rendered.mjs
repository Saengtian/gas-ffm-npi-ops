/**
 * Clicking the Variable x Spec cell of the Cpk matrix opens Edit Master
 * Specification for that variable. The modal has the delete button: it asks
 * first, Cancel / Keep it leaves the matrix untouched, and Confirm removes the
 * Master Specification together with every Cpk reading for it, and nothing else.
 *
 * Fails loudly when no Chromium is installed., when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1440, height: 1000 };

// Demo seeds: enough runs per variant for the demo workspace to build a matrix
// with several context columns instead of a single seed run.
const DEMO = '{ runsPerVariant: 4, readingsPerSpec: 3, seed: 11 }';

/** Sets the demo workspace, mounts <App/> and opens Record -> Cpk. */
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

/**
 * Everything a probe compares: the family rollup, the Variable x Spec rows
 * (label buttons and counted readings), the Master Specifications count on its
 * tab, the Edit Master Specification modal and the toast.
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
    '[role="dialog"][aria-labelledby="dialog-master-spec-modal-title"]'
  );
  const toastDismiss = document.querySelector('button[aria-label="Dismiss notification"]');
  const rowPrefix = tr('cpk.editSpec') + ':';
  const rows = [...matrix.querySelectorAll('tbody tr')]
    .map((row) => {
      const labelButton = row.querySelector('td:first-child button[aria-label]');
      if (!labelButton || labelButton.getAttribute('aria-label').indexOf(rowPrefix) !== 0) return null;
      const cells = [...row.querySelectorAll('td button')]
        .filter((button) => button !== labelButton)
        .map((button) => button.innerText.trim())
        .filter((text) => text && !Number.isNaN(Number(text)));
      return { label: labelButton.getAttribute('aria-label'), cells };
    })
    .filter(Boolean);
  return {
    rows,
    rowPrefix,
    green: ratio ? ratio[0] : null,
    total: ratio ? ratio[1] : null,
    specTab: specTab ? specTab.textContent.trim() : null,
    specCount: specTab ? Number((specTab.textContent.match(/\\((\\d+)\\)/) || [])[1]) : null,
    cells: [...matrix.querySelectorAll('tbody td button')]
      .map((button) => button.innerText.trim())
      .filter((text) => text && !Number.isNaN(Number(text))),
    modal: modal
      ? {
          title: (modal.querySelector('h3') || {}).innerText
            ? modal.querySelector('h3').innerText.trim()
            : null,
          text: flat(modal),
          buttons: [...modal.querySelectorAll('button')].map((button) => button.innerText.trim()),
          nameValue: (modal.querySelector('input[aria-label="' + tr('ui.paramName') + '"]') || {}).value || '',
          hasTarget: Boolean(modal.querySelector('input[aria-label="' + tr('ui.nominal') + '"]'))
        }
      : null,
    rowDeleteDialog: Boolean(
      document.querySelector('[role="dialog"][aria-labelledby="dialog-delete-cpk-row-title"]')
    ),
    toast: toastDismiss
      ? toastDismiss.parentElement.innerText.split(String.fromCharCode(10)).join(' | ')
      : null,
    errors: window.__FFM.errors.slice(0, 3)
  };
`;

const FIRST_SNAPSHOT = `(async () => { ${BOOT} ${SNAPSHOT} })()`;

/** Opens Edit Master Specification from the label cell of a row that holds counted readings. */
const OPEN_SPEC = `
  const before = (() => { ${SNAPSHOT} })();
  if (before.error) return before;
  const target = before.rows.filter((row) => row.cells.length > 0)[0];
  if (!target) return { error: 'no counted Cpk row was rendered' };
  const button = [...document.querySelectorAll('tbody td:first-child button[aria-label]')].find(
    (candidate) => candidate.getAttribute('aria-label') === target.label
  );
  if (!button) return { error: 'the chosen row has no Edit Master Specification button' };
  button.click();
  await sleep(500);
  return {
    before,
    open: (() => { ${SNAPSHOT} })(),
    label: target.label,
    name: target.label.split(': ').slice(1).join(': ').split(' · ').slice(0, -1).join(' · '),
    code: target.label.split(' · ').slice(-1)[0],
    rowCells: target.cells.length
  };
`;

/** Click Delete Master Specification in the open modal. */
const ASK_DELETE = `
  const dialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-master-spec-modal-title"]'
  );
  if (!dialog) return { error: 'Edit Master Specification did not open' };
  const deleteButton = [...dialog.querySelectorAll('button')].find(
    (button) => button.innerText.trim() === tr('cpk.deleteSpec')
  );
  if (!deleteButton) return { error: 'Edit Master Specification has no Delete button' };
  deleteButton.click();
  await sleep(350);
`;

/** Delete asks first; Keep it cancels the question, Cancel closes the modal. */
const CANCEL_PROBE = `(async () => {
  ${BOOT}
  const opened = await (async () => { ${OPEN_SPEC} })();
  if (opened.error) return opened;
  const step = await (async () => { ${ASK_DELETE} })();
  if (step && step.error) return step;
  const dialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-master-spec-modal-title"]'
  );
  const asked = (() => { ${SNAPSHOT} })();
  const keep = [...dialog.querySelectorAll('button')].find(
    (button) => button.innerText.trim() === tr('cpk.keepSpec')
  );
  if (!keep) return { error: 'the delete confirmation has no Keep it button' };
  keep.click();
  await sleep(350);
  const kept = (() => { ${SNAPSHOT} })();
  const cancel = [...dialog.querySelectorAll('button')].find(
    (button) => button.innerText.trim() === tr('ui.cancel')
  );
  if (cancel) cancel.click();
  await sleep(350);
  return { opened, asked, kept, after: (() => { ${SNAPSHOT} })() };
})()`;

/** Delete asks first; the confirm button deletes the spec and all its readings. */
const CONFIRM_PROBE = `(async () => {
  ${BOOT}
  const opened = await (async () => { ${OPEN_SPEC} })();
  if (opened.error) return opened;
  const step = await (async () => { ${ASK_DELETE} })();
  if (step && step.error) return step;
  const dialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-master-spec-modal-title"]'
  );
  const asked = (() => { ${SNAPSHOT} })();
  const confirm = [...dialog.querySelectorAll('button')].find(
    (button) => button.innerText.trim() === 'Delete'
  );
  if (!confirm) return { error: 'the delete confirmation has no Delete button' };
  confirm.click();
  await sleep(650);
  return { opened, asked, after: (() => { ${SNAPSHOT} })() };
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
      if (cancelled.opened?.open?.error) throw new Error(cancelled.opened.open.error);
      if (cancelled.after?.error) throw new Error(cancelled.after.error);
      if (cancelled.after?.errors?.length) throw new Error(`console errors: ${cancelled.after.errors.join(' | ')}`);

      await browser.navigate(url);
      const confirmed = await browser.evaluate(CONFIRM_PROBE);
      if (confirmed?.error) throw new Error(confirmed.error);
      if (confirmed.opened?.error) throw new Error(confirmed.opened.error);
      if (confirmed.opened?.open?.error) throw new Error(confirmed.opened.open.error);
      if (confirmed.after?.error) throw new Error(confirmed.after.error);
      if (confirmed.after?.errors?.length) throw new Error(`console errors: ${confirmed.after.errors.join(' | ')}`);

      test('the matrix starts with one Edit Master Specification button per variable row and no dialog', () => {
        assert.ok(initial.rows.length > 1, `only ${initial.rows.length} variable rows rendered`);
        const labels = initial.rows.map((row) => row.label);
        assert.equal(new Set(labels).size, labels.length, 'two rows share a label');
        assert.ok(
          labels.every((label) => label.indexOf(initial.rowPrefix) === 0),
          `the row buttons are not Edit Master Specification buttons: ${JSON.stringify(labels.slice(0, 2))}`
        );
        assert.equal(initial.modal, null, 'Edit Master Specification rendered before any click');
        assert.equal(initial.rowDeleteDialog, false, 'the old Delete Cpk row dialog should be gone');
        assert.equal(initial.toast, null, 'a toast rendered before any delete');
        assert.ok(initial.total > 0, 'the family rollup has no counted cells to compare against');
        assert.ok(initial.specTab, 'the Master Specifications tab was not rendered');
        assert.ok(initial.specCount > 0, `the Master Specifications count read "${initial.specTab}"`);
        assert.ok(initial.cells.length > 0, 'no counted reading was rendered');
      });

      test('clicking the Variable x Spec cell opens Edit Master Specification', () => {
        const modal = cancelled.opened.open.modal;
        assert.ok(modal, 'clicking the row label did not open Edit Master Specification');
        assert.equal(modal.title, 'Edit Master Specification', `the modal title read "${modal.title}"`);
        assert.ok(
          modal.buttons.includes('Delete Master Specification'),
          `the modal buttons were ${JSON.stringify(modal.buttons)}`
        );
        assert.ok(modal.buttons.includes('Update Spec'), `the modal buttons were ${JSON.stringify(modal.buttons)}`);
        assert.ok(modal.buttons.includes('Cancel'), `the modal buttons were ${JSON.stringify(modal.buttons)}`);
        assert.equal(
          modal.nameValue,
          cancelled.opened.name,
          `the modal opened for "${modal.nameValue}" instead of "${cancelled.opened.name}"`
        );
        assert.equal(cancelled.opened.open.rowDeleteDialog, false, 'the old Delete Cpk row dialog opened');
        assert.deepEqual(
          cancelled.opened.open.rows,
          cancelled.opened.before.rows,
          'opening the modal changed the variable rows'
        );
        assert.deepEqual(
          cancelled.opened.open.cells,
          cancelled.opened.before.cells,
          'opening the modal changed the readings'
        );
      });

      test('Delete asks first, and Keep it cancels the question', () => {
        assert.equal(cancelled.asked.modal.text.indexOf('Delete this master specification and all its Cpk readings?') >= 0, true, `the confirmation text was "${cancelled.asked.modal.text}"`);
        assert.ok(
          cancelled.asked.modal.buttons.includes('Delete'),
          `the confirmation buttons were ${JSON.stringify(cancelled.asked.modal.buttons)}`
        );
        assert.ok(
          cancelled.asked.modal.buttons.includes('Keep it'),
          `the confirmation buttons were ${JSON.stringify(cancelled.asked.modal.buttons)}`
        );
        assert.ok(cancelled.kept.modal, 'Keep it closed the Edit Master Specification modal');
        assert.equal(
          cancelled.kept.modal.text.indexOf('Delete this master specification and all its Cpk readings?') >= 0,
          false,
          'Keep it left the delete confirmation visible'
        );
      });

      test('Cancel leaves the matrix exactly as it was', () => {
        assert.equal(cancelled.after.modal, null, 'Cancel left Edit Master Specification open');
        assert.deepEqual(cancelled.after.rows, cancelled.opened.before.rows, 'Cancel changed the variable rows');
        assert.deepEqual(cancelled.after.cells, cancelled.opened.before.cells, 'Cancel changed the readings');
        assert.equal(cancelled.after.total, cancelled.opened.before.total, 'Cancel changed the family rollup');
        assert.equal(cancelled.after.specCount, cancelled.opened.before.specCount, 'Cancel changed the Master Specifications count');
        assert.equal(cancelled.after.toast, null, `Cancel still showed a toast: ${cancelled.after.toast}`);
      });

      test('Confirm removes the Master Specification, its readings, and nothing else', () => {
        const { before } = confirmed.opened;
        const { after } = confirmed;
        assert.ok(
          confirmed.asked.modal.text.indexOf('Delete this master specification and all its Cpk readings?') >= 0,
          'the probe did not reach the delete confirmation'
        );
        assert.equal(
          after.rows.length,
          before.rows.length - 1,
          `${after.rows.length} variable rows after deleting one of ${before.rows.length}`
        );
        assert.ok(
          !after.rows.some((row) => row.label === confirmed.opened.label),
          `the deleted spec still has its row (${confirmed.opened.label})`
        );
        for (const row of before.rows.filter((entry) => entry.label !== confirmed.opened.label)) {
          assert.ok(
            after.rows.some((entry) => entry.label === row.label),
            `${row.label} disappeared with the deleted spec`
          );
        }
        assert.equal(
          after.cells.length,
          before.cells.length - confirmed.opened.rowCells,
          `${after.cells.length} counted readings after deleting ${confirmed.opened.rowCells} of ${before.cells.length}`
        );
        assert.equal(after.modal, null, 'Edit Master Specification stayed open after Confirm');
        assert.equal(
          after.specCount,
          before.specCount - 1,
          `the Master Specifications count is ${after.specCount}, was ${before.specCount}`
        );
      });

      test('the family rollup drops the deleted spec readings', () => {
        assert.ok(
          confirmed.after.total < confirmed.opened.before.total,
          `the rollup still counts ${confirmed.after.total} readings, down from ${confirmed.opened.before.total}`
        );
        assert.ok(
          confirmed.after.green <= confirmed.opened.before.green,
          'the green count rose after deleting a spec'
        );
      });

      test('the toast reports the deleted Master Specification', () => {
        const toast = confirmed.after.toast || '';
        assert.ok(toast.indexOf('Deleted Master Specification') >= 0, `the toast read "${toast}"`);
        assert.ok(
          toast.indexOf(confirmed.opened.code) >= 0,
          `the toast read "${toast}", expected the spec code ${confirmed.opened.code}`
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
