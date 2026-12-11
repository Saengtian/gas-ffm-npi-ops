/**
 * The Master Specifications table was refitted from 14 columns to 6 so it fits
 * a desktop content pane without a horizontal scrollbar. Nothing guarded that
 * fit: the repository table sits in `overflow-x-auto`, so a seventh column or a
 * wider cell would silently bring the scrollbar back instead of failing.
 *
 * This mounts the real <App/>, opens Cpk & Master Specs → Master Specifications,
 * and measures the table and its scroll container at the two widths the refit
 * targets. The initial workspace ships real spec rows, so the measurement is
 * taken with content, not an empty tbody.
 *
 * Skipped, loudly, when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const WIDTHS = [
  { width: 1024, height: 900 },
  { width: 1280, height: 900 }
];

const PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;

  window.__FFM_DEMO__ = { readingsPerSpec: 3, seed: 23 };
  FFM.mount('App', {});
  await sleep(500);

  const nav = document.querySelector('nav');
  if (!nav) return { error: 'the app shell did not render a nav', console: FFM.errors.slice(0, 2) };

  // Record group, second entry in the rail: Program Setup, Cpk, Costs.
  const header = [...nav.querySelectorAll('button[aria-expanded]')][2];
  if (!header) return { error: 'the Record group header was not rendered', console: FFM.errors.slice(0, 2) };
  if (header.getAttribute('aria-expanded') !== 'true') {
    header.click();
    await sleep(300);
  }
  const entries = [...header.parentElement.querySelectorAll('button')].filter((button) => button !== header);
  if (entries.length !== 3) {
    return { error: 'the Record group rendered ' + entries.length + ' entries', console: FFM.errors.slice(0, 2) };
  }
  entries[1].click();
  await sleep(700);

  if ([...document.querySelectorAll('h2')].some((heading) => heading.textContent.trim() === 'Something went wrong')) {
    return { error: 'the Cpk matrix failed to render with demo readings', console: FFM.errors.slice(0, 2) };
  }
  const cpkTable = document.querySelector('main table');
  if (!cpkTable) return { error: 'the Cpk matrix table did not render', console: FFM.errors.slice(0, 2) };
  const cpkRows = cpkTable.querySelectorAll('tbody tr').length;
  const cpkColumns = cpkTable.querySelectorAll('thead th').length;

  const tab = [...document.querySelectorAll('button')].find((button) =>
    /Master Specifications/.test(button.textContent || '')
  );
  if (!tab) return { error: 'no Master Specifications tab', console: FFM.errors.slice(0, 2) };
  tab.click();
  await sleep(600);

  const table = [...document.querySelectorAll('table')].find((candidate) =>
    (candidate.textContent || '').includes('Limits (LSL / Nom / USL)')
  );
  if (!table) return { error: 'the Master Specifications table did not render', console: FFM.errors.slice(0, 2) };

  const scroller = table.closest('[class*="overflow-x-auto"]') || table.parentElement;

  // A deliberately wide child proves this measurement sees a real horizontal
  // overflow, so a passing zero is not an artefact of measuring the wrong box.
  const canary = document.createElement('div');
  canary.style.cssText = 'width:' + (scroller.clientWidth + 120) + 'px;height:1px;';
  scroller.appendChild(canary);
  const canaryOverflow = scroller.scrollWidth - scroller.clientWidth;
  canary.remove();
  if (canaryOverflow <= 0) {
    return { error: 'the measurement missed a deliberate 120px overflow (' + canaryOverflow + 'px)' };
  }

  const heading = document.querySelector('header h1');
  return {
    canaryOverflow,
    tableOverflow: table.scrollWidth - table.clientWidth,
    scrollerOverflow: scroller.scrollWidth - scroller.clientWidth,
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    rows: table.querySelectorAll('tbody tr').length,
    columns: table.querySelectorAll('thead th').length,
    tableWidth: table.clientWidth,
    scrollerWidth: scroller.clientWidth,
    cpkRows,
    cpkColumns,
    heading: (heading ? heading.textContent : '').trim(),
    console: FFM.errors.slice(0, 2)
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

let browser = null;
try {
  browser = await startBrowser(WIDTHS[0]).catch((error) => {
    console.error(`FAIL rendered master-specs fit: ${error.message}`);
    process.exitCode = 1;
    return null;
  });

  if (!browser) {
    console.log('SKIP rendered master-specs fit: no Chrome or Edge found on this machine');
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

      for (const { width, height } of WIDTHS) {
        await browser.setViewport(width, height);
        const measured = await browser.evaluate(PROBE);
        if (measured?.error) {
          const detail = measured.console?.length ? `: ${measured.console.join(' | ')}` : '';
          throw new Error(`at ${width}px: ${measured.error}${detail}`);
        }
        if (measured.console?.length) throw new Error(`at ${width}px console errors: ${measured.console.join(' | ')}`);

        test(`Cpk matrix renders with demo readings at ${width}px`, () => {
          assert.ok(measured.cpkRows > 0, 'the Cpk matrix rendered no data rows');
          assert.ok(measured.cpkColumns > 0, 'the Cpk matrix rendered no columns');
        });

        test(`Master Specifications renders six columns with rows at ${width}px`, () => {
          assert.equal(measured.columns, 6, `the table rendered ${measured.columns} columns`);
          assert.ok(measured.rows > 0, 'the table rendered an empty tbody');
          assert.ok(/Cpk/i.test(measured.heading), `the Cpk view did not open (heading: ${measured.heading})`);
        });

        test(`the spec table does not scroll horizontally at ${width}px`, () => {
          assert.ok(
            measured.tableOverflow <= 0,
            `table scrollWidth exceeds clientWidth by ${measured.tableOverflow}px (${measured.tableWidth}px wide)`
          );
          assert.ok(measured.canaryOverflow > 0, 'the measurement did not see its own overflowing child');
          assert.ok(
            measured.scrollerOverflow <= 0,
            `the table's scroll container overflows by ${measured.scrollerOverflow}px (${measured.scrollerWidth}px wide)`
          );
          assert.ok(measured.docOverflow <= 0, `the page overflows horizontally by ${measured.docOverflow}px`);
        });
      }
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered master-specs fit: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
