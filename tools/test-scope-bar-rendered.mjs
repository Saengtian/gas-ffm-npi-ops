/**
 * Rendered counterpart to the markup-only checks: nothing else covers the
 * scope bar, so this mounts the real <App/> from the compiled sources at a
 * phone width and exercises the one control that exists only below `sm`.
 *
 * The mobile scope behaviour is a live state gate — the filters are in the DOM
 * either way, and CSS alone decides whether they show. Reading the source could
 * not prove that clicking the toggle actually flips `aria-expanded` and makes
 * the filter buttons appear, so this runs in a real headless Chromium.
 *
 * Skipped, loudly, when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

// Below Tailwind's `sm` breakpoint (640px), where the scope bar collapses.
const VIEWPORT = { width: 390, height: 844 };

const PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;

  FFM.mount('App', {});
  await sleep(400);

  const bar = document.querySelector('#global-scope-controls');
  if (!bar) return { error: 'the scope bar was not rendered', console: FFM.errors.slice(0, 2) };

  const toggle = document.querySelector('button[aria-controls="global-scope-controls"]');
  if (!toggle) return { error: 'the scope toggle was not rendered', console: FFM.errors.slice(0, 2) };

  const initialDisplay = getComputedStyle(bar).display;
  const initialExpanded = toggle.getAttribute('aria-expanded');

  toggle.click();
  await sleep(300);

  const opened = document.querySelector('button[aria-controls="global-scope-controls"]');
  const openDisplay = getComputedStyle(document.querySelector('#global-scope-controls')).display;
  const openExpanded = opened ? opened.getAttribute('aria-expanded') : null;
  const filters = document.querySelectorAll('#global-scope-controls button[aria-pressed]').length;

  // A second click must close the same gate again.
  const toggleAgain = document.querySelector('button[aria-controls="global-scope-controls"]');
  toggleAgain.click();
  await sleep(300);
  const closedDisplay = getComputedStyle(document.querySelector('#global-scope-controls')).display;
  const closedExpanded = toggleAgain.getAttribute('aria-expanded');

  FFM.unmount();
  return { initialDisplay, initialExpanded, openDisplay, openExpanded, filters, closedDisplay, closedExpanded, console: FFM.errors.slice(0, 2) };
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
  console.error(`FAIL rendered scope bar: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered scope bar: no Chrome or Edge found on this machine');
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
      if (measured.console?.length) throw new Error(`console errors: ${measured.console.join(' | ')}`);

      test('the scope filters start collapsed on a phone width', () => {
        assert.equal(measured.initialDisplay, 'none', `#global-scope-controls rendered with display:${measured.initialDisplay}`);
        assert.equal(measured.initialExpanded, 'false', `toggle reported aria-expanded=${measured.initialExpanded}`);
      });

      test('clicking the toggle expands the scope bar', () => {
        assert.equal(measured.openExpanded, 'true', `toggle reported aria-expanded=${measured.openExpanded} after the click`);
        assert.notEqual(measured.openDisplay, 'none', 'the filters stayed display:none after the toggle');
      });

      test('the expanded scope bar contains filter buttons', () => {
        assert.ok(measured.filters > 0, 'no button[aria-pressed] appeared inside #global-scope-controls');
      });

      test('clicking the toggle again collapses the scope bar', () => {
        assert.equal(measured.closedExpanded, 'false', `toggle reported aria-expanded=${measured.closedExpanded} after the second click`);
        assert.equal(measured.closedDisplay, 'none', `#global-scope-controls rendered with display:${measured.closedDisplay} after the second click`);
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered scope bar: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
