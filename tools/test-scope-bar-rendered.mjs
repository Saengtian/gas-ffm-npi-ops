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
 * Fails loudly when no Chromium is installed., when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

// Below Tailwind's `sm` breakpoint (640px), where the scope bar collapses.
const VIEWPORT = { width: 390, height: 844 };

// `sm` and up, where the filter groups must wrap rather than scroll sideways.
const WIDE_WIDTHS = [640, 768, 1024, 1280];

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

const OVERFLOW_PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;

  FFM.mount('App', {});
  await sleep(400);

  const toggle = [...document.querySelectorAll('button[aria-controls="global-scope-controls"]')].find(
    (button) => button.offsetParent !== null
  );
  if (!toggle) return { error: 'no visible scope toggle', console: FFM.errors.slice(0, 2) };

  toggle.click();
  await sleep(300);

  const bar = document.querySelector('#global-scope-controls');
  const row = bar ? bar.firstElementChild : null;
  if (!bar || !row) return { error: 'the scope bar was not rendered', console: FFM.errors.slice(0, 2) };

  const more = bar.querySelector('button[aria-controls="global-scope-more"]');
  const result = {
    innerWidth: window.innerWidth,
    docOverflow: document.documentElement.scrollWidth - window.innerWidth,
    barOverflow: bar.scrollWidth - bar.clientWidth,
    rowOverflow: row.scrollWidth - row.clientWidth,
    rowHeight: Math.round(row.getBoundingClientRect().height),
    moreVisible: Boolean(more),
    moreExpanded: false,
    moreMenuOpen: false,
    moreMenuControls: 0,
    filters: bar.querySelectorAll('button[aria-pressed]').length,
    console: FFM.errors.slice(0, 2)
  };
  if (more) {
    more.click();
    await sleep(200);
    const menu = document.getElementById('global-scope-more');
    result.moreExpanded = more.getAttribute('aria-expanded') === 'true';
    result.moreMenuOpen = Boolean(menu && menu.offsetParent !== null);
    result.moreMenuControls = menu ? menu.querySelectorAll('select, input, button').length : 0;
  }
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

      // The expanded phone bar must also fit after the filter data loads.
      // This is the case the stale width-cache bug broke.
      const narrow = await browser.evaluate(OVERFLOW_PROBE);
      if (narrow?.error) throw new Error(`at 390px: ${narrow.error}`);
      if (narrow.console?.length) throw new Error(`at 390px console errors: ${narrow.console.join(' | ')}`);

      test('the expanded scope bar does not overflow at 390px', () => {
        assert.ok(narrow.innerWidth >= 380, `the emulated viewport stayed at ${narrow.innerWidth}px`);
        assert.ok(narrow.docOverflow <= 0, `the page overflows horizontally by ${narrow.docOverflow}px`);
        assert.ok(narrow.barOverflow <= 0, `#global-scope-controls overflows by ${narrow.barOverflow}px`);
        assert.ok(narrow.rowOverflow <= 0, `the scope filter row overflows by ${narrow.rowOverflow}px`);
        assert.equal(narrow.moreVisible, true, 'narrow widths move overflow controls into More...');
      });

      // At `sm` and up the filter groups must wrap onto another line rather
      // than hiding the overflow behind a horizontal scrollbar.
      for (const width of WIDE_WIDTHS) {
        await browser.setViewport(width, 900);
        const wide = await browser.evaluate(OVERFLOW_PROBE);
        if (wide?.error) throw new Error(`at ${width}px: ${wide.error}`);
        if (wide.console?.length) throw new Error(`at ${width}px console errors: ${wide.console.join(' | ')}`);

        test(`the scope bar does not overflow at ${width}px`, () => {
          assert.ok(wide.innerWidth >= width - 20, `the emulated viewport stayed at ${wide.innerWidth}px`);
          assert.ok(wide.docOverflow <= 0, `the page overflows horizontally by ${wide.docOverflow}px`);
          assert.ok(wide.barOverflow <= 0, `#global-scope-controls overflows by ${wide.barOverflow}px`);
          assert.ok(wide.rowOverflow <= 0, `the scope filter row overflows by ${wide.rowOverflow}px`);
          assert.ok(wide.rowHeight <= 44, `the scope bar wraps to ${wide.rowHeight}px tall`);
          assert.equal(wide.moreVisible, true, 'narrow widths move overflow controls into More...');
          assert.equal(wide.moreExpanded, true, 'More... opens its menu');
          assert.equal(wide.moreMenuOpen, true, 'the More... menu is visible');
          assert.ok(wide.moreMenuControls > 0, 'the More... menu contains the overflow controls');
          assert.ok(wide.filters > 0, 'the filters did not render when opened');
        });
      }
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
