/**
 * Rendered dark-mode checks for the Gantt cleanup:
 *
 *  - the page renders in the dark theme;
 *  - bar fills use the dark gate tones (green, yellow, slate) with readable text;
 *  - every step divider keeps the neutral dark white/25 colour;
 *  - the legend shows the gate swatches and readable labels;
 *  - the compact summary strip is a dark card with readable text that fits.
 *
 * Mounts the real App through the harness with `prefers-color-scheme: dark`.
 * Fails loudly when no Chromium is installed.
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
  const luminance = (color) => {
    const channel = (value) => {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
  };
  const contrastOf = (fg, bg) => {
    const a = luminance(fg);
    const b = luminance(bg);
    return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
  };
  const backgroundOf = (element) => {
    for (let node = element; node; node = node.parentElement) {
      const color = parse(getComputedStyle(node).backgroundColor);
      if (color && color.a > 0.5) return color;
    }
    return parse(getComputedStyle(document.body).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 };
  };
  const textContrast = (element) => {
    const fg = parse(getComputedStyle(element).color);
    return fg ? contrastOf(fg, backgroundOf(element)) : null;
  };
  const fillContrast = (element) => {
    const style = getComputedStyle(element);
    const fg = parse(style.color);
    const bg = parse(style.backgroundColor);
    return fg && bg && bg.a > 0.5 ? contrastOf(fg, bg) : null;
  };

  const chart = document.querySelector('[data-gantt-chart]');
  if (!chart) return { error: 'no chart' };
  let sc = chart.parentElement;
  while (sc && !(sc.scrollWidth > sc.clientWidth && sc.className.includes('overflow-auto'))) {
    sc = sc.parentElement;
  }
  const section = sc.closest('section');

  const segments = [...document.querySelectorAll('[data-gate-bar]')].map((element) => {
    const style = getComputedStyle(element);
    return {
      gate: element.getAttribute('data-gate-bar'),
      bg: style.backgroundColor,
      text: style.color,
      contrast: fillContrast(element),
      divider: style.borderRightColor,
      rightBorderWidth: parseFloat(style.borderRightWidth) || 0
    };
  });
  const singleBars = [...sc.querySelectorAll('button')]
    .filter((element) => element.className.includes('relative h-4 shrink-0 min-w-0 overflow-hidden rounded-sm'))
    .map((element) => {
      const style = getComputedStyle(element);
      return {
        bg: style.backgroundColor,
        text: style.color,
        contrast: fillContrast(element),
        label: element.innerText.replace(/\\s+/g, ' ').trim().slice(0, 30)
      };
    });

  const legendTitle = [...section.querySelectorAll('span')].find(
    (span) => span.textContent.trim() === tr('timeline.legendTitle')
  );
  const legendRow = legendTitle ? legendTitle.parentElement : null;
  const legendItems = ['Approved', 'In Review', 'Pending'].map((label) => {
    const item = legendRow
      ? [...legendRow.children].find((el) => el.tagName === 'SPAN' && el.textContent.trim() === label)
      : null;
    if (!item) return { label, missing: true };
    const swatch = item.firstElementChild;
    const labelEl = item.lastElementChild;
    return {
      label,
      swatchBg: getComputedStyle(swatch).backgroundColor,
      labelColor: getComputedStyle(labelEl).color,
      contrast: textContrast(labelEl)
    };
  });

  const strip = section ? section.previousElementSibling : null;
  const stripTextEls = strip
    ? [...strip.querySelectorAll('*')].filter((el) =>
        [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim())
      )
    : [];
  const stripContrasts = stripTextEls.map(textContrast).filter((value) => typeof value === 'number');

  return {
    dark: document.documentElement.classList.contains('dark'),
    bodyBg: getComputedStyle(document.body).backgroundColor,
    sectionBg: section ? getComputedStyle(section).backgroundColor : null,
    segments,
    distinctDividers: [...new Set(segments.filter((s) => s.rightBorderWidth > 0).map((s) => s.divider))],
    yellowDividers: segments
      .filter((s) => s.bg === 'rgb(250, 204, 21)')
      .map((s) => ({ gate: s.gate, divider: s.divider, rightBorderWidth: s.rightBorderWidth })),
    singleBars,
    legend: {
      present: Boolean(legendTitle),
      titleText: legendTitle ? legendTitle.textContent.trim() : null,
      titleColor: legendTitle ? getComputedStyle(legendTitle).color : null,
      titleContrast: legendTitle ? textContrast(legendTitle) : null,
      items: legendItems
    },
    strip: strip
      ? {
          text: strip.innerText.replace(/\\s+/g, ' ').trim().slice(0, 160),
          bg: getComputedStyle(strip).backgroundColor,
          width: Math.round(strip.getBoundingClientRect().width),
          height: Math.round(strip.getBoundingClientRect().height),
          fits: strip.scrollWidth <= strip.clientWidth + 1,
          textCount: stripTextEls.length,
          minContrast: stripContrasts.length ? Math.min(...stripContrasts) : null
        }
      : null,
    console: FFM.errors.slice(0, 3)
  };
})()`;

const parseRgba = (value) => {
  const match = String(value || '').match(/rgba?\(([^)]+)\)/);
  if (!match) return null;
  const parts = match[1].split(/[,\s\/]+/).map(Number);
  return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
};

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
  console.error(`FAIL rendered Gantt dark mode: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (browser) {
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
      const measured = await browser.evaluate(PROBE);
      if (measured?.error) throw new Error(measured.error);
      if (measured?.console?.length) throw new Error(`console errors: ${measured.console.join(' | ')}`);

      test('the gantt renders in the dark theme', () => {
        assert.equal(measured.dark, true, 'the dark class is not set');
        assert.equal(measured.bodyBg, 'rgb(2, 6, 23)', 'the page background is not dark');
        assert.equal(measured.sectionBg, 'rgb(15, 23, 42)', 'the gantt board is not a dark card');
      });

      test('bar fills use the dark gate tones with readable text', () => {
        const fills = new Set([...measured.segments, ...measured.singleBars].map((bar) => bar.bg));
        assert.ok(fills.has('rgb(250, 204, 21)'), 'In Review yellow fill is missing');
        assert.ok(fills.has('rgb(51, 65, 85)'), 'Pending slate fill is missing');
        assert.ok(fills.has('rgb(16, 185, 129)'), 'Approved green fill is missing');
        for (const bar of [...measured.segments, ...measured.singleBars]) {
          assert.ok(
            typeof bar.contrast === 'number' && bar.contrast >= 4.5,
            `bar text contrast is too low for ${bar.bg}: ${bar.contrast}`
          );
        }
      });

      test('every dark step divider keeps the neutral white/25 colour', () => {
        assert.ok(measured.yellowDividers.length > 0, 'no yellow In Review segments rendered');
        assert.equal(
          measured.distinctDividers.length,
          1,
          `dividers vary: ${measured.distinctDividers.join(', ')}`
        );
        const neutral = { r: 255, g: 255, b: 255, a: 0.25 };
        assert.deepEqual(parseRgba(measured.distinctDividers[0]), neutral);
        for (const segment of measured.yellowDividers) {
          assert.ok(segment.rightBorderWidth > 0, 'yellow segment divider is not drawn');
          assert.deepEqual(parseRgba(segment.divider), neutral);
        }
      });

      test('the dark legend shows the gate swatches and readable labels', () => {
        assert.ok(measured.legend.present, 'the legend title was not rendered');
        assert.equal(measured.legend.titleText, 'Bar fill · gate sign-off:');
        assert.ok(measured.legend.titleContrast >= 4.5, `legend title contrast is too low: ${measured.legend.titleContrast}`);
        const expected = {
          Approved: 'rgb(16, 185, 129)',
          'In Review': 'rgb(250, 204, 21)',
          Pending: 'rgb(51, 65, 85)'
        };
        for (const item of measured.legend.items) {
          assert.ok(!item.missing, `legend item is missing: ${item.label}`);
          assert.equal(item.swatchBg, expected[item.label], `legend swatch does not match the ${item.label} fill`);
          assert.ok(item.contrast >= 4.5, `legend label contrast is too low for ${item.label}: ${item.contrast}`);
        }
      });

      test('the dark summary strip is legible and fits', () => {
        assert.ok(measured.strip, 'the summary strip was not rendered');
        assert.equal(measured.strip.bg, 'rgb(15, 23, 42)', 'the summary strip is not a dark card');
        assert.ok(measured.strip.fits, 'the summary strip text overflows');
        assert.ok(measured.strip.textCount > 0, 'the summary strip has no text');
        assert.ok(
          measured.strip.minContrast >= 4.5,
          `summary strip text contrast is too low: ${measured.strip.minContrast}`
        );
        assert.ok(measured.strip.text.includes('Active Sequence Rule'), 'the summary strip text is missing');
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered Gantt dark mode: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
