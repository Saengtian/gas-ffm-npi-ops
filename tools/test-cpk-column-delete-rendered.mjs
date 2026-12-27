/**
 * A Cpk column header opens the Process Capability (Cpk) Data Pipeline modal
 * for that column. That modal has the delete button: it asks first, Cancel
 * leaves the matrix untouched, and Confirm removes that column's readings and
 * nothing else, while the Master Specs behind the matrix stay.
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
  const group = document.querySelector('[data-nav-group="record"]');
  if (!group) return { error: 'the Record nav group was not rendered' };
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
 * Everything a probe compares: the family rollup, the column header buttons,
 * the counted readings, the Master Specs count on its tab, the open pipeline
 * modal, the delete confirmation modal and the toast.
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
  const pipeline = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-cpk-import-pipeline-modal-title"]'
  );
  const toastDismiss = document.querySelector('button[aria-label="Dismiss notification"]');
  const headerPrefix = tr('cpk.openColumnPipeline') + ':';
  const headerLabels = [...matrix.querySelectorAll('thead tr:last-child th')].map((cell) => ({
    text: cell.innerText.trim(),
    context: cell.querySelector('button[aria-label]')?.getAttribute('aria-label') || ''
  }));
  const columns = headerLabels
    .map((header) => header.context)
    .filter((label) => label.indexOf(headerPrefix) === 0);
  const dialogInfo = (dialog) =>
    dialog
      ? {
          title: (dialog.querySelector('h3') || {}).innerText
            ? dialog.querySelector('h3').innerText.trim()
            : null,
          text: flat(dialog),
          count: Number((dialog.innerText.match(/\\d+/) || ['0'])[0]),
          buttons: [...dialog.querySelectorAll('button')].map((button) => button.innerText.trim())
        }
      : null;
  const pipelineSelects = pipeline ? [...pipeline.querySelectorAll('select')] : [];
  return {
    familyText,
    headerLabels,
    headerPrefix,
    green: ratio ? ratio[0] : null,
    total: ratio ? ratio[1] : null,
    specTab: specTab ? specTab.textContent.trim() : null,
    columns,
    cells: [...matrix.querySelectorAll('tbody td button')]
      .map((button) => button.innerText.trim())
      .filter((text) => text && !Number.isNaN(Number(text))),
    pipeline: pipeline
      ? {
          title: (pipeline.querySelector('h3') || {}).innerText
            ? pipeline.querySelector('h3').innerText.trim()
            : null,
          text: flat(pipeline),
          buttons: [...pipeline.querySelectorAll('button')].map((button) => button.innerText.trim()),
          defaults: {
            model: (pipeline.querySelector('input[aria-label="' + tr('cpk.defaultModel') + '"]') || {}).value || '',
            config: (pipeline.querySelector('input[aria-label="' + tr('cpk.defaultConfig') + '"]') || {}).value || '',
            phase: pipelineSelects[0] ? pipelineSelects[0].value : '',
            side: pipelineSelects[1] ? pipelineSelects[1].value : ''
          }
        }
      : null,
    modal: dialogInfo(modal),
    toast: toastDismiss
      ? toastDismiss.parentElement.innerText.split(String.fromCharCode(10)).join(' | ')
      : null,
    errors: window.__FFM.errors.slice(0, 3)
  };
`;

const FIRST_SNAPSHOT = `(async () => { ${BOOT} ${SNAPSHOT} })()`;

/**
 * Opens the pipeline modal from the column header of the column that holds the
 * first counted reading (a plain number: no provisional star, no reference
 * dagger), so the probe follows a reading that actually counts towards the rollup.
 */
const OPEN_PIPELINE = `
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
  const headerButton = headRow.children[columnIndex].querySelector('button[aria-label]');
  if (!headerButton || headerButton.getAttribute('aria-label').indexOf(before.headerPrefix) !== 0) {
    return { error: 'no pipeline button on the counted column' };
  }
  const value = cellButton.innerText.trim();
  const label = headerButton.getAttribute('aria-label');
  const context = label.split(': ').slice(1).join(': ');
  headerButton.click();
  await sleep(500);
  return { before, open: (() => { ${SNAPSHOT} })(), value, label, context };
`;

const PIPELINE_DELETE = `
  const pipe = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-cpk-import-pipeline-modal-title"]'
  );
  if (!pipe) return { error: 'the pipeline modal did not open from the column header' };
  const pipeDelete = [...pipe.querySelectorAll('button')].find(
    (button) => button.innerText.trim() === tr('cpk.deleteColumn')
  );
  if (!pipeDelete) return { error: 'the pipeline modal has no Delete column button' };
  pipeDelete.click();
  await sleep(400);
`;

/** Cancel in the confirmation and the pipeline must leave the matrix as it was. */
const CANCEL_PROBE = `(async () => {
  ${BOOT}
  const opened = await (async () => { ${OPEN_PIPELINE} })();
  if (opened.error) return opened;
  const step = await (async () => { ${PIPELINE_DELETE} })();
  if (step && step.error) return step;
  const confirmDialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-delete-cpk-column-title"]'
  );
  if (!confirmDialog) return { error: 'clicking Delete column did not open the confirmation dialog' };
  const confirmOpen = (() => { ${SNAPSHOT} })();
  const cancel = [...confirmDialog.querySelectorAll('button')].find(
    (button) => button.innerText.trim() === tr('ui.cancel')
  );
  if (!cancel) return { error: 'the confirmation dialog has no Cancel button' };
  cancel.click();
  await sleep(350);
  const afterCancelConfirm = (() => { ${SNAPSHOT} })();
  const pipeAfter = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-cpk-import-pipeline-modal-title"]'
  );
  const pipeCancel = pipeAfter
    ? [...pipeAfter.querySelectorAll('button')].find((button) => button.innerText.trim() === tr('ui.cancel'))
    : null;
  if (pipeCancel) pipeCancel.click();
  await sleep(350);
  return { opened, confirmOpen, afterCancelConfirm, after: (() => { ${SNAPSHOT} })() };
})()`;

/** Confirm in the confirmation deletes the column, its readings, and reports the count in a toast. */
const CONFIRM_PROBE = `(async () => {
  ${BOOT}
  const opened = await (async () => { ${OPEN_PIPELINE} })();
  if (opened.error) return opened;
  const step = await (async () => { ${PIPELINE_DELETE} })();
  if (step && step.error) return step;
  const confirmDialog = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-delete-cpk-column-title"]'
  );
  if (!confirmDialog) return { error: 'clicking Delete column did not open the confirmation dialog' };
  const confirmOpen = (() => { ${SNAPSHOT} })();
  const confirm = [...confirmDialog.querySelectorAll('button')].find(
    (button) => button.innerText.trim() === tr('cpk.deleteColumnConfirm')
  );
  if (!confirm) return { error: 'the confirmation dialog has no Delete column button' };
  confirm.click();
  await sleep(650);
  return { opened, confirmOpen, after: (() => { ${SNAPSHOT} })() };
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

      const tr = (...args) => args[0];

      test('the matrix starts with one pipeline button per context column and no dialog', () => {
        assert.ok(initial.columns.length > 1, `only ${initial.columns.length} columns rendered`);
        assert.equal(new Set(initial.columns).size, initial.columns.length, 'two columns share a header label');
        assert.equal(initial.modal, null, 'the confirmation dialog rendered before any delete');
        assert.equal(initial.pipeline, null, 'the pipeline modal rendered before any click');
        assert.equal(initial.toast, null, 'a toast rendered before any delete');
        assert.ok(initial.total > 0, 'the family rollup has no counted cells to compare against');
        assert.ok(initial.specTab, 'the Master Specs tab was not rendered');
        assert.ok(initial.cells.length > 0, 'no counted reading was rendered');
      });

      test('each column header reads as ConfigSide and is a pipeline button', () => {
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
          assert.ok(
            header.context.indexOf(initial.headerPrefix) === 0,
            `the header button is not a pipeline button (${header.context})`
          );
        }
      });

      test('clicking a column header opens the Cpk Data Pipeline modal for that column', () => {
        const modal = cancelled.opened.open.pipeline;
        assert.ok(modal, 'clicking the column header did not open the pipeline modal');
        assert.equal(
          modal.title,
          'Process Capability (Cpk) Data Pipeline — Excel / CSV Upload',
          `the modal title read "${modal.title}"`
        );
        assert.ok(
          modal.buttons.includes('Delete column'),
          `the pipeline buttons were ${JSON.stringify(modal.buttons)}`
        );
        // The context leaves out an empty part, so a demo column without a
        // model reads "Phase · Config · Side" and one with a model reads
        // "Model · Phase · Config · Side".
        const parts = cancelled.opened.context.split(' · ');
        assert.equal(modal.defaults.config, parts[parts.length - 2], `the pipeline default config was "${modal.defaults.config}"`);
        assert.equal(modal.defaults.side, parts[parts.length - 1], `the pipeline default side was "${modal.defaults.side}"`);
        if (parts.length >= 4) {
          assert.equal(modal.defaults.model, parts[0], `the pipeline default model was "${modal.defaults.model}"`);
          assert.equal(modal.defaults.phase, parts[1], `the pipeline default phase was "${modal.defaults.phase}"`);
        } else {
          assert.equal(modal.defaults.phase, parts[0], `the pipeline default phase was "${modal.defaults.phase}"`);
          assert.ok(modal.defaults.model, 'the pipeline default model fell back to blank');
        }
        assert.ok(
          modal.text.indexOf(cancelled.opened.context) >= 0,
          `the pipeline modal did not name the clicked column (${modal.text})`
        );
        assert.equal(cancelled.opened.open.modal, null, 'the delete confirmation opened on the first click');
        assert.deepEqual(
          cancelled.opened.open.columns,
          cancelled.opened.before.columns,
          'opening the pipeline changed the column headers'
        );
        assert.deepEqual(
          cancelled.opened.open.cells,
          cancelled.opened.before.cells,
          'opening the pipeline changed the readings'
        );
      });

      test('Delete column in the pipeline asks before anything is deleted', () => {
        const modal = cancelled.confirmOpen.modal;
        assert.ok(modal, 'clicking Delete column did not open the confirmation dialog');
        assert.equal(modal.title, 'Delete Cpk column', `the dialog title read "${modal.title}"`);
        assert.ok(modal.count > 0, `the dialog reported ${modal.count} readings`);
        assert.ok(modal.buttons.includes('Delete column'), `the dialog buttons were ${JSON.stringify(modal.buttons)}`);
        assert.ok(modal.buttons.includes('Cancel'), `the dialog buttons were ${JSON.stringify(modal.buttons)}`);
        assert.ok(cancelled.confirmOpen.pipeline, 'the pipeline modal closed behind the confirmation');
      });

      test('Cancel leaves the matrix exactly as it was', () => {
        assert.equal(cancelled.afterCancelConfirm.modal, null, 'Cancel left the confirmation open');
        assert.ok(cancelled.afterCancelConfirm.pipeline, 'Cancel in the confirmation closed the pipeline');
        assert.equal(cancelled.after.modal, null, 'the confirmation stayed open');
        assert.equal(cancelled.after.pipeline, null, 'Cancel in the pipeline left it open');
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
          `${after.columns.length} pipeline buttons after deleting one of ${before.columns.length}`
        );
        assert.ok(
          !after.columns.includes(confirmed.opened.label),
          `the deleted column still has its header button (${confirmed.opened.label})`
        );
        for (const label of before.columns.filter((entry) => entry !== confirmed.opened.label)) {
          assert.ok(after.columns.includes(label), `${label} disappeared with the deleted column`);
        }
        assert.ok(
          !after.cells.includes(confirmed.opened.value),
          `the deleted column still shows its reading (${confirmed.opened.value})`
        );
        assert.equal(after.modal, null, 'the confirmation stayed open after Confirm');
        assert.equal(after.pipeline, null, 'the pipeline modal stayed open after Confirm');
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
        assert.ok(toast.indexOf('Deleted Cpk column') >= 0, `the toast read "${toast}"`);
        assert.ok(
          toast.indexOf(`${confirmed.confirmOpen.modal.count} reading(s)`) >= 0,
          `the toast read "${toast}", the dialog counted ${confirmed.confirmOpen.modal.count}`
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
