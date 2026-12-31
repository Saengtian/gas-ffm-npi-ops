/**
 * Rendered checks for Gantt scroll stability:
 *
 *  - collapsing and expanding a task row keeps the board at the user's scroll
 *    position;
 *  - reloading the workspace data keeps the board at the user's scroll
 *    position.
 *
 * Mounts the real App with a fake google.script.run. The fake answers the
 * initial load, saves the workspace payload on Sync, and returns that payload
 * on Reload. Fails loudly when no Chromium is installed.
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

const PROBE = `(async () => {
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
  if (!hasNav) return { error: 'the Build Plan & Status nav item was not rendered', errors: FFM.errors.slice(0, 3) };
  nav.click();

  let tab = null;
  const hasTab = await waitFor(() => {
    tab = [...document.querySelectorAll('[role=\"tab\"]')].find(
      (button) => button.textContent.indexOf(tr('nav.timeline')) >= 0
    );
    return Boolean(tab);
  });
  if (!hasTab) return { error: 'the Build Timeline tab was not rendered', errors: FFM.errors.slice(0, 3) };
  tab.click();

  const hasChart = await waitFor(() => Boolean(document.querySelector('[data-gantt-chart]')));
  if (!hasChart) return { error: 'the timeline rows were not rendered', errors: FFM.errors.slice(0, 3) };
  ${FIND_SCROLLER}
  if (!sc) return { error: 'the timeline scroller was not rendered', errors: FFM.errors.slice(0, 3) };
  await waitFor(() => sc.scrollLeft > 0);
  await sleep(500);

  const readToday = () => {
    const button = [...document.querySelectorAll('button')].find(
      (entry) => entry.getAttribute('title') === tr('timeline.todayHint')
    );
    const badge = [...document.querySelectorAll('span')].find(
      (span) => /bg-rose-500/.test(span.className) && /today/i.test(span.textContent.trim())
    );
    const badgeRect = badge ? badge.getBoundingClientRect() : null;
    const scRect = sc.getBoundingClientRect();
    return {
      buttonFound: Boolean(button),
      enabled: Boolean(button && !button.disabled),
      badgePresent: Boolean(badge),
      columns: sc.querySelectorAll('[class*="bg-rose-500/10"]').length,
      badgeContentLeft: badgeRect ? Math.round(badgeRect.left - scRect.left + sc.scrollLeft) : null,
      badgeVisible:
        Boolean(badgeRect) &&
        badgeRect.left >= scRect.left + 280 - 1 &&
        badgeRect.right <= scRect.right + 1
    };
  };
  const initialLeft = sc.scrollLeft;
  const maxLeft = Math.max(0, sc.scrollWidth - sc.clientWidth);
  const maxTop = Math.max(0, sc.scrollHeight - sc.clientHeight);
  // Move to the opposite side of the board so the target cannot match the
  // first-open Today or fallback position.
  const targetLeft = Math.max(1, Math.round(maxLeft * (initialLeft > maxLeft / 2 ? 0.2 : 0.8)));
  const targetTop = Math.min(60, Math.floor(maxTop / 2));
  sc.scrollLeft = targetLeft;
  sc.scrollTop = targetTop;
  await sleep(200);

  const rowCount = () => document.querySelectorAll('[data-task-row-id]').length;
  const collapseButton = [...sc.querySelectorAll('button[aria-expanded]')].find(
    (button) =>
      button.getAttribute('aria-expanded') === 'true' &&
      button.getAttribute('title') === tr('timeline.tasks.collapse')
  );
  if (!collapseButton) {
    return { error: 'no expanded task row with children was found', errors: FFM.errors.slice(0, 3) };
  }
  const before = { left: sc.scrollLeft, top: sc.scrollTop, rows: rowCount() };
  collapseButton.click();
  const didCollapse = await waitFor(() => rowCount() < before.rows);
  await sleep(250);
  const collapsed = { left: sc.scrollLeft, top: sc.scrollTop, rows: rowCount() };

  const expandButton = [...sc.querySelectorAll('button[aria-expanded]')].find(
    (button) =>
      button.getAttribute('aria-expanded') === 'false' &&
      button.getAttribute('title') === tr('timeline.tasks.expand')
  );
  if (!expandButton) {
    return { error: 'the collapsed task row could not be expanded', errors: FFM.errors.slice(0, 3) };
  }
  expandButton.click();
  const didExpand = await waitFor(() => rowCount() > collapsed.rows);
  await sleep(250);
  const expanded = { left: sc.scrollLeft, top: sc.scrollTop, rows: rowCount() };
  if (!didCollapse || !didExpand || expanded.rows !== before.rows) {
    return {
      error: 'the collapse or expand did not change the row list as expected',
      before,
      collapsed,
      expanded,
      errors: FFM.errors.slice(0, 3)
    };
  }

  // Sync captures a full workspace payload, then Reload applies it again.
  const syncButton = [...document.querySelectorAll('button')].find(
    (button) => button.getAttribute('title') === 'Save now to Google Sheet'
  );
  if (!syncButton) return { error: 'the Sync button was not rendered', errors: FFM.errors.slice(0, 3) };
  await waitFor(() => !syncButton.disabled);
  const savesBefore = fake.saves;
  syncButton.click();
  const didSave = await waitFor(() => fake.saves > savesBefore && Boolean(fake.savedJson));
  await sleep(150);
  const reloadButton = [...document.querySelectorAll('button')].find(
    (button) => button.getAttribute('title') === 'Reload latest data from Google Sheet'
  );
  if (!reloadButton) return { error: 'the Reload button was not rendered', errors: FFM.errors.slice(0, 3) };
  if (!didSave) return { error: 'the Sync click did not send a workspace payload', errors: FFM.errors.slice(0, 3) };
  await waitFor(() => !reloadButton.disabled);
  const todayBeforeReload = readToday();
  const loadsBefore = fake.loads;
  reloadButton.click();
  const didReload = await waitFor(() => fake.loads > loadsBefore);
  await sleep(600);
  const refreshed = { left: sc.scrollLeft, top: sc.scrollTop, rows: rowCount() };
  const todayAfterReload = readToday();

  // The Today button must still jump to the position the board opened on.
  const todayJumpButton = [...document.querySelectorAll('button')].find(
    (button) => button.getAttribute('title') === tr('timeline.todayHint')
  );
  let todayJumpLeft = null;
  let todayJumpVisible = null;
  if (todayJumpButton && !todayJumpButton.disabled) {
    todayJumpButton.click();
    await sleep(400);
    todayJumpLeft = Math.round(sc.scrollLeft);
    todayJumpVisible = readToday().badgeVisible;
  }

  return {
    errors: FFM.errors.slice(0, 3),
    didCollapse,
    didExpand,
    didSave,
    didReload,
    initialLeft,
    targetLeft,
    before,
    collapsed,
    expanded,
    refreshed,
    todayBeforeReload,
    todayAfterReload,
    todayJumpLeft,
    todayJumpVisible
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
  console.error(`FAIL rendered Gantt scroll stability: ${error.message}`);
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

    try {
      await browser.navigate(url);
      const result = await browser.evaluate(PROBE);
      if (result?.error) {
        throw new Error(`${result.error}${result.errors?.length ? ` | ${result.errors.join(' | ')}` : ''}`);
      }
      if (result?.errors?.length) throw new Error(`console errors: ${result.errors.join(' | ')}`);

      test('collapsing a row keeps the board at the user scroll position', () => {
        assert.ok(result.didCollapse, 'the row did not collapse');
        assert.ok(Math.abs(result.targetLeft - result.initialLeft) > 10, 'the user scroll position matches the first-open position');
        assert.ok(Math.abs(result.collapsed.left - result.before.left) <= 1, `scrollLeft moved from ${result.before.left} to ${result.collapsed.left}`);
        assert.ok(Math.abs(result.collapsed.top - result.before.top) <= 1, `scrollTop moved from ${result.before.top} to ${result.collapsed.top}`);
      });

      test('expanding the row keeps the board at the user scroll position', () => {
        assert.ok(result.didExpand, 'the row did not expand');
        assert.ok(Math.abs(result.expanded.left - result.before.left) <= 1, `scrollLeft moved from ${result.before.left} to ${result.expanded.left}`);
        assert.ok(Math.abs(result.expanded.top - result.before.top) <= 1, `scrollTop moved from ${result.before.top} to ${result.expanded.top}`);
      });

      test('reloading the workspace data keeps the board at the user scroll position', () => {
        assert.ok(result.didSave && result.didReload, 'the data refresh did not run');
        assert.equal(result.refreshed.rows, result.before.rows, 'the refreshed row list changed');
        assert.ok(Math.abs(result.refreshed.left - result.before.left) <= 1, `scrollLeft moved from ${result.before.left} to ${result.refreshed.left}`);
        assert.ok(Math.abs(result.refreshed.top - result.before.top) <= 1, `scrollTop moved from ${result.before.top} to ${result.refreshed.top}`);
      });

      test('reloading the workspace data keeps the Today button and marker correct', () => {
        assert.ok(result.didSave && result.didReload, 'the data refresh did not run');
        for (const [phase, today] of [['before', result.todayBeforeReload], ['after', result.todayAfterReload]]) {
          assert.equal(today.enabled, true, `the Today button is missing or disabled ${phase} the reload`);
          assert.equal(today.badgePresent, true, `the Today badge is missing ${phase} the reload`);
          assert.ok(today.columns > 0, `the Today column highlight is missing ${phase} the reload`);
        }
        assert.equal(result.todayAfterReload.columns, result.todayBeforeReload.columns, 'the Today column highlight count changed after the reload');
        assert.ok(
          Math.abs(result.todayAfterReload.badgeContentLeft - result.todayBeforeReload.badgeContentLeft) <= 1,
          `the Today marker moved from ${result.todayBeforeReload.badgeContentLeft} px to ${result.todayAfterReload.badgeContentLeft} px in the chart`
        );
      });

      test('the Today button still lands on Today after the workspace data reload', () => {
        assert.equal(result.todayAfterReload.enabled, true, 'the Today button is not enabled after the reload');
        assert.ok(result.todayJumpLeft !== null, 'the Today button did not scroll the board');
        assert.ok(
          Math.abs(result.todayJumpLeft - result.initialLeft) <= 1,
          `the Today button landed at ${result.todayJumpLeft} px, expected ${result.initialLeft} px`
        );
        assert.equal(result.todayJumpVisible, true, 'the Today marker is not visible after the Today jump');
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered Gantt scroll stability: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
