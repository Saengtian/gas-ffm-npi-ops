/**
 * Rendered checks for Today outside the Gantt timeline range:
 *
 *  - the Today button is disabled and the Today marker is hidden;
 *  - a Today before the plan opens on the earliest plan date (start of chart);
 *  - a Today after the plan opens on the latest plan date (end of chart).
 *
 * Mounts the real App with demo data built on the real date, then pins the
 * browser date before the Build Timeline view mounts. Fails loudly when no
 * Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const FIND_SCROLLER = `
  const chart = document.querySelector('[data-gantt-chart]');
  let sc = chart && chart.parentElement;
  while (sc && !(sc.scrollWidth > sc.clientWidth && sc.className.includes('overflow-auto'))) {
    sc = sc.parentElement;
  }
`;

const makeProbe = (iso) => `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const waitFor = async (check, tries = 80) => {
    for (let i = 0; i < tries; i += 1) {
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
  const hasNav = await waitFor(() => {
    nav = [...document.querySelectorAll('nav button')].find(
      (button) => button.textContent.indexOf(tr('nav.projects')) >= 0
    );
    return Boolean(nav);
  });
  if (!hasNav) return { error: 'the Build Plan & Status nav item was not rendered' };

  // The demo workspace is built on mount with the real date. Pin Today only
  // now, so the plan dates stay in 2026 while Today lands outside the range.
  const RealDate = window.Date;
  const fixedMs = RealDate.parse('${iso}');
  class FakeDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(fixedMs);
      else super(...args);
    }
    static now() { return fixedMs; }
  }
  window.Date = FakeDate;
  nav.click();

  let tab = null;
  const hasTab = await waitFor(() => {
    tab = [...document.querySelectorAll('[role="tab"]')].find(
      (button) => button.textContent.indexOf(tr('nav.timeline')) >= 0
    );
    return Boolean(tab);
  });
  if (!hasTab) return { error: 'the Build Timeline tab was not rendered' };
  tab.click();

  const hasChart = await waitFor(() => Boolean(document.querySelector('[data-gantt-chart]')));
  if (!hasChart) return { error: 'the timeline rows were not rendered' };
  ${FIND_SCROLLER}
  if (!sc) return { error: 'the timeline scroller was not rendered' };

  const todayButton = [...document.querySelectorAll('button')].find(
    (button) => button.getAttribute('title') === tr('timeline.todayHint')
  );
  await waitFor(() => Boolean(todayButton) && todayButton.disabled && sc.scrollLeft > 0);
  await sleep(300);

  const todayBadge = [...document.querySelectorAll('span')].find(
    (span) => /bg-rose-500/.test(span.className) && /today/i.test(span.textContent.trim())
  );
  const svg = document.querySelector('[data-testid="gantt-dep-links"]');
  const chartLeft = svg ? parseFloat(svg.style.left) || 0 : null;
  const outlineHead = [...sc.querySelectorAll('div')].find(
    (el) =>
      el.className.includes('w-[280px]') &&
      el.className.includes('py-2.5') &&
      el.classList.contains('sticky')
  );
  const outlineW = outlineHead ? outlineHead.getBoundingClientRect().width : null;

  return {
    errors: FFM.errors.slice(0, 3),
    fakeToday: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new FakeDate()),
    todayButtonFound: Boolean(todayButton),
    todayButtonDisabled: Boolean(todayButton && todayButton.disabled),
    todayBadgePresent: Boolean(todayBadge),
    todayColumnCount: sc.querySelectorAll('[class*="bg-rose-500/10"]').length,
    scrollLeft: sc.scrollLeft,
    maxLeft: Math.max(0, sc.scrollWidth - sc.clientWidth),
    chartLeft,
    outlineW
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

const browser = await startBrowser({ width: 1280, height: 900 }).catch((error) => {
  console.error(`FAIL rendered Gantt Today fallback: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (browser) {
    await browser.setColorScheme('light');
    const harness = await buildHarness(['App']);
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(harness);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/`;

    const openWithToday = async (iso) => {
      await browser.navigate(url);
      const result = await browser.evaluate(makeProbe(iso));
      if (result?.error) throw new Error(result.error);
      if (result?.errors?.length) throw new Error(`console errors: ${result.errors.join(' | ')}`);
      return result;
    };

    try {
      const past = await openWithToday('2020-01-15T04:00:00.000Z');
      test('the Today button is disabled and the marker is hidden when Today is before the timeline', () => {
        assert.equal(past.fakeToday, '2020-01-15');
        assert.ok(past.todayButtonFound, 'the Today button was not rendered');
        assert.equal(past.todayButtonDisabled, true, 'the Today button is still enabled');
        assert.equal(past.todayBadgePresent, false, 'the Today badge is still shown');
        assert.equal(past.todayColumnCount, 0, 'the Today column highlight is still shown');
      });
      test('a Today before the timeline opens on the earliest plan date', () => {
        assert.ok(past.chartLeft > 0 && past.outlineW > 0, 'the Gantt columns were not measured');
        const expected = Math.max(
          0,
          Math.min(past.maxLeft, past.chartLeft - past.outlineW - 24)
        );
        assert.ok(past.scrollLeft > 0, 'the board did not scroll from the left edge');
        assert.ok(
          Math.abs(past.scrollLeft - expected) <= 1,
          `board scrolled to ${past.scrollLeft} px, expected ${expected} px`
        );
        assert.ok(past.scrollLeft < past.maxLeft, 'board scrolled to the far end instead of the start');
      });

      const future = await openWithToday('2031-06-15T04:00:00.000Z');
      test('the Today button is disabled and the marker is hidden when Today is after the timeline', () => {
        assert.equal(future.fakeToday, '2031-06-15');
        assert.ok(future.todayButtonFound, 'the Today button was not rendered');
        assert.equal(future.todayButtonDisabled, true, 'the Today button is still enabled');
        assert.equal(future.todayBadgePresent, false, 'the Today badge is still shown');
        assert.equal(future.todayColumnCount, 0, 'the Today column highlight is still shown');
      });
      test('a Today after the timeline opens on the latest plan date', () => {
        assert.ok(future.maxLeft > 0, 'the board does not scroll horizontally');
        assert.ok(future.scrollLeft > 0, 'the board did not scroll from the left edge');
        assert.ok(
          Math.abs(future.scrollLeft - future.maxLeft) <= 1,
          `board scrolled to ${future.scrollLeft} px, expected the right end at ${future.maxLeft} px`
        );
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered Gantt Today fallback: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
