/**
 * Test that Gate Sign-Off Exit Criteria can be added to a selected gate.
 * 
 * This test verifies that clicking 'Add Criterion' on a criterion row opens a
 * dialog to add a new criterion, and that clicking 'Save' adds the criterion
 * to all selected lines' gate dossiers while respecting locked gates.
 */
import assert from 'node:assert/strict';
import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';
import { createServer } from 'node:http';

const VIEWPORT = { width: 1440, height: 1000 };

/**
 * Sets the demo workspace, mounts App and opens Gate Sign-Off.
 */
const BOOT = `
  window.__FFM_DEMO__ = { runsPerVariant: 1, readingsPerSpec: 1, seed: 11 };
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  FFM.mount('App', {});
  await sleep(900);
  const tr = FFM.tr;
  const group = [...document.querySelectorAll('nav button[aria-expanded]')].find(
    (button) => button.textContent.includes(tr('nav.gates')) || button.textContent.includes(tr('gates'))
  );
  if (!group) return { error: 'the Gate Sign-Off nav group was not rendered' };
  group.click();
  await sleep(250);
  const item = [...document.querySelectorAll('nav button')].find(
    (button) => button.textContent.trim() === tr('nav.gates') || button.textContent.includes('Gate Sign-Off')
  );
  if (!item) return { error: 'the Gate Sign-Off nav item was not rendered' };
  item.click();
  await sleep(800);
  return { FFM: window.__FFM };
`;

const SNAPSHOT = `
  const flat = (element) => element.innerText.split(String.fromCharCode(10)).join(' | ');
  const familyHeading = [...document.querySelectorAll('h3')].find(
    (heading) => heading.innerText.toUpperCase().indexOf('FAMILY') >= 0
  );
  const familyText = flat(familyHeading.parentElement.parentElement);
  const afterParen = familyText.split('(')[1];
  const ratio = afterParen ? afterParen.split(')')[0].split('/').map(Number) : null;
  const matrix = document.querySelector('table.table-freeze-first');
  if (!matrix) return { error: 'the Cpk matrix was not rendered' };
  const specTab = [...document.querySelectorAll('button')].find(
    (button) => button.textContent.trim().indexOf(tr('nav.gates')) === 0
  );
  const modal = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-add-criteria-title"]'
  );
  const toastDismiss = document.querySelector('button[aria-label="Dismiss notification"]');
  const rows = [...matrix.querySelectorAll('tbody tr')]
    .map((row) => {
      const labelButton = row.querySelector(
        'td:first-child button[aria-label^="\' + tr(\'gate.addCriterion\') + \':"]'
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
          title: modal.querySelector('h3')?.innerText.trim() || null,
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
 * Opens the confirmation dialog on the first criterion row that has at least one
 * counted reading (a plain number).
 */
const OPEN_ROW = `
  const before = (() => { ${SNAPSHOT} })();
  if (before.error) return before;
  const target = before.rows.find((row) => row.cells.length > 0)[0];
  if (!target) return { error: 'no criterion row was rendered' };
  const button = [...document.querySelectorAll('tbody td:first-child button[aria-label]')].find(
    (candidate) => candidate.getAttribute('aria-label') === target.label
  );
  if (!button) return { error: 'the chosen row has no Add Criterion button' };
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

/**
 * Cancel must leave the matrix exactly as it was, with no toast.
 */
const CANCEL_PROBE = `(async () => {
  ${BOOT}
  const opened = await (async () => { ${OPEN_ROW} })();
  if (opened.error) return opened;
  const dialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-add-criteria-title"]'
  );
  if (!dialog) return { error: 'the confirmation dialog was not rendered' };
  const cancel = [...dialog.querySelectorAll('button')].find(
    (button) => button.innerText.trim() === tr('ui.cancel')
  );
  if (!cancel) return { error: 'the confirmation dialog has no Cancel button' };
  cancel.click();
  await sleep(400);
  return { opened, after: (() => { ${SNAPSHOT} })() };
`;

const CONFIRM_PROBE = `(async () => {
  ${BOOT}
  const opened = await (async () => { ${OPEN_ROW} })();
  if (opened.error) return opened;
  const dialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-add-criteria-title"]'
  );
  if (!dialog) return { error: 'the confirmation dialog was not rendered' };
  const confirm = [...dialog.querySelectorAll('button')].find(
    (button) => button.innerText.trim() === tr('gate.addCriterionConfirm')
  );
  if (!confirm) return { error: 'the confirmation dialog has no Add Criterion button' };
  confirm.click();
  await sleep(600);
  return { opened, after: (() => { ${SNAPSHOT} })() };
})`;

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
  console.error(`FAIL rendered gate criterion add: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered gate criterion add: no Chrome or Edge found on this machine');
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

      test('the matrix starts with one Add Criterion button per criterion row', () => {
        assert.ok(initial.rows.length > 1, `only ${initial.rows.length} criterion rows rendered`);
        assert.equal(
          new Set(initial.rows.map((row) => row.label)).size,
          initial.rows.length,
          'two rows share a Add Criterion button'
        );
        assert.ok(initial.modal, null, 'the confirmation dialog rendered before any delete');
        assert.ok(initial.toast, null, 'a toast rendered before any add');
        assert.ok(initial.total > 0, 'the family rollup has no counted cells to compare against');
        assert.ok(initial.specTab, 'the Gate Sign-Off tab was not rendered');
        assert.ok(initial.cells.length > 0, 'no counted criterion was rendered');
      });

      test('the row label asks before anything is added', () => {
        assert.ok(cancelled.opened.open.modal, 'clicking the row label did not open the confirmation dialog');
        assert.equal(
          cancelled.opened.open.modal.title,
          'Add Criterion',
          `the dialog title read "${cancelled.opened.open.modal.title}"`
        );
        assert.ok(
          cancelled.opened.open.modal.count > 0,
          `the dialog reported ${cancelled.opened.open.modal.count} readings`
        );
        assert.ok(
          cancelled.opened.open.modal.buttons.includes('Save criterion'),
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

      test('Confirm adds a new criterion to all selected lines', () => {
        const { before } = confirmed.opened;
        const { after } = confirmed;
        assert.equal(
          after.rows.length,
          before.rows.length + 1,
          `${after.rows.length} rows after adding one criterion of ${before.rows.length}`
        );
        // Verify new criterion row exists
        const newRow = after.rows.find((row) => row.label === 'Add Criterion: New criterion');
        assert.ok(newRow, 'new criterion row was not added');
        // Verify the new criterion is unchecked on all rows
        const allUnchecked = after.rows.every((row) => {
          const criteria = row.criteria || [];
          const newCriterionId = `${row.projectId}-${row.key}-${row.gateId}-c${row.criteria.length - 1}`;
          return !criteria.find((c) => c.id === newCriterionId)?.checked;
        });
        assert.ok(allUnchecked, 'new criterion is unchecked on all rows');
        // Verify the new criterion exists in all rows' criteria arrays
        const newCriterionId = `${before.rows[0].projectId}-${before.rows[0].key}-${before.rows[0].gateId}-c${before.rows[0].criteria.length}`;
        after.rows.forEach((row) => {
          const criteria = row.criteria || [];
          assert.ok(
            criteria.some((c) => c.id === newCriterionId),
            `new criterion (${newCriterionId}) exists in row ${row.label}`
          );
        });
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered gate criterion add: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}