/**
 * Rendered check for the per-gate due dates.
 *
 * The model test proves the sanitiser and the geometry; this proves the parts
 * that only exist after a click: Edit Cost Initiative writes a gate date into the
 * saved initiative, the dashboard prints it as MM/DD under that stage's bar, and
 * the Gantt keeps the matching tick. Then clearing the same field removes the
 * label and the tick while leaving the other gate date alone.
 *
 * Mounted from the compiled sources through tools/lib/dialog-harness.mjs, so the
 * whole App — nav, cost view and modal — is the real one the preview runs.
 * Fails loudly when no Chromium is installed., when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1440, height: 1000 };

const PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;

  const button = (text) => [...document.querySelectorAll('button')].find(
    (element) => element.textContent.replace(/\\s+/g, ' ').trim().startsWith(text)
  );
  const navButton = (text) => [...document.querySelectorAll('nav button')].find(
    (element) => element.textContent.replace(/\\s+/g, ' ').trim().toLowerCase().startsWith(text.toLowerCase())
  );
  const setDate = (dialog, label, value) => {
    const input = dialog.querySelector('input[aria-label="' + label + '"]');
    if (!input) return false;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input.value === value;
  };
  const stageLabels = (row) =>
    row
      ? [...row.children].slice(1).map((cell) => {
          const label = [...cell.querySelectorAll('div')].find(
            (element) => element.children.length === 0 && /^\\d{2}\\/\\d{2}$/.test(element.textContent.trim())
          );
          return label ? label.textContent.trim() : '';
        })
      : [];
  const dashboardRow = () => {
    const table = document.querySelector('[aria-label="Cost initiative workstream timeline"]');
    return table
      ? [...table.children].find((element) => element.textContent.trim().startsWith('CI-01'))
      : null;
  };

  FFM.mount('App', {});
  await sleep(600);

  const record = document.querySelector('[data-nav-group="record"]');
  if (!record) return { error: 'the Record navigation group was not rendered', console: FFM.errors.slice(0, 2) };

  const costNav = navButton('projects & cost saving');
  if (!costNav) return { error: 'the cost-saving navigation item was not rendered', console: FFM.errors.slice(0, 2) };
  costNav.click();
  await sleep(500);

  const projectsTab = button('Projects (');
  if (!projectsTab) return { error: 'the Projects tab was not rendered', console: FFM.errors.slice(0, 2) };
  projectsTab.click();
  await sleep(350);

  const edit = document.querySelector('button[title="Edit Initiative"]');
  if (!edit) return { error: 'no Edit Initiative button was rendered', console: FFM.errors.slice(0, 2) };
  edit.click();
  await sleep(350);

  let dialog = document.querySelector('[aria-modal="true"]');
  if (!dialog) return { error: 'the Edit Cost Initiative dialog did not render', console: FFM.errors.slice(0, 2) };
  const heading = dialog.querySelector('h3');
  const result = { heading: heading ? heading.textContent.trim() : null };

  result.proposalSet = setDate(dialog, 'Proposal gate due date', '2026-09-15');
  result.rfpSet = setDate(dialog, 'RFP gate due date', '2026-10-01');
  await sleep(200);

  const update = [...dialog.querySelectorAll('button')].find(
    (element) => element.textContent.trim() === 'Update Initiative'
  );
  if (!update) return { ...result, error: 'the Update Initiative button was not rendered', console: FFM.errors.slice(0, 2) };
  update.click();
  await sleep(500);

  const dashboard = button('Dashboard');
  if (!dashboard) return { ...result, error: 'the Dashboard tab was not rendered', console: FFM.errors.slice(0, 2) };
  dashboard.click();
  await sleep(450);
  result.labelsAfterSet = stageLabels(dashboardRow());

  // Re-open the same initiative: the saved dates must come back into the form.
  projectsTab.click();
  await sleep(350);
  document.querySelector('button[title="Edit Initiative"]').click();
  await sleep(350);
  dialog = document.querySelector('[aria-modal="true"]');
  if (!dialog) return { ...result, error: 'the dialog did not reopen for the edit', console: FFM.errors.slice(0, 2) };
  result.proposalReadBack = dialog.querySelector('input[aria-label="Proposal gate due date"]')?.value || '';
  result.rfpReadBack = dialog.querySelector('input[aria-label="RFP gate due date"]')?.value || '';

  // Clear only the RFP date and save.
  result.rfpCleared = setDate(dialog, 'RFP gate due date', '');
  await sleep(150);
  const updateAgain = [...dialog.querySelectorAll('button')].find(
    (element) => element.textContent.trim() === 'Update Initiative'
  );
  if (!updateAgain) return { ...result, error: 'the Update Initiative button disappeared', console: FFM.errors.slice(0, 2) };
  updateAgain.click();
  await sleep(500);

  dashboard.click();
  await sleep(450);
  result.labelsAfterClear = stageLabels(dashboardRow());

  const timeline = button('Timeline');
  if (!timeline) return { ...result, error: 'the Timeline tab was not rendered', console: FFM.errors.slice(0, 2) };
  timeline.click();
  await sleep(450);
  result.ticks = [...document.querySelectorAll('[aria-label^="CI-01 "][aria-label*="gate due"]')].map((tick) => {
    const box = tick.getBoundingClientRect();
    return {
      label: tick.getAttribute('aria-label'),
      width: Math.round(box.width),
      height: Math.round(box.height)
    };
  });

  result.console = FFM.errors.slice(0, 2);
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
  console.error(`FAIL rendered cost gate dates: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered cost gate dates: no Chrome or Edge found on this machine');
  } else {
    const harness = await buildHarness(['App']);
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(harness);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      await browser.navigate(`http://127.0.0.1:${server.address().port}/`);
      const measured = await browser.evaluate(PROBE);
      if (measured?.error) throw new Error(measured.error);
      if (measured?.console?.length) throw new Error(`console errors: ${measured.console.join(' | ')}`);

      test('the Projects table opens Edit Cost Initiative for CI-01', () => {
        assert.match(measured.heading || '', /Edit Cost Initiative/, `the dialog heading read: ${measured.heading}`);
        assert.ok(measured.proposalSet && measured.rfpSet, 'a gate date field did not accept its value');
      });

      test('saved gate dates come back into the edit form', () => {
        assert.equal(measured.proposalReadBack, '2026-09-15', `Proposal read back as ${measured.proposalReadBack}`);
        assert.equal(measured.rfpReadBack, '2026-10-01', `RFP read back as ${measured.rfpReadBack}`);
      });

      test('the dashboard bars show MM/DD under the gate stages', () => {
        assert.equal(measured.labelsAfterSet[0], '09/15', `Proposal showed ${measured.labelsAfterSet[0] || 'nothing'}`);
        assert.equal(measured.labelsAfterSet[1], '10/01', `RFP showed ${measured.labelsAfterSet[1] || 'nothing'}`);
        assert.ok(
          measured.labelsAfterSet.slice(2).every((label) => label === ''),
          `an unset gate showed a date: ${measured.labelsAfterSet.slice(2).join(' ')}`
        );
      });

      test('clearing RFP removes its MM/DD and keeps Proposal', () => {
        assert.equal(measured.rfpCleared, true, 'the RFP field did not clear');
        assert.equal(measured.labelsAfterClear[0], '09/15', `Proposal showed ${measured.labelsAfterClear[0] || 'nothing'}`);
        assert.equal(measured.labelsAfterClear[1], '', `RFP still showed ${measured.labelsAfterClear[1]}`);
      });

      test('the Gantt keeps the remaining gate tick and drops the cleared one', () => {
        assert.equal(measured.ticks.length, 1, `the Gantt drew ${measured.ticks.length} ticks for CI-01`);
        assert.equal(measured.ticks[0].label, 'CI-01 Proposal gate due 2026-09-15');
        assert.ok(measured.ticks[0].width > 0 && measured.ticks[0].height > 0, 'the remaining tick is not visible');
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered cost gate dates: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
