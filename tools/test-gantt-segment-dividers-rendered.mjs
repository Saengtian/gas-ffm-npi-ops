/**
 * Rendered check for the Gantt step dividers.
 *
 * The bar segments carry their gate tone classes, and those include a coloured
 * border for the bar edge. That colour can win over a plain neutral border
 * class in the cascade (In Review yellow did), so this test mounts the real App
 * and reads the computed border-right colour of every rendered step segment.
 *
 * Every divider must use the neutral slate/25 colour, and at least one yellow
 * In Review segment must be present so the check covers the tone that used to
 * override it. Fails loudly when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const waitFor = async (check) => {
    for (let i = 0; i < 60; i += 1) {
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
  if (!(await waitFor(() => document.querySelectorAll('[data-gate-bar]').length > 0))) {
    return { error: 'the gantt step segments were not rendered' };
  }
  await sleep(300);

  const parse = (value) => {
    const match = String(value || '').match(/rgba?\\(([^)]+)\\)/);
    if (!match) return null;
    const parts = match[1].split(/[,\\s\\/]+/).map(Number);
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
  };
  const segments = [...document.querySelectorAll('[data-gate-bar]')].map((element) => {
    const style = getComputedStyle(element);
    return {
      gate: element.getAttribute('data-gate-bar'),
      bg: parse(style.backgroundColor),
      divider: parse(style.borderRightColor),
      rightBorderWidth: parseFloat(style.borderRightWidth) || 0,
      dark: document.documentElement.classList.contains('dark')
    };
  });
  const yellow = segments.filter((segment) => segment.bg && segment.bg.r === 253 && segment.bg.g === 224 && segment.bg.b === 71);
  const result = {
    count: segments.length,
    yellowCount: yellow.length,
    yellow: yellow.slice(0, 3),
    distinctDividers: [...new Set(segments.map((segment) => JSON.stringify(segment.divider)))],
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

const browser = await startBrowser({ width: 1600, height: 1200 }).catch((error) => {
  console.error(`FAIL rendered Gantt segment dividers: ${error.message}`);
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
      await browser.setColorScheme('light');
      await browser.navigate(url);
      const measured = await browser.evaluate(PROBE);
      if (measured?.error) throw new Error(measured.error);
      if (measured?.console?.length) {
        throw new Error(`console errors: ${measured.console.join(' | ')}`);
      }

      test('gantt step segments render, including In Review yellow segments', () => {
        assert.ok(measured.count > 0, 'no step segments rendered');
        assert.ok(measured.yellowCount > 0, 'no yellow In Review segments rendered');
        assert.equal(measured.yellow[0].dark, false, 'expected the light theme');
      });

      test('every step divider uses the neutral slate/25 colour', () => {
        const neutral = { r: 15, g: 23, b: 42, a: 0.25 };
        assert.equal(
          measured.distinctDividers.length,
          1,
          `dividers vary: ${measured.distinctDividers.join(', ')}`
        );
        assert.deepEqual(JSON.parse(measured.distinctDividers[0]), neutral);
        for (const segment of measured.yellow) {
          assert.ok(segment.rightBorderWidth > 0, 'yellow segment divider is not drawn');
          assert.deepEqual(
            segment.divider,
            neutral,
            `yellow segment ${segment.gate} divider is not neutral: ${JSON.stringify(segment.divider)}`
          );
        }
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered Gantt segment dividers: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
