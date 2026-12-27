/**
 * Rendered check for dependency lines on the Build Plan & Status timeline.
 *
 * Mounts the real <App/> in headless Chromium, opens Build Plan & Status ->
 * Build Timeline, adds a few dependency links, and checks every rendered
 * dependency line path against every task bar box at Month, Week and Day zoom.
 * Also checks the same with the add-task draft row open, which shifts rows
 * below it down by one row slot.
 *
 * Fails loudly when no Chromium is installed., when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1600, height: 1200 };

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
  if (
    !(await waitFor(
      () =>
        document.querySelectorAll('[data-task-row-id]').length > 0 &&
        document.querySelectorAll('[data-testid="gantt-dep-links"]').length > 0
    ))
  ) {
    return { error: 'the timeline rows were not rendered' };
  }
  await sleep(500);

  // Add a few stored dependency links so the overlay also carries meta links.
  const modal = () => document.querySelector('[role="dialog"]');
  const setSelect = (select, value) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
    setter.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const depSelect = () =>
    modal()?.querySelector('input[type="checkbox"]:not(:checked)');
  const rowButton = (label) =>
    [...document.querySelectorAll('button[title]')].find(
      (button) =>
        button.getAttribute('title') === tr('ganttTask.title') &&
        button.textContent.trim() === label
    );
  let addedLinks = 0;
  const used = new Set();
  for (const label of ['ME11-LHS', 'BRR', 'OK2S']) {
    const button = rowButton(label);
    if (!button) continue;
    button.click();
    if (!(await waitFor(() => Boolean(modal() && depSelect())))) {
      const cancel = [...(modal()?.querySelectorAll('button') || [])].find(
        (entry) => entry.textContent.trim() === tr('ui.cancel')
      );
      if (cancel) cancel.click();
      await waitFor(() => !modal());
      continue;
    }
    const pick = depSelect();
    if (pick) {
      pick.click();
      const save = [...modal().querySelectorAll('button')].find(
        (entry) => entry.textContent.trim() === tr('view.saveTimeline')
      );
      if (save) save.click();
      await waitFor(() => !modal());
      addedLinks += 1;
    } else {
      const cancel = [...modal().querySelectorAll('button')].find(
        (entry) => entry.textContent.trim() === tr('ui.cancel')
      );
      if (cancel) cancel.click();
      await waitFor(() => !modal());
    }
    const notice = document.querySelector('button[aria-label="Dismiss notification"]');
    if (notice) notice.click();
  }
  await sleep(400);

  const parsePath = (d) => {
    const tokens = d.trim().split(/\\s+/);
    const segs = [];
    let i = 0;
    let cx = 0;
    let cy = 0;
    while (i < tokens.length) {
      const cmd = tokens[i++];
      if (cmd === 'M') {
        cx = parseFloat(tokens[i++]);
        cy = parseFloat(tokens[i++]);
      } else if (cmd === 'H') {
        const x = parseFloat(tokens[i++]);
        segs.push([cx, cy, x, cy]);
        cx = x;
      } else if (cmd === 'V') {
        const y = parseFloat(tokens[i++]);
        segs.push([cx, cy, cx, y]);
        cy = y;
      } else {
        i += 1;
      }
    }
    return segs;
  };

  const measure = (zoom) => {
    const out = { zoom, pathCount: 0, metaLinkCount: 0, barCount: 0, overlaps: [] };
    document.querySelectorAll('[data-dep-canvas]').forEach((canvas) => {
      const project = canvas.getAttribute('data-dep-canvas');
      const svg = canvas.querySelector(':scope > svg[data-testid="gantt-dep-links"]');
      if (!svg) return;
      const svgRect = svg.getBoundingClientRect();
      const rows = [...canvas.querySelectorAll(':scope > [data-task-row-id]')];
      const bars = [];
      rows.forEach((row, rowIdx) => {
        const chart = row.querySelector('[data-gantt-chart]');
        if (!chart) return;
        const chartRect = chart.getBoundingClientRect();
        const rowId = row.getAttribute('data-task-row-id');
        const labelBtn = row.querySelector('button[title="' + tr('ganttTask.title') + '"]');
        const label = labelBtn ? labelBtn.textContent.trim() : rowId;
        [...chart.querySelectorAll('button, div')].forEach((el) => {
          const cls = el.getAttribute('class') || '';
          const isBar =
            cls.includes('h-4') &&
            (cls.includes('rounded-sm') || cls.includes('shrink-0')) &&
            !cls.includes('w-1.5');
          const isDiamond = cls.includes('rotate-45') && cls.includes('w-3') && cls.includes('h-3');
          if (!isBar && !isDiamond) return;
          const rect = el.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          bars.push({
            rowIdx,
            label,
            top: rect.top - svgRect.top,
            bottom: rect.bottom - svgRect.top,
            left: rect.left - svgRect.left,
            right: rect.right - svgRect.left
          });
        });
      });
      out.barCount += bars.length;
      const paths = [...svg.querySelectorAll('path')].filter((path) => {
        if (path.closest('defs')) return false;
        if (path.getAttribute('stroke') === 'transparent') return false;
        return (path.getAttribute('d') || '').startsWith('M');
      });
      paths.forEach((path) => {
        const stroke = path.getAttribute('stroke');
        out.pathCount += 1;
        if (stroke && stroke !== '#94a3b8') out.metaLinkCount += 1;
        const d = path.getAttribute('d');
        const segs = parsePath(d);
        bars.forEach((bar) => {
          segs.forEach((seg) => {
            const x0 = Math.min(seg[0], seg[2]);
            const x1 = Math.max(seg[0], seg[2]);
            const y0 = Math.min(seg[1], seg[3]);
            const y1 = Math.max(seg[1], seg[3]);
            const tol = 0.75;
            if (x0 === x1) {
              const hit =
                x0 > bar.left + tol &&
                x0 < bar.right - tol &&
                Math.min(y1, bar.bottom - tol) - Math.max(y0, bar.top + tol) > 0;
              if (hit && out.overlaps.length < 8) {
                out.overlaps.push({ project, d, bar: bar.label, rowIdx: bar.rowIdx, seg });
              }
            } else if (y0 === y1) {
              const hit =
                y0 > bar.top + tol &&
                y0 < bar.bottom - tol &&
                Math.min(x1, bar.right - tol) - Math.max(x0, bar.left + tol) > 0;
              if (hit && out.overlaps.length < 8) {
                out.overlaps.push({ project, d, bar: bar.label, rowIdx: bar.rowIdx, seg });
              }
            }
          });
        });
      });
    });
    return out;
  };

  const zoomButtons = {
    month: () => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === tr('timeline.zoomMonths')),
    week: () => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === tr('timeline.zoomWeeks')),
    day: () => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === tr('timeline.zoomDays'))
  };

  const zooms = [];
  for (const zoom of ['month', 'week', 'day']) {
    const button = zoomButtons[zoom]();
    if (!button) return { error: 'the ' + zoom + ' zoom button was not rendered' };
    button.click();
    await sleep(1000);
    zooms.push(measure(zoom));
  }

  zoomButtons.week().click();
  await sleep(500);
  const addBelow = [...document.querySelectorAll('button[title]')].find(
    (button) => button.getAttribute('title') === tr('timeline.tasks.addBelow')
  );
  let draft = null;
  if (addBelow) {
    addBelow.click();
    await sleep(500);
    draft = measure('draft');
  }
  const result = { addedLinks, zooms, draft, console: FFM.errors.slice(0, 3) };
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
  console.error(`FAIL rendered Gantt dependency overlap: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) {
      console.log('SKIP rendered Gantt dependency overlap: no Chrome or Edge found on this machine');
    }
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
      if (measured?.console?.length) {
        throw new Error(`console errors: ${measured.console.join(' | ')}`);
      }

      test('dependency lines and task bars render at every zoom', () => {
        for (const zoom of measured.zooms) {
          assert.ok(zoom.pathCount > 0, `no dependency lines rendered at ${zoom.zoom} zoom`);
          assert.ok(zoom.barCount > 0, `no task bars rendered at ${zoom.zoom} zoom`);
          assert.ok(
            zoom.metaLinkCount > 0,
            `no stored dependency line rendered at ${zoom.zoom} zoom`
          );
        }
      });

      for (const zoom of measured.zooms) {
        test(`no dependency line crosses a task bar at ${zoom.zoom} zoom`, () => {
          assert.equal(
            zoom.overlaps.length,
            0,
            `${zoom.overlaps.length} overlaps, first: ${JSON.stringify(zoom.overlaps[0])}`
          );
        });
      }

      test('no dependency line crosses a task bar while the add-task row is open', () => {
        assert.ok(measured.draft, 'the add-task draft row did not open');
        assert.equal(
          measured.draft.overlaps.length,
          0,
          `${measured.draft.overlaps.length} overlaps, first: ${JSON.stringify(measured.draft.overlaps[0])}`
        );
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered Gantt dependency overlap: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
