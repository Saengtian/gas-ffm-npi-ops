/**
 * Test that a Gate Sign-Off exit criterion can be added through the
 * Add Criterion dialog.
 *
 * The dialog is opened from the Exit Criteria card (one Add Criterion button
 * per criterion row), offers Cancel and Save criterion, and Save appends the
 * new criterion to every selected line's gate dossier.
 */
import assert from 'node:assert/strict';
import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';
import { createServer } from 'node:http';

const VIEWPORT = { width: 1440, height: 1000 };

/** Mount the demo workspace and open the Gate Sign-Off view. */
const BOOT = `
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const boot = async () => {
    window.__FFM_DEMO__ = { runsPerVariant: 1, readingsPerSpec: 1, seed: 11 };
    try { window.localStorage.clear(); } catch (error) {}
    const FFM = window.__FFM;
    FFM.errors.length = 0;
    FFM.mount('App', {});
    await sleep(900);
    const tr = FFM.tr;
    const nav = document.querySelector('nav');
    if (!nav) return 'the navigation rail was not rendered';
    const projectsItem = [...nav.querySelectorAll('button')].find(
      (button) => button.textContent.indexOf(tr('nav.projects')) >= 0
    );
    if (!projectsItem) return 'the Build Plan & Status nav item was not rendered';
    projectsItem.click();
    await sleep(900);
    const gateTab = [...document.querySelectorAll('[role="tab"]')].find(
      (tab) => tab.textContent.indexOf(tr('nav.gates')) >= 0
    );
    if (!gateTab) return 'the Gate Sign-Off tab was not rendered';
    gateTab.click();
    await sleep(900);
    const prefix = tr('gate.addCriterion') + ':';
    const addButtons = () =>
      [...document.querySelectorAll('button[aria-label]')].filter(
        (button) => (button.getAttribute('aria-label') || '').indexOf(prefix) === 0
      );
    const gateTabs = [...document.querySelectorAll('[class*="lg:grid-cols-9"] button')];
    for (const tab of gateTabs) {
      tab.click();
      await sleep(350);
      if (addButtons().some((button) => !button.disabled)) break;
    }
    return null;
  };
`;

/** Read the rendered criterion rows and the add-criterion dialog, if any. */
const SNAPSHOT = `
  const tr = window.__FFM.tr;
  const prefix = tr('gate.addCriterion') + ':';
  const buttons = [...document.querySelectorAll('button[aria-label]')].filter(
    (button) => (button.getAttribute('aria-label') || '').indexOf(prefix) === 0
  );
  const modal = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-add-criteria-title"]'
  );
  const input = modal ? modal.querySelector('input[type="text"]') : null;
  return {
    rows: buttons.map((button) => button.getAttribute('aria-label')),
    modal: modal
      ? {
          title: modal.querySelector('h3') ? modal.querySelector('h3').innerText.trim() : null,
          buttons: [...modal.querySelectorAll('button')].map((button) => button.innerText.trim()),
          count: Number((modal.innerText.match(/[0-9]+/) || ['0'])[0]),
          value: input ? input.value : null
        }
      : null,
    errors: window.__FFM.errors.slice(0, 3)
  };
`;

const FIRST_SNAPSHOT = `(async () => {
  ${BOOT}
  const bootError = await boot();
  if (bootError) return { error: bootError };
  const snap = () => { ${SNAPSHOT} };
  return snap();
})()`;

const OPEN_DIALOG = `
  const prefix = window.__FFM.tr('gate.addCriterion') + ':';
  const button = [...document.querySelectorAll('button[aria-label]')].find(
    (candidate) => (candidate.getAttribute('aria-label') || '').indexOf(prefix) === 0
  );
  if (!button) return 'no Add Criterion button was rendered';
  if (button.disabled) return 'the Add Criterion button is disabled';
  button.click();
  await sleep(400);
  return null;
`;

const CANCEL_PROBE = `(async () => {
  ${BOOT}
  const bootError = await boot();
  if (bootError) return { error: bootError };
  const tr = window.__FFM.tr;
  const snap = () => { ${SNAPSHOT} };
  const before = snap();
  const openError = await (async () => { ${OPEN_DIALOG} })();
  if (openError) return { before, error: openError };
  const opened = snap();
  const dialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-add-criteria-title"]'
  );
  if (!dialog) return { before, opened, error: 'the Add Criterion dialog was not rendered' };
  const cancel = [...dialog.querySelectorAll('button')].find(
    (candidate) => candidate.innerText.trim() === tr('ui.cancel')
  );
  if (!cancel) return { before, opened, error: 'the dialog has no Cancel button' };
  cancel.click();
  await sleep(400);
  return { before, opened, after: snap() };
})()`;

const CONFIRM_PROBE = `(async () => {
  ${BOOT}
  const bootError = await boot();
  if (bootError) return { error: bootError };
  const tr = window.__FFM.tr;
  const snap = () => { ${SNAPSHOT} };
  const before = snap();
  const openError = await (async () => { ${OPEN_DIALOG} })();
  if (openError) return { before, error: openError };
  const dialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-add-criteria-title"]'
  );
  if (!dialog) return { before, error: 'the Add Criterion dialog was not rendered' };
  const confirm = [...dialog.querySelectorAll('button')].find(
    (candidate) => candidate.innerText.trim() === tr('gate.addCriterionConfirm')
  );
  if (!confirm) return { before, error: 'the dialog has no Save criterion button' };
  confirm.click();
  await sleep(700);
  return { before, after: snap() };
})()`;

const DELETE_PROBE = `(async () => {
  ${BOOT}
  const bootError = await boot();
  if (bootError) return { error: bootError };
  const tr = window.__FFM.tr;
  const snap = () => { ${SNAPSHOT} };
  const before = snap();
  const openError = await (async () => { ${OPEN_DIALOG} })();
  if (openError) return { before, error: openError };
  const dialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-add-criteria-title"]'
  );
  if (!dialog) return { before, error: 'the Add Criterion dialog was not rendered' };
  const save = [...dialog.querySelectorAll('button')].find(
    (candidate) => candidate.innerText.trim() === tr('gate.addCriterionConfirm')
  );
  if (!save) return { before, error: 'the dialog has no Save criterion button' };
  save.click();
  await sleep(700);
  const added = snap();
  const delPrefix = tr('gate.deleteCriterion') + ':';
  const del = [...document.querySelectorAll('button[aria-label]')].find((candidate) => {
    const label = candidate.getAttribute('aria-label') || '';
    return label.indexOf(delPrefix) === 0 && label.indexOf('New criterion') >= 0;
  });
  if (!del) return { before, added, error: 'the new criterion has no Delete Criterion button' };
  if (del.disabled) return { before, added, error: 'the Delete Criterion button is disabled' };
  del.click();
  await sleep(600);
  return { before, added, after: snap() };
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

      await browser.navigate(url);
      const confirmed = await browser.evaluate(CONFIRM_PROBE);
      if (confirmed?.error) throw new Error(confirmed.error);
      if (confirmed.after?.error) throw new Error(confirmed.after.error);
      if (confirmed.after?.errors?.length) throw new Error(`console errors: ${confirmed.after.errors.join(' | ')}`);

      await browser.navigate(url);
      const deleted = await browser.evaluate(DELETE_PROBE);
      if (deleted?.error) throw new Error(deleted.error);
      if (deleted.after?.error) throw new Error(deleted.after.error);
      if (deleted.after?.errors?.length) throw new Error(`console errors: ${deleted.after.errors.join(' | ')}`);

      test('the Exit Criteria card renders one Add Criterion button per criterion', () => {
        assert.ok(initial.rows.length > 0, 'no Add Criterion button was rendered');
        assert.equal(
          new Set(initial.rows).size,
          initial.rows.length,
          'two rows share an Add Criterion button'
        );
        assert.equal(initial.modal, null, 'the Add Criterion dialog rendered before any click');
      });

      test('clicking Add Criterion opens the dialog with Cancel and Save criterion', () => {
        assert.ok(cancelled.opened.modal, 'clicking Add Criterion did not open the dialog');
        assert.equal(
          cancelled.opened.modal.title,
          'Add Criterion',
          `the dialog title read "${cancelled.opened.modal.title}"`
        );
        assert.ok(
          cancelled.opened.modal.count > 0,
          `the dialog reported ${cancelled.opened.modal.count} selected lines`
        );
        assert.ok(
          cancelled.opened.modal.buttons.includes('Save criterion'),
          `the dialog buttons were ${JSON.stringify(cancelled.opened.modal.buttons)}`
        );
        assert.ok(
          cancelled.opened.modal.buttons.includes('Cancel'),
          `the dialog buttons were ${JSON.stringify(cancelled.opened.modal.buttons)}`
        );
        assert.deepEqual(
          cancelled.opened.rows,
          cancelled.before.rows,
          'opening the dialog changed the criteria'
        );
      });

      test('Cancel closes the dialog and leaves the criteria unchanged', () => {
        assert.equal(cancelled.after.modal, null, 'Cancel left the dialog open');
        assert.deepEqual(
          cancelled.after.rows,
          cancelled.before.rows,
          'Cancel added or removed a criterion'
        );
      });

      test('Save criterion appends the new criterion and closes the dialog', () => {
        assert.equal(confirmed.after.modal, null, 'Save criterion left the dialog open');
        assert.equal(
          confirmed.after.rows.length,
          confirmed.before.rows.length + 1,
          `${confirmed.after.rows.length} criteria after adding one of ${confirmed.before.rows.length}`
        );
        assert.ok(
          confirmed.after.rows.some((row) => row.indexOf('New criterion') >= 0),
          `the new criterion was not rendered: ${JSON.stringify(confirmed.after.rows)}`
        );
      });

      test('Delete Criterion removes the added row from the list again', () => {
        assert.equal(
          deleted.added.rows.length,
          deleted.before.rows.length + 1,
          'the criterion was not added before deleting it'
        );
        assert.equal(
          deleted.after.rows.length,
          deleted.before.rows.length,
          `${deleted.after.rows.length} criteria after deleting one of ${deleted.added.rows.length}`
        );
        assert.deepEqual(
          deleted.after.rows,
          deleted.before.rows,
          'Delete Criterion changed the remaining rows'
        );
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
