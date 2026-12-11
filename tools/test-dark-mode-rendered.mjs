/**
 * Dark mode is a class on <html>, chosen by the Index.html bootstrap from the
 * saved preference or `prefers-color-scheme`. Every rendered test so far ran in
 * the default light theme, so a dark-only width or a low-contrast pair could
 * ship unseen.
 *
 * This emulates `prefers-color-scheme: dark` through the headless driver (the
 * harness now runs the same bootstrap as the real shell), then measures:
 *
 *  - the scope bar at phone, tablet and desktop widths;
 *  - the six-column Master Specifications table at desktop widths;
 *  - the Program Setup dialog at phone and desktop widths.
 *
 * Each surface must fit (no horizontal overflow) and stay legible: sampled text
 * against its effective background must reach a 4.5:1 contrast ratio (WCAG AA
 * for normal text), and the shell itself must actually be dark.
 *
 * Skipped, loudly, when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const SCOPE_WIDTHS = [390, 768, 1024, 1280];
const TABLE_WIDTHS = [1024, 1280];
const DIALOG_WIDTHS = [390, 1024];

const HELPERS = String.raw`
  const parseColor = (value) => {
    const match = String(value || '').match(/rgba?\(([^)]+)\)/);
    if (!match) return null;
    const parts = match[1].split(/[,\s\/]+/).map(Number);
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  };
  const luminance = (color) => {
    const channel = (value) => {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
  };
  const backgroundOf = (element) => {
    for (let node = element; node; node = node.parentElement) {
      const color = parseColor(getComputedStyle(node).backgroundColor);
      if (color && color.a > 0.5) return color;
    }
    return parseColor(getComputedStyle(document.body).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 };
  };
  const contrastOf = (element) => {
    const foreground = parseColor(getComputedStyle(element).color);
    if (!foreground) return null;
    const a = luminance(foreground);
    const b = luminance(backgroundOf(element));
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  const legible = (elements) => {
    const samples = [];
    for (const element of elements) {
      if (!element || element.offsetParent === null) continue;
      if (!(element.textContent || '').trim()) continue;
      if (Number(getComputedStyle(element).opacity) < 0.99) continue;
      const ratio = contrastOf(element);
      if (ratio === null) continue;
      samples.push({ text: (element.textContent || '').trim().slice(0, 36), ratio: Math.round(ratio * 100) / 100 });
    }
    samples.sort((a, b) => a.ratio - b.ratio);
    return samples.slice(0, 3);
  };
  const shellState = () => {
    const shell = document.querySelector('.app-shell');
    const background = shell ? backgroundOf(shell) : parseColor(getComputedStyle(document.body).backgroundColor);
    return {
      dark: document.documentElement.classList.contains('dark'),
      scheme: window.matchMedia('(prefers-color-scheme: dark)').matches,
      backgroundLuminance: Math.round(luminance(background) * 1000) / 1000,
      shellContrast: shell ? Math.round(contrastOf(shell) * 100) / 100 : null
    };
  };
`;

const SCOPE_PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  FFM.mount('App', {});
  await sleep(500);
${HELPERS}

  const toggle = [...document.querySelectorAll('button[aria-controls="global-scope-controls"]')].find(
    (button) => button.offsetParent !== null
  );
  if (!toggle) return { error: 'no visible scope toggle', console: FFM.errors.slice(0, 2) };
  if (toggle.getAttribute('aria-expanded') === 'false') {
    toggle.click();
    await sleep(350);
  }

  const bar = document.querySelector('#global-scope-controls');
  if (!bar) return { error: 'the scope bar was not rendered', console: FFM.errors.slice(0, 2) };
  const row = bar.firstElementChild;
  const samples = legible([...bar.querySelectorAll('button[aria-pressed]')]);
  if (samples.length === 0) return { error: 'the scope bar rendered no legible filter buttons' };

  return {
    ...shellState(),
    display: getComputedStyle(bar).display,
    barOverflow: bar.scrollWidth - bar.clientWidth,
    rowOverflow: row ? row.scrollWidth - row.clientWidth : null,
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    filters: bar.querySelectorAll('button[aria-pressed]').length,
    samples,
    console: FFM.errors.slice(0, 2)
  };
})()`;

const TABLE_PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  FFM.mount('App', {});
  await sleep(500);
${HELPERS}

  const nav = document.querySelector('nav');
  const header = [...nav.querySelectorAll('button[aria-expanded]')][2];
  if (!header) return { error: 'the Record group header was not rendered', console: FFM.errors.slice(0, 2) };
  if (header.getAttribute('aria-expanded') !== 'true') {
    header.click();
    await sleep(300);
  }
  const entries = [...header.parentElement.querySelectorAll('button')].filter((button) => button !== header);
  if (entries.length !== 3) return { error: 'the Record group rendered ' + entries.length + ' entries' };
  entries[1].click();
  await sleep(600);

  const tab = [...document.querySelectorAll('button')].find((button) =>
    /Master Specifications/.test(button.textContent || '')
  );
  if (!tab) return { error: 'the Master Specifications tab was not rendered' };
  tab.click();
  await sleep(500);

  const table = [...document.querySelectorAll('table')].find((candidate) =>
    (candidate.textContent || '').includes('Limits (LSL / Nom / USL)')
  );
  if (!table) return { error: 'the Master Specifications table did not render', console: FFM.errors.slice(0, 2) };

  const scroller = table.closest('[class*="overflow-x-auto"]') || table.parentElement;
  const cells = [
    ...table.querySelectorAll('thead th, tbody td')
  ].slice(0, 10).concat([...table.querySelectorAll('tbody td span')].slice(0, 6));
  const samples = legible(cells);
  if (samples.length === 0) return { error: 'the spec table rendered no legible cells' };

  return {
    ...shellState(),
    columns: table.querySelectorAll('thead th').length,
    rows: table.querySelectorAll('tbody tr').length,
    tableOverflow: scroller.scrollWidth - scroller.clientWidth,
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    samples,
    console: FFM.errors.slice(0, 2)
  };
})()`;

const DIALOG_PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  FFM.mount('App', {});
  await sleep(500);
${HELPERS}

  const nav = document.querySelector('nav');
  const header = [...nav.querySelectorAll('button[aria-expanded]')][2];
  if (!header) return { error: 'the Record group header was not rendered', console: FFM.errors.slice(0, 2) };
  if (header.getAttribute('aria-expanded') !== 'true') {
    header.click();
    await sleep(300);
  }
  const entries = [...header.parentElement.querySelectorAll('button')].filter((button) => button !== header);
  entries[0].click();
  await sleep(600);

  const modal = document.querySelector('[aria-modal="true"]');
  if (!modal) return { error: 'Program Setup did not open a dialog', console: FFM.errors.slice(0, 2) };

  const rect = modal.getBoundingClientRect();
  const samples = legible([
    modal.querySelector('h2'),
    ...modal.querySelectorAll('h3, label, button')
  ].slice(0, 12));
  if (samples.length === 0) return { error: 'the dialog rendered no legible text' };

  return {
    ...shellState(),
    left: Math.round(rect.left),
    right: Math.round(rect.right),
    width: Math.round(rect.width),
    innerWidth: window.innerWidth,
    modalOverflow: modal.scrollWidth - modal.clientWidth,
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    samples,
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

function assertDark(measured, where) {
  assert.equal(measured.dark, true, `the dark class was not applied (${where})`);
  assert.equal(measured.scheme, true, `prefers-color-scheme: dark did not reach the page (${where})`);
  assert.ok(
    measured.backgroundLuminance < 0.12,
    `the shell background is still light (luminance ${measured.backgroundLuminance}) at ${where}`
  );
  assert.ok(
    measured.shellContrast >= 7,
    `the shell text contrast is only ${measured.shellContrast}:1 at ${where}`
  );
}

function assertLegible(measured, where) {
  const worst = measured.samples[0];
  assert.ok(worst, `no text sample at ${where}`);
  assert.ok(
    worst.ratio >= 4.5,
    `"${worst.text}" is ${worst.ratio}:1 against its background at ${where}`
  );
}

let browser = null;
try {
  browser = await startBrowser({ width: 1024, height: 900 }).catch((error) => {
    console.error(`FAIL rendered dark mode: ${error.message}`);
    process.exitCode = 1;
    return null;
  });

  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered dark mode: no Chrome or Edge found on this machine');
  } else {
    await browser.setColorScheme('dark');

    const harness = await buildHarness(['App']);
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(harness);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/`;

    try {
      await browser.navigate(url);

      for (const width of SCOPE_WIDTHS) {
        await browser.setViewport(width, 900);
        const scope = await browser.evaluate(SCOPE_PROBE);
        if (scope?.error) throw new Error(`at ${width}px: ${scope.error}`);
        if (scope.console?.length) throw new Error(`at ${width}px console errors: ${scope.console.join(' | ')}`);

        test(`the dark scope bar fits and stays legible at ${width}px`, () => {
          assertDark(scope, `scope ${width}px`);
          assert.notEqual(scope.display, 'none', 'the scope bar stayed collapsed after the toggle');
          assert.ok(scope.filters > 0, 'no scope filter buttons rendered');
          assert.ok(scope.barOverflow <= 0, `the scope bar overflows by ${scope.barOverflow}px`);
          assert.ok(scope.rowOverflow <= 0, `the scope filter row overflows by ${scope.rowOverflow}px`);
          assert.ok(scope.docOverflow <= 0, `the page overflows horizontally by ${scope.docOverflow}px`);
          assertLegible(scope, `scope ${width}px`);
        });
      }

      for (const width of TABLE_WIDTHS) {
        await browser.setViewport(width, 900);
        const table = await browser.evaluate(TABLE_PROBE);
        if (table?.error) throw new Error(`at ${width}px: ${table.error}`);
        if (table.console?.length) throw new Error(`at ${width}px console errors: ${table.console.join(' | ')}`);

        test(`the dark Master Specifications table fits and stays legible at ${width}px`, () => {
          assertDark(table, `specs ${width}px`);
          assert.equal(table.columns, 6, `the table rendered ${table.columns} columns`);
          assert.ok(table.rows > 0, 'the table rendered an empty tbody');
          assert.ok(table.tableOverflow <= 0, `the table scrolls sideways by ${table.tableOverflow}px`);
          assert.ok(table.docOverflow <= 0, `the page overflows horizontally by ${table.docOverflow}px`);
          assertLegible(table, `specs ${width}px`);
        });
      }

      for (const width of DIALOG_WIDTHS) {
        await browser.setViewport(width, 900);
        const dialog = await browser.evaluate(DIALOG_PROBE);
        if (dialog?.error) throw new Error(`at ${width}px: ${dialog.error}`);
        if (dialog.console?.length) throw new Error(`at ${width}px console errors: ${dialog.console.join(' | ')}`);

        test(`the dark Program Setup dialog fits and stays legible at ${width}px`, () => {
          assertDark(dialog, `dialog ${width}px`);
          assert.ok(dialog.left >= -1, `the dialog starts ${dialog.left}px off-screen`);
          assert.ok(
            dialog.right <= dialog.innerWidth + 1,
            `the dialog ends ${dialog.right - dialog.innerWidth}px past the viewport`
          );
          assert.ok(dialog.modalOverflow <= 1, `the dialog content overflows by ${dialog.modalOverflow}px`);
          assert.ok(dialog.docOverflow <= 0, `the page overflows horizontally by ${dialog.docOverflow}px`);
          assertLegible(dialog, `dialog ${width}px`);
        });
      }
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered dark mode: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
