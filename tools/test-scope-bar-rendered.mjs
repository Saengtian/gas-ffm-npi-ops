/**
 * Rendered check for the global scope bar: it is always shown as one line,
 * and the controls that do not fit sit in the More... menu.
 *
 * Mounts the real <App/> from the compiled sources at a phone width and at
 * `sm` and up. The layout is measured in a real headless Chromium, so the
 * row height, the More... menu and horizontal overflow are checked as they
 * render. Fails loudly when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

// Below Tailwind's `sm` breakpoint (640px), where the row only fits a few controls.
const VIEWPORT = { width: 390, height: 844 };

// `sm` and up, where the row must still keep every control on one line.
const WIDE_WIDTHS = [640, 768, 1024, 1280];

const PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;

  FFM.mount('App', {});
  await sleep(400);
  // The row measures its controls after the first paint, then mounts More...
  for (let i = 0; i < 20 && !document.querySelector('#global-scope-more, button[aria-controls="global-scope-more"]'); i += 1) {
    await sleep(100);
  }

  const bar = document.querySelector('#global-scope-controls');
  if (!bar) return { error: 'the scope bar was not rendered', console: FFM.errors.slice(0, 2) };

  const hasToggle = Boolean(document.querySelector('button[aria-controls="global-scope-controls"]'));
  const row = bar.firstElementChild;
  const more = bar.querySelector('button[aria-controls="global-scope-more"]');
  const result = {
    display: getComputedStyle(bar).display,
    hasToggle,
    filters: bar.querySelectorAll('button[aria-pressed]').length,
    rowHeight: row ? Math.round(row.getBoundingClientRect().height) : null,
    moreVisible: Boolean(more),
    moreExpanded: false,
    moreMenuOpen: false,
    moreMenuControls: 0,
    moreClosed: false,
    console: FFM.errors.slice(0, 2)
  };
  if (more) {
    more.click();
    await sleep(200);
    const menu = document.getElementById('global-scope-more');
    result.moreExpanded = more.getAttribute('aria-expanded') === 'true';
    result.moreMenuOpen = Boolean(menu && menu.offsetParent !== null);
    result.moreMenuControls = menu ? menu.querySelectorAll('select, input, button').length : 0;
    more.click();
    await sleep(200);
    result.moreClosed = more.getAttribute('aria-expanded') === 'false';
  }
  FFM.unmount();
  return result;
})()`;

const OVERFLOW_PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;

  FFM.mount('App', {});
  await sleep(400);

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
  if (browser) {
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

      test('the scope bar is always shown on a phone width', () => {
        assert.notEqual(measured.display, 'none', `#global-scope-controls rendered with display:${measured.display}`);
        assert.equal(measured.hasToggle, false, 'a collapse toggle is still in the scope bar');
        assert.ok(measured.filters > 0, 'no button[aria-pressed] rendered inside #global-scope-controls');
      });

      test('the scope row stays one line and moves overflow into More...', () => {
        assert.ok(measured.rowHeight <= 44, `the scope row is ${measured.rowHeight}px tall, expected one line`);
        assert.equal(measured.moreVisible, true, 'narrow widths move overflow controls into More...');
        assert.equal(measured.moreExpanded, true, 'More... opens its menu');
        assert.equal(measured.moreMenuOpen, true, 'the More... menu is visible');
        assert.ok(measured.moreMenuControls > 0, 'the More... menu contains the overflow controls');
        assert.equal(measured.moreClosed, true, 'a second click closes the More... menu');
      });

      const narrow = await browser.evaluate(OVERFLOW_PROBE);
      if (narrow?.error) throw new Error(`at 390px: ${narrow.error}`);
      if (narrow.console?.length) throw new Error(`at 390px console errors: ${narrow.console.join(' | ')}`);

      test('the scope bar does not overflow at 390px', () => {
        assert.ok(narrow.innerWidth >= 380, `the emulated viewport stayed at ${narrow.innerWidth}px`);
        assert.ok(narrow.docOverflow <= 0, `the page overflows horizontally by ${narrow.docOverflow}px`);
        assert.ok(narrow.barOverflow <= 0, `#global-scope-controls overflows by ${narrow.barOverflow}px`);
        assert.ok(narrow.rowOverflow <= 0, `the scope filter row overflows by ${narrow.rowOverflow}px`);
        assert.equal(narrow.moreVisible, true, 'narrow widths move overflow controls into More...');
      });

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
          assert.ok(wide.filters > 0, 'the filters did not render');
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
