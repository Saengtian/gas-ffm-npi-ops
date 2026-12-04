/**
 * The Cpk matrix no longer hides a column: deleting one is permanent, so the UI
 * must say exactly what will go and ask first.
 *
 * Two things only a rendered page can prove are covered here:
 *   - the header is exactly two rows, Model × Stage over Config × Side, with the
 *     group spans adding up to the columns and a delete control on every column;
 *   - the delete control opens a confirmation that names the reading count, and
 *     Cancel closes it without changing a single cell.
 *
 * The test also confirms the delete after the cancel, so the same column proves
 * both paths: Cancel keeps its readings, Confirm removes them and the column.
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

/**
 * Opens Record -> Cpk. Every probe starts here, so a reload re-enters the view
 * the same way rather than relying on a previous mount.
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
`;

/**
 * The Cpk matrix table, found by the column-delete controls it carries rather
 * than by class names. The first family whose columns all name a model, stage,
 * config and side is used so the group headings can be matched to their columns.
 */
const TABLE = `
  const deletePrefix = tr('cpk.deleteColumn') + ': ';
  const flat = (element) => element.innerText.split(String.fromCharCode(10)).join(' | ');
  const clean = (element) => element.textContent.replace(/\\s+/g, ' ').trim();
  const tables = [...document.querySelectorAll('table')].filter((table) =>
    table.querySelector('thead button[aria-label^="' + deletePrefix + '"]')
  );
  const typed = tables.find((table) => {
    const buttons = [...table.querySelectorAll('thead button[aria-label^="' + deletePrefix + '"]')];
    return (
      buttons.length > 1 &&
      buttons.every((button) => button.getAttribute('aria-label').slice(deletePrefix.length).split(' · ').length === 4)
    );
  });
  const table = typed || tables[0];
  if (!table) return { error: 'no Cpk matrix with delete controls was rendered' };
  const readTable = () => {
    const headRows = [...table.querySelectorAll('thead tr')];
    const firstRow = [...headRows[0].children];
    const columns = [...headRows[1].children].map((cell) => {
      const button = cell.querySelector('button[aria-label^="' + deletePrefix + '"]');
      return {
        label: button && button.previousElementSibling ? clean(button.previousElementSibling) : clean(cell),
        aria: button ? button.getAttribute('aria-label') : null,
        hasDelete: Boolean(button)
      };
    });
    const specRows = [...table.querySelectorAll('tbody tr')].filter(
      (row) => row.children.length === columns.length + 1
    );
    const numericCells = [...table.querySelectorAll('tbody td button')]
      .map((button) => button.innerText.trim())
      .filter((text) => text && !Number.isNaN(Number(text)));
    return {
      headRows,
      corner: firstRow[0],
      groups: firstRow.slice(1).map((cell) => ({
        text: clean(cell),
        colSpan: Number(cell.getAttribute('colspan') || 1)
      })),
      columns,
      specRows,
      bodyCellCount: specRows.reduce((sum, row) => sum + row.children.length, 0),
      numericCells
    };
  };
`;

/** A compact snapshot of the header, the rows under it, and the target column. */
const SNAPSHOT = `
  ${TABLE}
  const snapshot = (targetIndex) => {
    const read = readTable();
    return {
      deletePrefix,
      headerRows: read.headRows.length,
      cornerText: clean(read.corner),
      cornerRowSpan: Number(read.corner.getAttribute('rowspan') || 1),
      groups: read.groups,
      columns: read.columns,
      bodyRowCount: read.specRows.length,
      bodyCellCount: read.bodyCellCount,
      numericCells: read.numericCells.length,
      targetValues: targetIndex === null ? null : read.specRows.map((row) => clean(row.children[1 + targetIndex]))
    };
  };
`;

/** The confirmation, read while it is open. */
const MODAL = `
  const dialogNow = () => document.querySelector('[role="dialog"][aria-modal="true"]');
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
`;

const RUN_PROBE = `(async () => {
  ${BOOT}
  ${SNAPSHOT}
  ${MODAL}

  const initial = snapshot(null);
  if (initial.error) return initial;
  const initialRead = readTable();

  // Pick a column with a reading, and not the last one, so the table and its
  // remaining columns stay there after a confirmed delete.
  const candidates = initialRead.columns.map((column, index) => ({
    index,
    values: initialRead.specRows.map((row) => clean(row.children[1 + index]))
  })).filter((column) =>
    column.index < initialRead.columns.length - 1 &&
    column.values.some((value) => value && value !== '—')
  );
  const target = candidates[0];
  if (!target) return { error: 'no counted Cpk column with a following column was rendered' };
  const targetColumn = initialRead.columns[target.index];
  const before = snapshot(target.index);

  const open = async () => {
    const button = readTable().headRows[1].children[target.index].querySelector(
      'button[aria-label^="' + tr('cpk.deleteColumn') + ':"]'
    );
    if (!button) return { error: 'the target column has no delete button' };
    button.click();
    await sleep(250);
    return { error: null };
  };

  const opened = await open();
  if (opened.error) return opened;
  const modal = readModal();
  if (!modal) return { error: 'the delete confirmation did not open' };

  const dialog = dialogNow();
  const cancel = [...dialog.querySelectorAll('button')].find(
    (button) => button.textContent.trim() === tr('ui.cancel')
  );
  if (!cancel) return { error: 'the delete confirmation has no Cancel button' };
  cancel.click();
  await sleep(250);
  const afterCancel = snapshot(target.index);
  const dialogAfterCancel = Boolean(dialogNow());

  const reopened = await open();
  if (reopened.error) return reopened;
  const secondModal = readModal();
  const confirmDialog = dialogNow();
  const confirm = confirmDialog
    ? [...confirmDialog.querySelectorAll('button')].find(
        (button) => button.textContent.trim() === tr('cpk.deleteColumnConfirm')
      )
    : null;
  if (!secondModal || !confirm) {
    return { error: 'the delete confirmation did not reopen with a Delete button' };
  }
  confirm.click();
  await sleep(400);

  const afterConfirm = snapshot(null);
  const dialogAfterConfirm = Boolean(dialogNow());
  const toast = document.body.innerText
    .split(String.fromCharCode(10))
    .map((line) => line.trim())
    .find((line) => line.indexOf('Deleted Cpk column') >= 0) || '';

  return {
    initial: { ...before, target: targetColumn },
    expected: {
      title: tr('cpk.deleteColumnTitle'),
      hint: tr('cpk.deleteColumnHint'),
      cancel: tr('ui.cancel'),
      confirm: tr('cpk.deleteColumnConfirm')
    },
    modal,
    secondModal,
    afterCancel,
    dialogAfterCancel,
    afterConfirm,
    dialogAfterConfirm,
    toast,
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
      if (!run.modal) throw new Error('the delete confirmation did not open');
      if (run.initial?.error) throw new Error(run.initial.error);

      test('the matrix header is Model × Stage over Config × Side', () => {
        const initial = run.initial;
        assert.equal(initial.headerRows, 2, `the matrix rendered ${initial.headerRows} header rows instead of 2`);
        assert.equal(initial.cornerRowSpan, 2, 'the CTQ header does not span both header rows');
        assert.ok(initial.groups.length > 0, 'no Model × Stage group heading was rendered');
        assert.ok(
          initial.groups.every((group) => group.text),
          'a Model × Stage group heading is empty'
        );
        assert.equal(
          initial.groups.reduce((sum, group) => sum + group.colSpan, 0),
          initial.columns.length,
          'the Model × Stage spans do not add up to the Config × Side columns'
        );
        assert.ok(
          initial.columns.every((column) => column.hasDelete && column.label.indexOf(' × ') >= 0),
          'a Config × Side column is missing its label or delete control'
        );
        assert.ok(initial.bodyRowCount > 0, 'no CTQ rows were rendered under the header');
      });

      test('each Model × Stage heading covers its own Config × Side columns', () => {
        let at = 0;
        for (const group of run.initial.groups) {
          const first = run.initial.columns[at];
          const context = first.aria.slice(run.initial.deletePrefix.length);
          assert.ok(
            context === group.text || context.indexOf(group.text + ' · ') === 0,
            `the ${group.text} heading starts over an unrelated column: ${first.aria}`
          );
          const remainder = context.slice(group.text.length).replace(/^ · /, '');
          assert.equal(
            first.label.split(' × ').join(' · '),
            remainder,
            `the column label does not match its context: ${first.aria}`
          );
          at += group.colSpan;
        }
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
        assert.equal(run.secondModal.count, run.modal.count, 'the reopened confirmation changed its reading count');
      });

      test('Cancel closes the confirmation and leaves every reading intact', () => {
        assert.equal(run.dialogAfterCancel, false, 'the confirmation stayed open after Cancel');
        assert.equal(run.afterCancel.headerRows, 2, 'Cancel changed the header rows');
        assert.equal(run.afterCancel.cornerRowSpan, 2, 'Cancel changed the CTQ header span');
        assert.equal(run.afterCancel.columns.length, run.initial.columns.length, 'Cancel removed a column');
        assert.equal(run.afterCancel.bodyCellCount, run.initial.bodyCellCount, 'Cancel removed matrix cells');
        assert.equal(run.afterCancel.numericCells, run.initial.numericCells, 'Cancel removed a reading');
        assert.deepEqual(
          run.afterCancel.targetValues,
          run.initial.targetValues,
          'Cancel changed the target column readings'
        );
        assert.deepEqual(
          run.afterCancel.columns.map((column) => column.aria),
          run.initial.columns.map((column) => column.aria),
          'Cancel changed the column headers'
        );
      });

      test('Confirm removes the column and its readings', () => {
        assert.equal(run.dialogAfterConfirm, false, 'the confirmation stayed open after Delete');
        assert.equal(run.afterConfirm.columns.length, run.initial.columns.length - 1, 'Delete did not remove one column');
        assert.ok(
          !run.afterConfirm.columns.some((column) => column.aria === run.initial.target.aria),
          'the deleted column still has a header'
        );
        assert.ok(
          run.afterConfirm.bodyCellCount < run.initial.bodyCellCount,
          'Delete did not remove the column cells'
        );
        assert.equal(
          run.afterConfirm.bodyCellCount,
          run.afterConfirm.bodyRowCount * (run.afterConfirm.columns.length + 1),
          'the remaining rows do not line up with the remaining columns'
        );
        assert.ok(
          run.toast.indexOf(run.initial.target.aria.slice(run.initial.deletePrefix.length)) >= 0,
          `the toast does not name the deleted column: ${run.toast}`
        );
        assert.ok(
          run.toast.indexOf(`${run.modal.count} reading(s)`) >= 0,
          `the toast does not name the deleted reading count: ${run.toast}`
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
