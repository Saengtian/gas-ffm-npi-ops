/**
 * Rendered checks for the Gantt board layout:
 *
 *  - at 1024 px the board opens on Today, right of the pinned 280 px outline;
 *  - below xl the meta columns collapse to one 132 px Dates cell that shows
 *    on screen and keeps every row date on one line;
 *  - resizing to 1280 px brings the full 240 px meta columns back.
 *
 * Mounts the real App through the harness so CSS breakpoints and the
 * matchMedia-driven layout are checked together. Fails loudly when no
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
  if (!sc) return { error: 'the timeline scroller was not rendered' };
`;

const PINNED_TODAY = '2026-12-31T04:00:00.000Z';

const MOUNT = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const waitFor = async (check, tries = 60) => {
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
  // now, so the layout checks stay in range after the plan ends on 30 Jan 2027.
  const RealDate = window.Date;
  const fixedMs = RealDate.parse('${PINNED_TODAY}');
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
  await waitFor(() => sc.scrollLeft > 0);
  await sleep(300);
  return { errors: FFM.errors.slice(0, 3) };
})()`;

const MEASURE = `(async () => {
  ${FIND_SCROLLER}
  const text = (el) => (el ? el.innerText.replace(/\\s+/g, ' ').trim() : null);
  const scRect = sc.getBoundingClientRect();
  const badge = [...document.querySelectorAll('span')].find(
    (span) => /bg-rose-500/.test(span.className) && /today/i.test(span.textContent.trim())
  );
  const badgeRect = badge ? badge.getBoundingClientRect() : null;
  const markerRect = badge ? badge.parentElement.getBoundingClientRect() : null;
  const headerRow = sc.querySelector('.flex.border-b');
  const outlineCells = [...sc.querySelectorAll('div')].filter(
    (el) =>
      el.className.includes('w-[280px]') &&
      el.classList.contains('sticky') &&
      el.classList.contains('left-0')
  );
  const outlineHead = outlineCells.find((el) => el.className.includes('py-2.5'));
  const outlineRow = outlineCells.find((el) => el.className.includes('h-9'));
  const headerMeta = [...sc.querySelectorAll('div')].find(
    (el) => el.className.includes('w-[132px] xl:w-[240px]') && el.className.includes('py-2.5')
  );
  const child = (parent, cls) =>
    parent ? [...parent.children].find((el) => el.classList.contains(cls)) : null;
  const compactHead = child(headerMeta, 'xl:hidden');
  const fullHead = child(headerMeta, 'xl:block');
  const rowMeta = [...sc.querySelectorAll('div')]
    .filter(
      (el) =>
        el.className.includes('w-[132px] xl:w-[240px]') &&
        el.className.includes('h-9') &&
        child(el, 'xl:hidden') &&
        child(el, 'xl:block')
    )
    .map((cell) => {
      const compact = child(cell, 'xl:hidden');
      const full = child(cell, 'xl:block');
      const compactSpan = compact.querySelector('span');
      const rect = cell.getBoundingClientRect();
      return {
        width: Math.round(rect.width),
        inScroller: rect.left >= scRect.left - 1 && rect.right <= scRect.right + 1,
        compactText: text(compact),
        compactDisplay: getComputedStyle(compact).display,
        compactFits: compactSpan.scrollWidth <= compactSpan.clientWidth + 1,
        fullDisplay: getComputedStyle(full).display
      };
    });
  const headRect = headerMeta ? headerMeta.getBoundingClientRect() : null;
  // Where the chart column really starts in the scrolled content, measured from
  // the right edge of the rendered meta cell instead of the chart style offset.
  const chartLeft = headRect ? Math.round(headRect.right - scRect.left + sc.scrollLeft) : null;
  return {
    vw: window.innerWidth,
    chartLeft,
    scrollLeft: Math.round(sc.scrollLeft),
    scrollTop: Math.round(sc.scrollTop),
    scrollerLeft: Math.round(scRect.left),
    todayVisible:
      Boolean(badgeRect) &&
      badgeRect.left >= scRect.left + (window.innerWidth >= 640 ? 280 - 1 : 0) &&
      badgeRect.right <= scRect.right + 1,
    todayMargin: markerRect ? Math.round(markerRect.left - scRect.left) : null,
    outline: {
      headPosition: outlineHead ? getComputedStyle(outlineHead).position : null,
      rowPosition: outlineRow ? getComputedStyle(outlineRow).position : null,
      rowLeft: outlineRow ? Math.round(outlineRow.getBoundingClientRect().left) : null
    },
    headerText: text(headerRow),
    meta: headerMeta
      ? {
          width: Math.round(headRect.width),
          inScroller: headRect.left >= scRect.left - 1 && headRect.right <= scRect.right + 1,
          compactDisplay: compactHead ? getComputedStyle(compactHead).display : null,
          compactText: text(compactHead),
          fullDisplay: fullHead ? getComputedStyle(fullHead).display : null
        }
      : null,
    rowMeta
  };
})()`;

const SCROLL_LEFT = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  ${FIND_SCROLLER}
  sc.scrollLeft = 0;
  await sleep(200);
  return Math.round(sc.scrollLeft);
})()`;

const WAIT_FULL = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  ${FIND_SCROLLER}
  for (let i = 0; i < 30; i += 1) {
    const headerMeta = [...sc.querySelectorAll('div')].find(
      (el) => el.className.includes('w-[132px] xl:w-[240px]') && el.className.includes('py-2.5')
    );
    if (headerMeta && Math.round(headerMeta.getBoundingClientRect().width) === 240) return true;
    await sleep(100);
  }
  return false;
})()`;

function assertBoardOpensOnToday(result, width, chartLeft) {
  assert.equal(result.vw, width, `the viewport is ${result.vw} px, expected ${width} px`);
  assert.equal(result.chartLeft, chartLeft, `the ${width} px chart does not start at ${chartLeft} px`);
  assert.ok(result.scrollLeft > 0, `the board did not scroll to Today on first open at ${width} px`);
  assert.ok(result.todayVisible, `the Today marker is not visible right of the pinned outline at ${width} px`);
  assert.equal(result.scrollTop, 0, `the board scrolled vertically on first open at ${width} px`);
  assert.equal(result.outline.headPosition, 'sticky', `the outline header is not pinned at ${width} px`);
  assert.equal(result.outline.rowPosition, 'sticky', `the outline row cell is not pinned at ${width} px`);
}

function assertFullMetaColumns(result, width) {
  assert.ok(result.meta, `the header meta cell was not rendered at ${width} px`);
  assert.equal(result.meta.width, 240, `the ${width} px meta cell is not 240 px`);
  assert.equal(result.meta.compactDisplay, 'none', `the Dates header label is still shown at ${width} px`);
  assert.equal(result.meta.fullDisplay, 'block', `the full meta grid is not shown at ${width} px`);
  assert.ok(result.meta.inScroller, `the full meta header is not inside the scroller at ${width} px`);
  assert.ok(result.rowMeta.length > 0, `no task meta cells were rendered at ${width} px`);
  for (const row of result.rowMeta) {
    assert.equal(row.width, 240, `a task meta cell is not 240 px wide at ${width} px`);
    assert.equal(row.fullDisplay, 'block', `the full meta grid is not shown in a row at ${width} px`);
    assert.equal(row.compactDisplay, 'none', `the compact Dates cell is still shown in a row at ${width} px`);
  }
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

const browser = await startBrowser({ width: 1024, height: 900 }).catch((error) => {
  console.error(`FAIL rendered Gantt layout: ${error.message}`);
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

    const openAt = async (width, height) => {
      await browser.setViewport(width, height);
      await browser.navigate(url);
      const mounted = await browser.evaluate(MOUNT);
      if (mounted?.error) throw new Error(mounted.error);
      if (mounted?.errors?.length) throw new Error(`console errors: ${mounted.errors.join(' | ')}`);
      return browser.evaluate(MEASURE);
    };

    try {
      const opened = await openAt(1024, 900);
      test('the gantt board opens on Today at 1024 px', () => {
        assert.equal(opened.vw, 1024);
        assert.ok(opened.scrollLeft > 0, 'the board did not scroll to Today on first open');
        assert.ok(opened.todayVisible, 'the Today marker is not visible right of the pinned outline');
        assert.equal(opened.scrollTop, 0, 'the board scrolled vertically on first open');
      });

      await browser.evaluate(SCROLL_LEFT);
      const compact = await browser.evaluate(MEASURE);
      test('the meta columns collapse to the Dates cell at 1024 px', () => {
        assert.ok(compact.meta, 'the header meta cell was not rendered');
        assert.equal(compact.meta.width, 132, 'the 1024 px meta cell is not 132 px');
        assert.equal(compact.meta.compactDisplay, 'block', 'the Dates header label is not shown');
        assert.equal(compact.meta.compactText, 'Dates');
        assert.equal(compact.meta.fullDisplay, 'none', 'the full meta grid is still shown');
        assert.ok(compact.meta.inScroller, 'the Dates header is not inside the scroller');
        assert.ok(compact.headerText.includes('Dates'), 'the header does not show Dates');
        assert.ok(!compact.headerText.includes('Duration'), 'the 1024 px header still shows Duration');
        assert.ok(compact.rowMeta.length > 0, 'no task meta cells were rendered');
        for (const row of compact.rowMeta) {
          assert.equal(row.width, 132, 'a task meta cell is not 132 px wide');
          assert.equal(row.compactDisplay, 'flex', 'the compact Dates cell is not shown in a row');
          assert.ok(row.inScroller, 'a Dates row cell is outside the scroller');
          assert.ok(row.compactFits, 'row Dates text is clipped');
          assert.ok(/[A-Z][a-z]{2} \d+ – [A-Z][a-z]{2} \d+/.test(row.compactText || ''), `row Dates text missing: ${row.compactText}`);
        }
      });

      await browser.setViewport(1280, 900);
      const updated = await browser.evaluate(WAIT_FULL);
      const full = await browser.evaluate(MEASURE);
      test('the full meta columns return at 1280 px', () => {
        assert.ok(updated, 'the layout did not switch to the xl meta columns');
        assert.equal(full.vw, 1280);
        assert.ok(full.meta, 'the header meta cell was not rendered');
        assert.equal(full.meta.width, 240, 'the 1280 px meta cell is not 240 px');
        assert.equal(full.meta.compactDisplay, 'none', 'the Dates header label is still shown');
        assert.equal(full.meta.fullDisplay, 'block', 'the full meta grid is not shown');
        assert.ok(full.meta.inScroller, 'the full meta header is not inside the scroller');
        for (const label of ['Duration', 'Start', 'Finish', 'Float', '%']) {
          assert.ok(full.headerText.includes(label), `the 1280 px header is missing ${label}`);
        }
        assert.ok(!full.headerText.includes('Dates'), 'the 1280 px header still shows Dates');
        assert.ok(full.rowMeta.length > 0, 'no task meta cells were rendered');
        for (const row of full.rowMeta) {
          assert.equal(row.width, 240, 'a task meta cell is not 240 px wide');
          assert.equal(row.fullDisplay, 'block', 'the full meta grid is not shown in a row');
          assert.equal(row.compactDisplay, 'none', 'the compact Dates cell is still shown in a row');
        }
      });

      const openedPhone = await openAt(390, 844);
      test('the gantt board opens on Today at 390 px with the 16 px margin and unpinned outline', () => {
        assert.equal(openedPhone.vw, 390);
        assert.ok(openedPhone.scrollLeft > 0, 'the board did not scroll to Today on first open');
        assert.ok(openedPhone.todayVisible, 'the Today marker is not visible at phone width');
        assert.equal(openedPhone.todayMargin, 16, 'Today is not 16 px from the left edge');
        assert.equal(openedPhone.scrollTop, 0, 'the board scrolled vertically on first open');
        assert.equal(openedPhone.outline.headPosition, 'static', 'the outline header is still pinned');
        assert.equal(openedPhone.outline.rowPosition, 'static', 'the outline row cell is still pinned');
        assert.ok(openedPhone.outline.rowLeft < openedPhone.scrollerLeft, 'the outline row stays fixed on screen');
      });

      await browser.evaluate(SCROLL_LEFT);
      const compactPhone = await browser.evaluate(MEASURE);
      test('the meta still collapses to the Dates cell at 390 px', () => {
        assert.ok(compactPhone.meta, 'the header meta cell was not rendered');
        assert.equal(compactPhone.meta.width, 132, 'the 390 px meta cell is not 132 px');
        assert.equal(compactPhone.meta.compactDisplay, 'block', 'the Dates header label is not shown');
        assert.equal(compactPhone.meta.compactText, 'Dates');
        assert.equal(compactPhone.meta.fullDisplay, 'none', 'the full meta grid is still shown');
        assert.ok(compactPhone.headerText.includes('Dates'), 'the header does not show Dates');
        assert.ok(!compactPhone.headerText.includes('Duration'), 'the 390 px header still shows Duration');
        assert.ok(compactPhone.rowMeta.length > 0, 'no task meta cells were rendered');
        for (const row of compactPhone.rowMeta) {
          assert.equal(row.width, 132, 'a task meta cell is not 132 px wide');
          assert.equal(row.compactDisplay, 'flex', 'the compact Dates cell is not shown in a row');
          assert.ok(row.compactFits, 'row Dates text is clipped');
          assert.ok(/[A-Z][a-z]{2} \d+ – [A-Z][a-z]{2} \d+/.test(row.compactText || ''), `row Dates text missing: ${row.compactText}`);
        }
      });

      const openedTablet = await openAt(768, 900);
      test('the gantt board opens on Today at 768 px with a pinned outline', () => {
        assertBoardOpensOnToday(openedTablet, 768, 412);
      });

      await browser.evaluate(SCROLL_LEFT);
      const compactTablet = await browser.evaluate(MEASURE);
      test('the meta columns collapse to the Dates cell at 768 px', () => {
        assert.equal(compactTablet.vw, 768);
        assert.ok(compactTablet.meta, 'the header meta cell was not rendered');
        assert.equal(compactTablet.meta.width, 132, 'the 768 px meta cell is not 132 px');
        assert.equal(compactTablet.meta.compactDisplay, 'block', 'the Dates header label is not shown');
        assert.equal(compactTablet.meta.fullDisplay, 'none', 'the full meta grid is still shown');
        assert.ok(compactTablet.meta.inScroller, 'the Dates header is not inside the scroller');
        assert.ok(compactTablet.rowMeta.length > 0, 'no task meta cells were rendered');
        for (const row of compactTablet.rowMeta) {
          assert.equal(row.width, 132, 'a task meta cell is not 132 px wide');
          assert.equal(row.compactDisplay, 'flex', 'the compact Dates cell is not shown in a row');
          assert.equal(row.fullDisplay, 'none', 'the full meta grid is still shown in a row');
          assert.ok(row.inScroller, 'a Dates row cell is outside the scroller');
          assert.ok(row.compactFits, 'row Dates text is clipped');
        }
      });

      const openedLaptop = await openAt(1440, 900);
      test('the gantt board opens on Today at 1440 px with a pinned outline', () => {
        assertBoardOpensOnToday(openedLaptop, 1440, 520);
      });

      await browser.evaluate(SCROLL_LEFT);
      const fullLaptop = await browser.evaluate(MEASURE);
      test('the full meta columns return at 1440 px', () => {
        assert.equal(fullLaptop.vw, 1440);
        assertFullMetaColumns(fullLaptop, 1440);
      });

      const openedDesktop = await openAt(1920, 900);
      test('the gantt board opens on Today at 1920 px with a pinned outline', () => {
        assertBoardOpensOnToday(openedDesktop, 1920, 520);
      });

      await browser.evaluate(SCROLL_LEFT);
      const fullDesktop = await browser.evaluate(MEASURE);
      test('the full meta columns return at 1920 px', () => {
        assert.equal(fullDesktop.vw, 1920);
        assertFullMetaColumns(fullDesktop, 1920);
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered Gantt layout: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
