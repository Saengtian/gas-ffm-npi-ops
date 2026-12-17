/**
 * Rendered check for the "Cancel selection" control in Build Plan & Status:
 * tick a task for copy, click Cancel selection, and check the tick clears.
 * Then tick again, change the Side scope filter, and check the tick clears
 * while tasks stay in view.
 *
 * Mounts the real <App/> in headless Chromium, opens Build Plan & Status ->
 * Build Timeline, and drives the row checkbox and footer button.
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

  const selectBox = () => document.querySelector('[data-task-select]');
  const cancelButton = () => document.querySelector('[data-cancel-copy-select="true"]');
  if (!(await waitFor(() => Boolean(selectBox())))) {
    return { error: 'no task copy checkbox was rendered' };
  }

  selectBox().click();
  if (!(await waitFor(() => Boolean(selectBox()?.checked && cancelButton())))) {
    return { error: 'selecting a task did not show the Cancel selection button' };
  }
  const selectedBefore = Boolean(selectBox()?.checked);
  const cancelExistsBefore = Boolean(cancelButton());

  cancelButton().click();
  if (!(await waitFor(() => Boolean(selectBox() && !selectBox().checked && !cancelButton())))) {
    return { error: 'Cancel selection did not clear the selection' };
  }
  const selectedAfter = Boolean(selectBox()?.checked);
  const cancelExistsAfter = Boolean(cancelButton());

  // Select again, then change the Side scope filter. The copy selection must
  // clear, while tasks stay in view, so a hidden task is not copied.
  selectBox().click();
  if (!(await waitFor(() => Boolean(selectBox()?.checked && cancelButton())))) {
    return { error: 're-selecting a task did not show the Cancel selection button' };
  }
  const scopeToggle = [...document.querySelectorAll('button[aria-controls="global-scope-controls"]')].find(
    (button) => button.offsetParent !== null
  );
  if (!scopeToggle) return { error: 'no visible scope toggle' };
  scopeToggle.click();
  if (!(await waitFor(() => Boolean(document.querySelector('select[aria-label="Side filter"]'))))) {
    return { error: 'the Side scope filter did not open' };
  }
  const sideSelect = () => document.querySelector('select[aria-label="Side filter"]');
  const nextSide = [...sideSelect().options].map((option) => option.value).find((value) => value !== 'ALL');
  if (!nextSide) return { error: 'no non-ALL Side filter option' };
  sideSelect().value = nextSide;
  sideSelect().dispatchEvent(new Event('change', { bubbles: true }));
  if (
    !(await waitFor(() =>
      Boolean(
        sideSelect()?.value === nextSide &&
          !cancelButton() &&
          document.querySelectorAll('[data-task-select]:checked').length === 0
      )
    ))
  ) {
    return { error: 'changing the scope filter did not clear the copy selection' };
  }
  const rowsAfterScope = document.querySelectorAll('[data-task-select]').length;
  const selectedAfterScope = document.querySelectorAll('[data-task-select]:checked').length;
  const cancelAfterScope = Boolean(cancelButton());

  sideSelect().value = 'ALL';
  sideSelect().dispatchEvent(new Event('change', { bubbles: true }));
  if (!(await waitFor(() => Boolean(sideSelect()?.value === 'ALL' && selectBox())))) {
    return { error: 'the timeline did not render tasks after restoring the ALL scope' };
  }
  const rowsAfterRestore = document.querySelectorAll('[data-task-select]').length;
  const selectedAfterRestore = document.querySelectorAll('[data-task-select]:checked').length;
  const cancelAfterRestore = Boolean(cancelButton());

  const result = {
    selectedBefore,
    cancelExistsBefore,
    selectedAfter,
    cancelExistsAfter,
    rowsAfterScope,
    selectedAfterScope,
    cancelAfterScope,
    rowsAfterRestore,
    selectedAfterRestore,
    cancelAfterRestore,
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
  console.error(`FAIL rendered copy selection cancel: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) {
      console.log('SKIP rendered copy selection cancel: no Chrome or Edge found on this machine');
    }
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
      if (measured?.console?.length) {
        throw new Error(`console errors: ${measured.console.join(' | ')}`);
      }

      test('selecting a task shows Cancel selection', () => {
        assert.equal(measured.selectedBefore, true, 'task checkbox was not selected');
        assert.equal(measured.cancelExistsBefore, true, 'Cancel selection button did not appear');
      });

      test('Cancel selection clears the selection', () => {
        assert.equal(measured.selectedAfter, false, 'task checkbox stayed selected after Cancel');
        assert.equal(measured.cancelExistsAfter, false, 'Cancel selection button stayed after cancel');
      });

      test('changing the scope filter clears the copy selection', () => {
        assert.ok(measured.rowsAfterScope > 0, 'no task rows stayed in view after the Side filter changed');
        assert.equal(measured.selectedAfterScope, 0, 'a task checkbox stayed selected after the scope filter changed');
        assert.equal(measured.cancelAfterScope, false, 'Cancel selection button stayed after the scope filter changed');
      });

      test('restoring the ALL scope does not select a task again', () => {
        assert.ok(measured.rowsAfterRestore > 0, 'no task rows rendered after restoring ALL scope');
        assert.equal(measured.selectedAfterRestore, 0, 'a task checkbox was selected after restoring ALL scope');
        assert.equal(measured.cancelAfterRestore, false, 'Cancel selection button appeared after restoring ALL scope');
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered copy selection cancel: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
