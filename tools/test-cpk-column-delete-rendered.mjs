/**
 * Deleting a column in the Cpk matrix is a persisted view preference, so the
 * behaviour spans four states that only a real browser can prove: the column's
 * cells become holes, the family rollup stops counting it, a reload brings it
 * back still hidden, and the restore-all chip puts every column back and leaves
 * nothing in storage.
 *
 * The view keeps one key per column variant, so the test deletes a column that
 * actually holds a counted reading and follows that reading through the four
 * states instead of trusting a count alone.
 *
 * Skipped, loudly, when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

// The harness serves the app with this spreadsheet id, so the hidden-column key
// is the scoped one rather than the bare, pre-scoping key.
const STORAGE_KEY = 'ffm-cpk-hidden-columns:LOCAL_PREVIEW';

const VIEWPORT = { width: 1440, height: 1000 };

// Demo seeds: enough runs per variant for the demo workspace to build a matrix
// with several context columns instead of a single seed run.
const DEMO = '{ runsPerVariant: 4, readingsPerSpec: 3, seed: 11 }';

/**
 * Sets the demo workspace, mounts <App/> and opens Record -> Cpk. Every probe
 * starts from here, so a reload re-enters the view the same way.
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

/** Everything the four states compare. */
const SNAPSHOT = `
  const flat = (element) => element.innerText.split(String.fromCharCode(10)).join(' | ');
  const familyHeading = [...document.querySelectorAll('h3')].find(
    (heading) => heading.innerText.toUpperCase().indexOf('FAMILY') >= 0
  );
  if (!familyHeading) return { error: 'no Cpk family section was rendered' };
  const familyText = flat(familyHeading.parentElement.parentElement);
  const afterParen = familyText.split('(')[1];
  const ratio = afterParen ? afterParen.split(')')[0].split('/').map(Number) : null;
  const chip = document.querySelector('button[aria-label="' + tr('cpk.restoreAllColumns') + '"]');
  const cells = [...document.querySelectorAll('tbody td button')]
    .map((button) => button.innerText.trim())
    .filter((text) => text && !Number.isNaN(Number(text)));
  const hiddenColumns = (() => {
    const raw = localStorage.getItem('${STORAGE_KEY}');
    if (raw === null) return null;
    try {
      return JSON.parse(raw);
    } catch (error) {
      return 'unparseable: ' + raw;
    }
  })();
  return {
    familyText,
    green: ratio ? ratio[0] : null,
    total: ratio ? ratio[1] : null,
    deleteButtons: document.querySelectorAll('button[aria-label^="' + tr('cpk.deleteColumn') + ':"]').length,
    restoreButtons: document.querySelectorAll('button[aria-label^="' + tr('cpk.restoreColumn') + ':"]').length,
    chip: chip ? chip.innerText.trim() : null,
    holes: document.querySelectorAll('tbody td[aria-hidden="true"]').length,
    cells,
    hiddenColumns,
    errors: window.__FFM.errors.slice(0, 3)
  };
`;

const FIRST_SNAPSHOT = `(async () => { ${BOOT} ${SNAPSHOT} })()`;

/**
 * Deletes the column that holds the first counted reading, so the rollup has to
 * lose exactly one counted cell, then reports the view and the reading's value.
 */
const DELETE_PROBE = `(async () => {
  ${BOOT}
  const before = (() => { ${SNAPSHOT} })();
  if (before.error) return before;

  const cellButton = [...document.querySelectorAll('tbody td button')].find((button) => {
    const text = button.innerText.trim();
    // A counted value: a number, no reference dagger, no provisional star.
    return text && !Number.isNaN(Number(text)) && text.indexOf('*') < 0 && text.indexOf(String.fromCharCode(8224)) < 0;
  });
  if (!cellButton) return { error: 'no counted Cpk cell was rendered' };
  const cell = cellButton.closest('td');
  const row = cell.closest('tr');
  // The label cell sits at index 0 of a body row; the column header row holds
  // only the context columns, so the column position is the index minus one.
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
  await sleep(600);
  const after = (() => { ${SNAPSHOT} })();
  if (after.error) return after;
  return { before, after, value, label, errors: after.errors };
})()`;

/** A reload re-renders the same view; the hidden column must still be hidden. */
const RELOAD_PROBE = `(async () => { ${BOOT} const snapshot = (() => { ${SNAPSHOT} })(); return snapshot; })()`;

/** The restore-all chip must bring every column back and empty the storage. */
const RESTORE_PROBE = `(async () => { ${BOOT}
  const chip = document.querySelector('button[aria-label="' + tr('cpk.restoreAllColumns') + '"]');
  if (!chip) return { error: 'the restore-all chip was not rendered' };
  chip.click();
  await sleep(600);
  return (() => { ${SNAPSHOT} })();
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
      const deleted = await browser.evaluate(DELETE_PROBE);
      if (deleted?.error) throw new Error(deleted.error);
      if (deleted.after?.errors?.length) throw new Error(`console errors: ${deleted.after.errors.join(' | ')}`);

      // A real reload, not another mount: the hidden set has to come back from
      // storage, the way it does for the next person who opens the workbook.
      await browser.navigate(url);
      const reloaded = await browser.evaluate(RELOAD_PROBE);
      if (reloaded?.error) throw new Error(reloaded.error);
      if (reloaded.errors?.length) throw new Error(`console errors after reload: ${reloaded.errors.join(' | ')}`);

      await browser.navigate(url);
      const restored = await browser.evaluate(RESTORE_PROBE);
      if (restored?.error) throw new Error(restored.error);

      test('the matrix starts with every context column and no hidden state', () => {
        assert.ok(initial.deleteButtons > 1, `only ${initial.deleteButtons} columns rendered`);
        assert.equal(initial.restoreButtons, 0, 'a restore button was rendered before anything was hidden');
        assert.equal(initial.chip, null, 'the restore-all chip rendered with nothing hidden');
        assert.equal(initial.holes, 0, 'hatched hole cells rendered before anything was hidden');
        assert.ok(initial.total > 0, 'the family rollup has no counted cells to compare against');
        assert.equal(initial.hiddenColumns, null, `storage held ${JSON.stringify(initial.hiddenColumns)} before any delete`);
      });

      test('deleting a column replaces its cells with holes and leaves a restore chip', () => {
        assert.equal(
          deleted.after.deleteButtons,
          deleted.before.deleteButtons - 1,
          'the deleted column still has a delete button'
        );
        assert.equal(deleted.after.restoreButtons, 1, 'the hole does not offer a restore button');
        assert.equal(deleted.after.chip, '1 hidden column', `the chip read "${deleted.after.chip}"`);
        assert.ok(deleted.after.holes > 0, 'no hatched hole cells replaced the deleted column');
        assert.ok(
          !deleted.after.cells.includes(deleted.value),
          `the deleted column still shows its reading (${deleted.value})`
        );
        assert.ok(deleted.before.cells.includes(deleted.value), 'the probe did not pick a rendered reading');
      });

      test('the section rollup stops counting the deleted column', () => {
        assert.equal(
          deleted.after.total,
          deleted.before.total - 1,
          `the rollup counted ${deleted.after.total} cells after deleting one, down from ${deleted.before.total}`
        );
        assert.ok(
          deleted.after.familyText.indexOf('1 hidden column') >= 0,
          `the family header does not report the hole: ${deleted.after.familyText}`
        );
      });

      test('the hidden column is written to this workbook\'s storage key', () => {
        assert.ok(Array.isArray(deleted.after.hiddenColumns), `storage held ${JSON.stringify(deleted.after.hiddenColumns)}`);
        assert.equal(deleted.after.hiddenColumns.length, 1, 'the storage key does not hold exactly one column');
        assert.ok(
          deleted.label.indexOf('Delete column:') === 0,
          `the deleted column was not a context column: ${deleted.label}`
        );
      });

      test('reloading keeps the column hidden', () => {
        assert.equal(reloaded.deleteButtons, deleted.after.deleteButtons, 'the reload brought the delete button back');
        assert.equal(reloaded.restoreButtons, 1, 'the reload lost the hole');
        assert.equal(reloaded.chip, '1 hidden column', `the chip read "${reloaded.chip}" after reload`);
        assert.ok(!reloaded.cells.includes(deleted.value), 'the reloaded matrix shows the hidden reading again');
        assert.equal(reloaded.total, deleted.after.total, 'the rollup changed across the reload');
      });

      test('the restore-all chip brings every column back and empties storage', () => {
        assert.equal(restored.deleteButtons, deleted.before.deleteButtons, 'not every column came back');
        assert.equal(restored.restoreButtons, 0, 'a hole survived the restore');
        assert.equal(restored.chip, null, 'the restore-all chip is still rendered');
        assert.equal(restored.holes, 0, 'hatched hole cells survived the restore');
        assert.ok(restored.cells.includes(deleted.value), 'the restored column did not render its reading again');
        assert.equal(restored.total, deleted.before.total, 'the rollup did not return to its original total');
        assert.deepEqual(restored.hiddenColumns, [], `storage still holds ${JSON.stringify(restored.hiddenColumns)}`);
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
