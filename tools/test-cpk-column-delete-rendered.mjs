/**
 * The Cpk matrix no longer hides a column: deleting one is permanent, so the UI
 * must say what will go and ask first.
 *
 * Only a rendered page proves the two header rows, the confirmation copy, and
 * that Cancel leaves the readings alone while Confirm removes the column.
 *
 * Skipped, loudly, when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1440, height: 1000 };

// Enough runs per variant for the demo workspace to build a matrix with several
// Config × Side columns under a Model × Stage heading.
const DEMO = '{ runsPerVariant: 4, readingsPerSpec: 3, seed: 11 }';

/** Opens Record -> Cpk and leaves the matrix rendered. */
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
`;

const RUN_PROBE = `(async () => {
  ${BOOT}

  const deletePrefix = tr('cpk.deleteColumn') + ': ';
  const clean = (element) => element.textContent.replace(/\\s+/g, ' ').trim();
  const flat = (element) => element.innerText.split(String.fromCharCode(10)).join(' | ');
  const dialogNow = () => document.querySelector('[role="dialog"][aria-modal="true"]');
  const findTable = () =>
    [...document.querySelectorAll('table')].find((table) =>
      table.querySelector('thead button[aria-label^="' + deletePrefix + '"]')
    );

  const read = () => {
    const table = findTable();
    if (!table) return { error: 'no Cpk matrix with delete controls was rendered' };
    const headRows = [...table.querySelectorAll('thead tr')];
    const columns = [...headRows[1].children].map((cell) => {
      const button = cell.querySelector('button[aria-label^="' + deletePrefix + '"]');
      return {
        aria: button ? button.getAttribute('aria-label') : null,
        label: button && button.previousElementSibling
          ? clean(button.previousElementSibling)
          : clean(cell),
        hasDelete: Boolean(button)
      };
    });
    const rows = [...table.querySelectorAll('tbody tr')].filter(
      (row) => row.children.length === columns.length + 1
    );
    return {
      headerRows: headRows.length,
      cornerRowSpan: Number(headRows[0].children[0].getAttribute('rowspan') || 1),
      groups: [...headRows[0].children].slice(1).map((cell) => ({
        text: clean(cell),
        colSpan: Number(cell.getAttribute('colspan') || 1)
      })),
      columns,
      values: (index) => rows.map((row) => row.children[index + 1].innerText.trim())
    };
  };

  const readModal = () => {
    const dialog = dialogNow();
    if (!dialog) return null;
    const text = flat(dialog);
    const count = text.match(/(\\d+) reading\\(s\\) in this column/);
    return {
      title: dialog.querySelector('#dialog-delete-cpk-column-title')
        ? clean(dialog.querySelector('#dialog-delete-cpk-column-title'))
        : '',
      text,
      count: count ? Number(count[1]) : null,
      hasCancel: [...dialog.querySelectorAll('button')].some(
        (button) => button.textContent.trim() === tr('ui.cancel')
      ),
      hasConfirm: [...dialog.querySelectorAll('button')].some(
        (button) => button.textContent.trim() === tr('cpk.deleteColumnConfirm')
      )
    };
  };

  const openDelete = async (index) => {
    const table = findTable();
    const button = table
      ? table.querySelectorAll('thead tr')[1].children[index].querySelector(
          'button[aria-label^="' + deletePrefix + '"]'
        )
      : null;
    if (!button) return { error: 'the target column has no delete button' };
    button.click();
    await sleep(250);
    return { error: null };
  };

  const initial = read();
  if (initial.error) return initial;
  const targetIndex = initial.columns.findIndex((column, index) =>
    initial.values(index).some((value) => value && value !== '—')
  );
  if (targetIndex < 0) return { error: 'no Cpk column with a reading was rendered' };
  const target = initial.columns[targetIndex];
  const before = initial.values(targetIndex);

  const opened = await openDelete(targetIndex);
  if (opened.error) return opened;
  const modal = readModal();
  if (!modal) return { error: 'the delete confirmation did not open' };

  const cancel = [...dialogNow().querySelectorAll('button')].find(
    (button) => button.textContent.trim() === tr('ui.cancel')
  );
  if (!cancel) return { error: 'the delete confirmation has no Cancel button' };
  cancel.click();
  await sleep(250);

  const afterCancel = read();
  if (afterCancel.error) return afterCancel;
  const cancelClosed = !dialogNow();
  const cancelValues = afterCancel.values(targetIndex);
  const cancelHasTarget = afterCancel.columns.some((column) => column.aria === target.aria);

  const reopened = await openDelete(targetIndex);
  if (reopened.error) return reopened;
  if (!dialogNow()) return { error: 'the delete confirmation did not reopen' };
  const confirm = [...dialogNow().querySelectorAll('button')].find(
    (button) => button.textContent.trim() === tr('cpk.deleteColumnConfirm')
  );
  if (!confirm) return { error: 'the delete confirmation has no Delete button' };
  confirm.click();
  await sleep(400);

  const afterConfirm = read();
  if (afterConfirm.error) return afterConfirm;

  return {
    initial: {
      headerRows: initial.headerRows,
      cornerRowSpan: initial.cornerRowSpan,
      groups: initial.groups,
      columns: initial.columns
    },
    target: { aria: target.aria, values: before },
    expected: {
      title: tr('cpk.deleteColumnTitle'),
      hint: tr('cpk.deleteColumnHint')
    },
    modal,
    cancelClosed,
    cancelValues,
    cancelHasTarget,
    confirmClosed: !dialogNow(),
    afterConfirmColumns: afterConfirm.columns,
    errors: window.__FFM.errors.slice(0, 3)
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
      const run = await browser.evaluate(RUN_PROBE);
      if (run?.error) throw new Error(run.error);
      if (run.errors?.length) throw new Error(`console errors: ${run.errors.join(' | ')}`);

      test('the matrix header is two rows: Model × Stage over Config × Side', () => {
        const { initial } = run;
        assert.equal(initial.headerRows, 2, `the matrix rendered ${initial.headerRows} header rows instead of 2`);
        assert.equal(initial.cornerRowSpan, 2, 'the CTQ header does not span both header rows');
        assert.ok(initial.groups.length > 0, 'no Model × Stage group heading was rendered');
        assert.ok(initial.groups.every((group) => group.text), 'a Model × Stage group heading is empty');
        assert.equal(
          initial.groups.reduce((sum, group) => sum + group.colSpan, 0),
          initial.columns.length,
          'the Model × Stage spans do not add up to the Config × Side columns'
        );
        assert.ok(
          initial.columns.length > 1 && initial.columns.every((column) => column.hasDelete && column.label.indexOf(' × ') >= 0),
          'a Config × Side column is missing its label or delete control'
        );
      });

      test('the delete control opens a confirmation naming the readings', () => {
        assert.equal(run.modal.title, run.expected.title, `the modal title read "${run.modal.title}"`);
        assert.ok(
          run.modal.text.indexOf(run.expected.hint) >= 0,
          `the modal does not explain the permanent delete: ${run.modal.text}`
        );
        assert.ok(run.modal.count > 0, `the modal does not name a positive reading count: ${run.modal.text}`);
        assert.equal(run.modal.hasCancel, true, 'the confirmation has no Cancel button');
        assert.equal(run.modal.hasConfirm, true, 'the confirmation has no Delete button');
      });

      test('Cancel closes the confirmation and leaves the readings intact', () => {
        assert.equal(run.cancelClosed, true, 'the confirmation stayed open after Cancel');
        assert.equal(run.cancelHasTarget, true, 'Cancel removed the target column');
        assert.deepEqual(run.cancelValues, run.target.values, 'Cancel changed the target column readings');
      });

      test('Confirm removes the column', () => {
        assert.equal(run.confirmClosed, true, 'the confirmation stayed open after Delete');
        assert.equal(
          run.afterConfirmColumns.length,
          run.initial.columns.length - 1,
          'Delete did not remove one column'
        );
        assert.ok(
          !run.afterConfirmColumns.some((column) => column.aria === run.target.aria),
          'the deleted column still has a header'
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
