/**
 * Rendered check for the Task details modal: save Status and Dependency, then
 * delete a row and Undo it.
 *
 * The source tests prove the save and delete branches exist. This mounts the
 * real <App/> in headless Chromium, opens Build Plan & Status -> Build Timeline,
 * drives the modal the way a person does, and checks what comes back on screen.
 * Each step waits for the rendered result instead of relying on one fixed sleep.
 *
 * Skipped, loudly, when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1440, height: 1000 };

const PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const waitFor = async (check) => {
    for (let i = 0; i < 40; i += 1) {
      if (check()) return true;
      await sleep(100);
    }
    return false;
  };
  window.__FFM_DEMO__ = { runsPerVariant: 1, readingsPerSpec: 1, seed: 11 };
  try { localStorage.clear(); } catch (error) {}
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  FFM.mount('App', {});
  const tr = FFM.tr;

  let nav = null;
  await waitFor(() => {
    nav = [...document.querySelectorAll('nav button')].find(
      (button) => button.textContent.indexOf(tr('nav.projects')) >= 0
    );
    return Boolean(nav);
  });
  if (!nav) return { error: 'the Build Plan & Status nav item was not rendered' };
  nav.click();

  let tab = null;
  await waitFor(() => {
    tab = [...document.querySelectorAll('[role="tab"]')].find(
      (button) => button.textContent.indexOf(tr('nav.timeline')) >= 0
    );
    return Boolean(tab);
  });
  if (!tab) return { error: 'the Build Timeline tab was not rendered' };
  tab.click();

  const labels = () =>
    [...document.querySelectorAll('button[title]')]
      .filter((button) => button.getAttribute('title') === tr('ganttTask.title'))
      .map((button) => button.textContent.trim());
  const rowButton = (label) =>
    [...document.querySelectorAll('button[title]')].find(
      (button) =>
        button.getAttribute('title') === tr('ganttTask.title') &&
        button.textContent.trim() === label
    );
  const modal = () => document.querySelector('[role="dialog"]');
  const setSelect = (select, value) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
    setter.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const statusSelect = () => modal()?.querySelector('select[aria-label="' + tr('ganttTask.status') + '"]');
  const depGroup = () => modal()?.querySelector('[role="group"][aria-label="' + tr('ganttTask.predecessor') + '"]');
  const depCheckboxes = () => [...(depGroup()?.querySelectorAll('input[type="checkbox"]') || [])];
  const checkedDeps = () => depCheckboxes().filter((box) => box.checked).map((box) => box.value);

  if (!(await waitFor(() => Boolean(rowButton('ME11-LHS'))))) {
    return { error: 'the ME11-LHS task row was not rendered', labels: labels().slice(0, 20) };
  }
  const notice = document.querySelector('button[aria-label="Dismiss notification"]');
  if (notice) notice.click();

  rowButton('ME11-LHS').click();
  if (!(await waitFor(() => Boolean(modal() && statusSelect() && depGroup())))) {
    return { error: 'Task details did not open with Status and Dependency' };
  }
  const picks = depCheckboxes().slice(0, 2);
  if (picks.length < 2) return { error: 'the Dependency picker has fewer than two options' };
  const expectedDeps = picks.map((box) => box.value);
  setSelect(statusSelect(), 'Done');
  picks.forEach((box) => box.click());

  const save = [...modal().querySelectorAll('button')].find(
    (button) => button.textContent.trim() === tr('view.saveTimeline')
  );
  if (!save) return { error: 'the Save Timeline button is missing' };
  save.click();
  if (!(await waitFor(() => !modal()))) return { error: 'Task details stayed open after save' };

  rowButton('ME11-LHS').click();
  if (!(await waitFor(() => Boolean(modal() && statusSelect() && depGroup())))) {
    return { error: 'Task details did not reopen after save' };
  }
  const afterSave = { status: statusSelect().value, deps: checkedDeps() };
  const cancel = [...modal().querySelectorAll('button')].find(
    (button) => button.textContent.trim() === tr('ui.cancel')
  );
  if (!cancel) return { error: 'the Cancel button is missing' };
  cancel.click();
  if (!(await waitFor(() => !modal()))) return { error: 'Task details stayed open after Cancel' };

  const saveNotice = document.querySelector('button[aria-label="Dismiss notification"]');
  if (saveNotice) saveNotice.click();
  await sleep(100);

  const brrCount = () => labels().filter((label) => label === 'BRR').length;
  const countBefore = labels().length;
  const brrBefore = brrCount();
  const deleteTarget = rowButton('BRR');
  if (!deleteTarget) return { error: 'the BRR task row was not rendered' };
  deleteTarget.click();
  if (!(await waitFor(() => Boolean(modal())))) return { error: 'Task details did not open for BRR' };
  const deleteButton = [...modal().querySelectorAll('button')].find(
    (button) => button.textContent.trim() === tr('timeline.tasks.remove')
  );
  if (!deleteButton) return { error: 'the Delete task button is missing' };
  deleteButton.click();
  const toast = () => document.querySelector('[data-app-toast]');
  const toastButtons = () => (toast() ? [...toast().querySelectorAll('button')] : []);
  const hasUndo = await waitFor(() =>
    toastButtons().some((button) => button.textContent.trim() === tr('ui.undo'))
  );
  const undo = toastButtons().find(
    (button) => button.textContent.trim() === tr('ui.undo')
  );
  const toastLine =
    document.body.innerText
      .split(String.fromCharCode(10))
      .find((line) => line.trim() === tr('ganttTask.deleted', { label: 'BRR' })) || null;
  const brrAfterDelete = brrCount();
  const countAfterDelete = labels().length;

  if (undo) {
    undo.click();
    await waitFor(() => brrCount() === brrBefore);
  }
  const brrAfterUndo = brrCount();
  const countAfterUndo = labels().length;

  let afterUndoMeta = null;
  if (rowButton('ME11-LHS')) {
    rowButton('ME11-LHS').click();
    await waitFor(() => Boolean(modal() && statusSelect() && depGroup()));
    afterUndoMeta = { status: statusSelect()?.value, deps: checkedDeps() };
  }

  const result = {
    afterSave,
    expectedDeps,
    countBefore,
    countAfterDelete,
    countAfterUndo,
    brrBefore,
    brrAfterDelete,
    brrAfterUndo,
    hasUndo,
    toastLine,
    afterUndoMeta,
    console: FFM.errors.slice(0, 3)
  };
  FFM.unmount();
  return result;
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
  console.error(`FAIL rendered Task details: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered Task details: no Chrome or Edge found on this machine');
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
      const measured = await browser.evaluate(PROBE);
      if (measured?.error) throw new Error(measured.error);
      if (measured?.console?.length) throw new Error(`console errors: ${measured.console.join(' | ')}`);

      test('Task details saves Status and multiple Dependencies and shows them on reopen', () => {
        assert.equal(measured.afterSave?.status, 'Done', `Status read back as ${measured.afterSave?.status}`);
        assert.deepEqual(measured.afterSave?.deps, measured.expectedDeps, 'Dependencies did not read back');
      });

      test('Delete task removes the row and offers Undo', () => {
        assert.equal(
          measured.brrAfterDelete,
          measured.brrBefore - 1,
          `BRR row count changed from ${measured.brrBefore} to ${measured.brrAfterDelete}`
        );
        assert.equal(
          measured.countAfterDelete,
          measured.countBefore - 1,
          `row count changed from ${measured.countBefore} to ${measured.countAfterDelete}`
        );
        assert.equal(measured.hasUndo, true, 'the delete toast has no Undo button');
        assert.ok(measured.toastLine, 'the delete toast message was not shown');
      });

      test('Undo restores the deleted row and keeps saved task meta', () => {
        assert.equal(
          measured.brrAfterUndo,
          measured.brrBefore,
          `BRR row count after Undo is ${measured.brrAfterUndo}, expected ${measured.brrBefore}`
        );
        assert.equal(
          measured.countAfterUndo,
          measured.countBefore,
          `row count after Undo is ${measured.countAfterUndo}, expected ${measured.countBefore}`
        );
        assert.equal(measured.afterUndoMeta?.status, 'Done', 'Status was lost after Undo');
        assert.deepEqual(measured.afterUndoMeta?.deps, measured.expectedDeps, 'Dependencies were lost after Undo');
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered Task details: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
