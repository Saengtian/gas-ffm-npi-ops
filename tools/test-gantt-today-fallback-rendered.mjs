/**
 * Rendered checks for Today outside the Gantt timeline range:
 *
 *  - the Today button is disabled and the Today marker is hidden;
 *  - a Today before the plan opens on the earliest plan date (start of chart);
 *  - a Today after the plan opens on the latest plan date (end of chart);
 *  - Today on the plan start date or last plan day stays enabled and opens on Today;
 *  - Sync and Reload keep the fallback scroll position and keep Today disabled
 *    and hidden.
 *
 * Mounts the real App with demo data and a fake google.script.run, then pins the
 * browser date before the Build Timeline view mounts. The fake answers the
 * initial load, saves the workspace payload on Sync and returns it on Reload.
 * Fails loudly when no Chromium is installed.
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

const makeProbe = (iso, reload = false) => `(async () => {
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
  const tr = FFM.tr;
  const fake = { loads: 0, saves: 0, savedJson: null };
  let success = null;
  const runner = new Proxy({}, {
    get(target, prop) {
      if (prop === 'withSuccessHandler') {
        return (fn) => { success = fn; return runner; };
      }
      if (prop === 'withFailureHandler') {
        return () => runner;
      }
      if (prop === 'loadWorkspaceState') {
        return () => {
          fake.loads += 1;
          // Include settings on the first load so the app marks its opening
          // view as applied. A later Reload must keep the current screen.
          const data = fake.savedJson ? JSON.parse(fake.savedJson) : { settings: {} };
          const res = {
            initialized: true,
            userEmail: 'qa@minebea.co.th',
            isOwner: true,
            sheetUrl: '',
            revision: fake.loads,
            lastSavedAt: '2026-12-30T00:00:00.000Z',
            lastSavedBy: 'qa@minebea.co.th',
            data
          };
          setTimeout(() => success && success(res), 0);
          return undefined;
        };
      }
      if (prop === 'saveWorkspaceState') {
        return (json, summary, revision) => {
          fake.saves += 1;
          fake.savedJson = json;
          const nextRevision = (Number(revision) || 0) + 1;
          setTimeout(() => success && success({
            ok: true,
            revision: nextRevision,
            lastSavedAt: '2026-12-30T00:00:00.000Z',
            lastSavedBy: 'qa@minebea.co.th',
            userEmail: 'qa@minebea.co.th'
          }), 0);
          return undefined;
        };
      }
      if (prop === 'reconcileSignOffLedger') {
        return () => {
          setTimeout(() => success && success({ appended: 0, uncommittedCount: 0 }), 0);
          return undefined;
        };
      }
      return () => {
        setTimeout(() => success && success({}), 0);
        return undefined;
      };
    }
  });
  window.google = { script: { run: runner } };
  FFM.mount('App', {});

  let nav = null;
  const hasNav = await waitFor(() => {
    nav = [...document.querySelectorAll('nav button')].find(
      (button) => button.textContent.indexOf(tr('nav.projects')) >= 0
    );
    return Boolean(nav);
  });
  if (!hasNav) return { error: 'the Build Plan & Status nav item was not rendered' };

  // The demo workspace is built on mount with the real date. Pin Today only
  // now, so the plan dates stay in 2026 while Today moves to the test date.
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

  const findTodayButton = () => [...document.querySelectorAll('button')].find(
    (button) => button.getAttribute('title') === tr('timeline.todayHint')
  );
  const readToday = () => {
    const button = findTodayButton();
    const badge = [...document.querySelectorAll('span')].find(
      (span) => /bg-rose-500/.test(span.className) && /today/i.test(span.textContent.trim())
    );
    return {
      buttonFound: Boolean(button),
      disabled: Boolean(button && button.disabled),
      badgePresent: Boolean(badge),
      columns: sc.querySelectorAll('[class*="bg-rose-500/10"]').length
    };
  };
  const rowCount = () => document.querySelectorAll('[data-task-row-id]').length;

  const hasLanded = await waitFor(() => readToday().buttonFound && sc.scrollLeft > 0);
  if (!hasLanded) return { error: 'the board did not land on a scroll position' };
  await sleep(400);

  const todayBadge = [...document.querySelectorAll('span')].find(
    (span) => /bg-rose-500/.test(span.className) && /today/i.test(span.textContent.trim())
  );
  const planRangeText =
    [...document.querySelectorAll('span')]
      .map((span) => span.textContent.trim())
      .find((text) => /^[A-Z][a-z]{2} \\d+ – [A-Z][a-z]{2} \\d+ · /.test(text)) || null;
  const svg = document.querySelector('[data-testid="gantt-dep-links"]');
  const chartLeft = svg ? parseFloat(svg.style.left) || 0 : null;
  const outlineHead = [...sc.querySelectorAll('div')].find(
    (el) =>
      el.className.includes('w-[280px]') &&
      el.className.includes('py-2.5') &&
      el.classList.contains('sticky')
  );
  const outlineW = outlineHead ? outlineHead.getBoundingClientRect().width : null;
  const scRect = sc.getBoundingClientRect();
  const badgeRect = todayBadge ? todayBadge.getBoundingClientRect() : null;
  const todayVisible =
    Boolean(badgeRect) &&
    badgeRect.left >= scRect.left + 280 - 1 &&
    badgeRect.right <= scRect.right + 1;
  const today = readToday();

  const result = {
    errors: FFM.errors.slice(0, 3),
    fakeToday: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new FakeDate()),
    planRangeText,
    todayButtonFound: today.buttonFound,
    todayButtonDisabled: today.disabled,
    todayBadgePresent: today.badgePresent,
    todayColumnCount: today.columns,
    todayVisible,
    scrollLeft: sc.scrollLeft,
    maxLeft: Math.max(0, sc.scrollWidth - sc.clientWidth),
    chartLeft,
    outlineW
  };
  if (!${reload}) return result;

  const fallback = { left: Math.round(sc.scrollLeft), top: Math.round(sc.scrollTop), rows: rowCount() };
  const syncButton = [...document.querySelectorAll('button')].find(
    (button) => button.getAttribute('title') === 'Save now to Google Sheet'
  );
  if (!syncButton) return { error: 'the Sync button was not rendered' };
  await waitFor(() => !syncButton.disabled);
  const savesBefore = fake.saves;
  syncButton.click();
  const didSave = await waitFor(() => fake.saves > savesBefore && Boolean(fake.savedJson));
  if (!didSave) return { error: 'the Sync click did not send a workspace payload' };
  await sleep(200);

  const reloadButton = [...document.querySelectorAll('button')].find(
    (button) => button.getAttribute('title') === 'Reload latest data from Google Sheet'
  );
  if (!reloadButton) return { error: 'the Reload button was not rendered' };
  await waitFor(() => !reloadButton.disabled);
  const beforeReload = { left: Math.round(sc.scrollLeft), top: Math.round(sc.scrollTop), rows: rowCount() };
  const todayBeforeReload = readToday();
  const loadsBefore = fake.loads;
  reloadButton.click();
  const didReload = await waitFor(() => fake.loads > loadsBefore);
  if (!didReload) return { error: 'the Reload click did not load the workspace' };
  await sleep(700);
  const refreshed = { left: Math.round(sc.scrollLeft), top: Math.round(sc.scrollTop), rows: rowCount() };
  const todayAfterReload = readToday();

  return {
    ...result,
    didSave,
    didReload,
    fallback,
    beforeReload,
    refreshed,
    todayBeforeReload,
    todayAfterReload
  };
})()`;

function assertFallbackScrollKept(result) {
  assert.ok(result.didSave && result.didReload, 'the Sync or Reload did not run');
  assert.ok(result.fallback.left > 0, 'the board did not open at the fallback position');
  for (const [phase, state] of [['after Sync', result.beforeReload], ['after Reload', result.refreshed]]) {
    assert.equal(state.rows, result.fallback.rows, `the row list changed ${phase}`);
    assert.ok(
      Math.abs(state.left - result.fallback.left) <= 1,
      `scrollLeft moved from ${result.fallback.left} to ${state.left} ${phase}`
    );
    assert.ok(
      Math.abs(state.top - result.fallback.top) <= 1,
      `scrollTop moved from ${result.fallback.top} to ${state.top} ${phase}`
    );
  }
}

function assertTodayDisabledAndHidden(today, phase) {
  assert.equal(today.buttonFound, true, `the Today button was not rendered ${phase}`);
  assert.equal(today.disabled, true, `the Today button is enabled ${phase}`);
  assert.equal(today.badgePresent, false, `the Today badge is shown ${phase}`);
  assert.equal(today.columns, 0, `the Today column highlight is shown ${phase}`);
}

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

    const openWithToday = async (iso, reload = false) => {
      await browser.navigate(url);
      const result = await browser.evaluate(makeProbe(iso, reload));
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

      const pastReload = await openWithToday('2020-01-15T04:00:00.000Z', true);
      test('Sync and Reload keep the fallback scroll position when Today is before the plan', () => {
        assert.equal(pastReload.fakeToday, '2020-01-15');
        assertFallbackScrollKept(pastReload);
      });
      test('Sync and Reload keep Today disabled and hidden when Today is before the plan', () => {
        assertTodayDisabledAndHidden(pastReload.todayBeforeReload, 'before the reload');
        assertTodayDisabledAndHidden(pastReload.todayAfterReload, 'after the reload');
      });

      const futureReload = await openWithToday('2031-06-15T04:00:00.000Z', true);
      test('Sync and Reload keep the fallback scroll position when Today is after the plan', () => {
        assert.equal(futureReload.fakeToday, '2031-06-15');
        assertFallbackScrollKept(futureReload);
      });
      test('Sync and Reload keep Today disabled and hidden when Today is after the plan', () => {
        assertTodayDisabledAndHidden(futureReload.todayBeforeReload, 'before the reload');
        assertTodayDisabledAndHidden(futureReload.todayAfterReload, 'after the reload');
      });

      // The demo plan's chart range runs from 2026-09-16 to 2027-01-30.
      // The summary strip shows the range as Sep 16 – Jan 31 because its end
      // date is one day past the last chart day.
      const start = await openWithToday('2026-09-16T04:00:00.000Z');
      test('Today on the plan start date keeps the Today button and marker on', () => {
        assert.equal(start.fakeToday, '2026-09-16');
        assert.match(start.planRangeText || '', /^Sep 16 – Jan 31 · /, 'the demo plan range changed; update the plan dates in this test');
        assert.ok(start.todayButtonFound, 'the Today button was not rendered');
        assert.equal(start.todayButtonDisabled, false, 'the Today button is disabled on the plan start date');
        assert.equal(start.todayBadgePresent, true, 'the Today badge is hidden on the plan start date');
        assert.ok(start.todayColumnCount > 0, 'the Today column highlight is missing on the plan start date');
        assert.equal(start.todayVisible, true, 'the Today marker is not visible on first open at the plan start date');
      });
      test('Today on the plan start date opens at the start of the chart', () => {
        assert.ok(start.chartLeft > 0 && start.outlineW > 0, 'the Gantt columns were not measured');
        const expected = Math.max(0, Math.min(start.maxLeft, start.chartLeft - start.outlineW - 24));
        assert.ok(
          Math.abs(start.scrollLeft - expected) <= 1,
          `board scrolled to ${start.scrollLeft} px, expected ${expected} px`
        );
      });

      const end = await openWithToday('2027-01-30T04:00:00.000Z');
      test('Today on the last plan day keeps the Today button and marker on', () => {
        assert.equal(end.fakeToday, '2027-01-30');
        assert.match(end.planRangeText || '', /^Sep 16 – Jan 31 · /, 'the demo plan range changed; update the plan dates in this test');
        assert.ok(end.todayButtonFound, 'the Today button was not rendered');
        assert.equal(end.todayButtonDisabled, false, 'the Today button is disabled on the last plan day');
        assert.equal(end.todayBadgePresent, true, 'the Today badge is hidden on the last plan day');
        assert.ok(end.todayColumnCount > 0, 'the Today column highlight is missing on the last plan day');
        assert.equal(end.todayVisible, true, 'the Today marker is not visible on first open at the last plan day');
      });
      test('Today on the last plan day opens at the end of the board', () => {
        assert.ok(end.maxLeft > 0, 'the board does not scroll horizontally');
        assert.ok(
          Math.abs(end.scrollLeft - end.maxLeft) <= 1,
          `board scrolled to ${end.scrollLeft} px, expected the right end at ${end.maxLeft} px`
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
