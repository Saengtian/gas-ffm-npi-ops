/**
 * Horizontal-overflow guard for every page the rail can open.
 *
 * The scope-bar test covers the header at four widths; nothing walked the
 * views themselves. A table or a `min-w-*` block can outgrow a narrow viewport
 * without touching the header, so this mounts the real <App/>, opens each
 * navigation entry in turn, and measures the document at phone, tablet and
 * desktop widths.
 *
 * Each view's sub-tabs and alternate panels are opened too: the default panel
 * is often the narrowest or the widest one, and the others (Kanban, Master
 * Specifications, the KPI deep dive, the cost Projects table) were never
 * measured at any width. The timeline's three-way sequence priority, the
 * side/compact grouping and the week/day zoom are separate renderings of the
 * same page, so each is clicked and measured as well.
 *
 * `Program Setup & Products` is a nav entry that opens a dialog rather than a
 * page. It is opened here too (and closed again) so a missing dialog fails
 * loudly, but its fit is the dialog-fit test's job, not this one's.
 *
 * Skipped, loudly, when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const WIDTHS = [
  { width: 390, height: 844 },
  { width: 768, height: 900 },
  { width: 1024, height: 900 },
  { width: 1280, height: 900 }
];

// The rail's four groups, with each group's entries in the order the rail
// renders them (navItems order, filtered per group). `setup` is the dialog.
const GROUPS = [
  { label: 'Run', views: ['overview', 'projects', 'timeline', 'production'] },
  { label: 'Decide', views: ['actions', 'tasks', 'gates', 'feedback'] },
  { label: 'Record', views: ['setup', 'ledger', 'cpk', 'costs'] },
  { label: 'Review', views: ['quality', 'forecast', 'team', 'reports', 'settings'] }
];

const PAGE_VIEWS = GROUPS.flatMap((group) => group.views).filter((id) => id !== 'setup');

// Sub-tabs / alternate panels that replace a view's main panel. Labels are the
// default-English button text; a label matches exactly or as a prefix followed
// by a count, because some tabs carry one ("Projects (4)").
const PANELS = {
  overview: ['FPY', 'Final yield', 'Efficiency', 'Claims', 'Cost saving', 'MIH'],
  tasks: ['List', 'Kanban'],
  production: ['FPY', 'Final yield', 'UPH', 'Efficiency'],
  cpk: ['Station × Variable', 'Master Specifications'],
  costs: ['Dashboard', 'Projects']
};

// Timeline controls, in click order. Unlike the tab groups these live in
// separate controls; each label is unique in the view. Sequence buttons reset
// the grouping to Side, so grouping and zoom are clicked afterwards.
const TIMELINE_CONTROLS = [
  'LHS → Convert → RHS',
  'RHS → Convert → LHS',
  'By Build Readiness',
  'Compact Config',
  'Days',
  'Weeks'
];

const PANEL_STATE_COUNT =
  Object.values(PANELS).reduce((total, labels) => total + labels.length, 0) + TIMELINE_CONTROLS.length;

const WALK_PROBE = `(async (groups, panels, timeline) => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;

  FFM.mount('App', {});
  await sleep(500);

  const nav = document.querySelector('nav');
  const main = document.querySelector('main');
  if (!nav || !main) return { error: 'the app shell did not render a nav and main', console: FFM.errors.slice(0, 2) };

  const measure = () => {
    const doc = document.documentElement;
    const offenders = [];
    // Only elements already past the right edge are worth the ancestor walk;
    // a wide table inside overflow-x-auto clips itself and must not count.
    for (const el of main.querySelectorAll('*')) {
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      const over = Math.round(rect.right - doc.clientWidth);
      if (over <= 1) continue;
      let clipped = false;
      for (let parent = el.parentElement; parent && parent !== main; parent = parent.parentElement) {
        const overflowX = getComputedStyle(parent).overflowX;
        if (overflowX === 'auto' || overflowX === 'scroll' || overflowX === 'hidden' || overflowX === 'clip') {
          clipped = true;
          break;
        }
      }
      if (clipped) continue;
      offenders.push({
        tag: el.tagName.toLowerCase(),
        cls: String(el.className || '').slice(0, 90),
        over,
        text: (el.textContent || '').trim().slice(0, 60)
      });
    }
    offenders.sort((a, b) => b.over - a.over);
    return {
      docOverflow: doc.scrollWidth - doc.clientWidth,
      windowOverflow: doc.scrollWidth - window.innerWidth,
      bodyOverflow: document.body.scrollWidth - doc.clientWidth,
      mainOverflow: main.scrollWidth - main.clientWidth,
      offenders: offenders.slice(0, 3)
    };
  };

  // A wide element proves the detector sees an overflow before its silence on
  // the real views is trusted. Removed again immediately.
  const canary = document.createElement('div');
  canary.style.cssText = 'width:' + (document.documentElement.clientWidth + 120) + 'px;height:2px;';
  main.appendChild(canary);
  const canaryOverflow = measure().docOverflow;
  canary.remove();
  if (canaryOverflow <= 0) {
    return { error: 'the overflow detector missed a deliberate 120px overflow (' + canaryOverflow + 'px)' };
  }

  const groupHeaders = () => [...nav.querySelectorAll('button[aria-expanded]')];
  // The active-program shortcuts are also buttons inside <nav>; only the
  // group's own container holds the page entries for this group.
  const itemButtons = (header) =>
    [...header.parentElement.querySelectorAll('button')].filter((button) => button !== header);

  const results = [];
  const panelResults = [];
  for (let g = 0; g < groups.length; g++) {
    const header = groupHeaders()[g];
    if (!header) return { error: 'group header ' + g + ' (' + groups[g].label + ') was not rendered', console: FFM.errors.slice(0, 2) };
    if (header.getAttribute('aria-expanded') !== 'true') {
      header.click();
      await sleep(300);
    }

    const ids = groups[g].views;
    const rendered = itemButtons(header);
    if (rendered.length !== ids.length) {
      return {
        error: 'group ' + groups[g].label + ' rendered ' + rendered.length + ' entries, expected ' + ids.length,
        console: FFM.errors.slice(0, 2)
      };
    }

    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      // The setup dialog can close a group on the way out; re-open and re-read
      // the entries immediately before every click rather than once per group.
      let currentHeader = groupHeaders()[g];
      if (currentHeader.getAttribute('aria-expanded') !== 'true') {
        currentHeader.click();
        await sleep(300);
        currentHeader = groupHeaders()[g];
      }
      const entries = itemButtons(currentHeader);
      const button = entries[i];
      if (!button) {
        return {
          error: 'entry ' + id + ' disappeared before it could be clicked',
          entries: entries.map((entry) => (entry.textContent || '').trim().slice(0, 40)),
          active: (document.querySelector('main h1') || document.querySelector('main h2') || {}).textContent || ''
        };
      }
      button.click();
      await sleep(350);

      if (id === 'setup') {
        const modal = document.querySelector('[aria-modal="true"]');
        results.push({ id, heading: '', modal: Boolean(modal), skipped: true, console: FFM.errors.slice(0, 2) });
        const close = modal && [...modal.querySelectorAll('button')].find((b) =>
          /close/i.test(b.getAttribute('aria-label') || '') || /^(close|cancel)$/i.test((b.textContent || '').trim())
        );
        if (close) {
          close.click();
          await sleep(400);
        }
        continue;
      }

      // The page title lives in the sticky header, outside <main>.
      const headingEl = document.querySelector('header h1') || main.querySelector('h1');
      const heading = (headingEl ? headingEl.textContent : '').trim().replace(/\\s+/g, ' ');
      results.push({ id, heading, ...measure(), console: FFM.errors.slice(0, 2) });

      // Open every alternate panel this view renders, not just the default one.
      if (id === 'timeline') {
        for (const label of timeline) {
          const control = [...main.querySelectorAll('button')].find((candidate) =>
            (candidate.textContent || '').trim() === label
          );
          if (!control) return { error: 'timeline control ' + label + ' was not found' };
          control.click();
          await sleep(350);
          panelResults.push({
            view: id,
            label,
            control: true,
            // Every control marks its active option with shadow-2xs; an
            // inactive click leaves it off, so this proves the panel switched.
            active: /shadow-2xs/.test(String(control.className || '')),
            textLength: main.textContent.length,
            ...measure(),
            console: FFM.errors.slice(0, 2)
          });
        }
      } else if (panels[id]) {
        if (id === 'overview') {
          const opener = [...document.querySelectorAll('button[aria-expanded]')].find((candidate) =>
            /deep dive/i.test(candidate.textContent || '')
          );
          if (!opener) return { error: 'the Overview deep-dive opener was not rendered' };
          if (opener.getAttribute('aria-expanded') !== 'true') {
            opener.click();
            await sleep(600);
          }
        }

        const findTab = (root, label) =>
          [...root.querySelectorAll('button')].find((candidate) => {
            const text = (candidate.textContent || '').trim();
            return text === label || text.startsWith(label + ' (');
          });

        const labels = panels[id];
        const anchor = findTab(main, labels[0]);
        if (!anchor) return { error: 'panel tab ' + labels[0] + ' in ' + id + ' was not found' };
        const tabGroup = anchor.parentElement;
        for (const label of labels) {
          const tab = findTab(tabGroup, label);
          if (!tab) return { error: 'panel tab ' + label + ' in ' + id + ' was not found' };
          tab.click();
          await sleep(300);
          panelResults.push({
            view: id,
            label,
            textLength: main.textContent.length,
            ...measure(),
            console: FFM.errors.slice(0, 2)
          });
        }
      }
    }
  }

  // The last navigation click can leave the rail on another group; reset so the
  // next width starts from a stable view.
  FFM.unmount();
  return { results, panels: panelResults, canaryOverflow, innerWidth: window.innerWidth, console: FFM.errors.slice(0, 3) };
})(${JSON.stringify(GROUPS)}, ${JSON.stringify(PANELS)}, ${JSON.stringify(TIMELINE_CONTROLS)})`;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

function describeFailure(result) {
  const parts = [
    `${result.id} (${result.heading || 'no heading'}) overflows by ${result.docOverflow}px`,
    `window ${result.windowOverflow}px, body ${result.bodyOverflow}px, main ${result.mainOverflow}px`
  ];
  if (result.offenders?.length) {
    parts.push(
      ...result.offenders.map(
        (entry) => `${entry.tag}.${entry.cls} +${entry.over}px "${entry.text}"`
      )
    );
  }
  return parts.join(' | ');
}

let browser = null;
try {
  browser = await startBrowser(WIDTHS[0]).catch((error) => {
    console.error(`FAIL rendered nav overflow: ${error.message}`);
    process.exitCode = 1;
    return null;
  });

  if (!browser) {
    console.log('SKIP rendered nav overflow: no Chrome or Edge found on this machine');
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

      for (const { width, height } of WIDTHS) {
        await browser.setViewport(width, height);

        // A mount per width keeps the walk independent: no dialog, scope or
        // navigation state carries over from the previous viewport.
        const walked = await browser.evaluate(WALK_PROBE);
        if (walked?.error) {
          const detail = walked.entries?.length ? ` (rendered: ${walked.entries.join(' | ')}; active: ${walked.active})` : '';
          throw new Error(`at ${width}px: ${walked.error}${detail}`);
        }
        if (walked.console?.length) throw new Error(`at ${width}px console errors: ${walked.console.join(' | ')}`);

        const byId = new Map(walked.results.map((result) => [result.id, result]));
        const pages = walked.results.filter((result) => !result.skipped);

        test(`every navigation entry rendered at ${width}px`, () => {
          assert.ok(walked.innerWidth >= width - 20, `the emulated viewport stayed at ${walked.innerWidth}px`);
          assert.equal(walked.results.length, PAGE_VIEWS.length + 1, 'the rail did not yield 17 entries');
          assert.equal(pages.length, PAGE_VIEWS.length, 'a page entry did not produce a page');
          for (const result of pages) {
            assert.ok(result.heading.length > 0, `${result.id} rendered without a page heading`);
          }
          // A click that silently failed would leave the previous heading in
          // place; unique headings prove each entry actually changed the page.
          const headings = new Set(pages.map((result) => result.heading));
          assert.equal(
            headings.size,
            pages.length,
            `only ${headings.size} distinct headings across ${pages.length} page entries`
          );
        });

        test(`Program Setup opens as a dialog at ${width}px`, () => {
          const setup = byId.get('setup');
          assert.ok(setup, 'the setup entry was not visited');
          assert.equal(setup.modal, true, 'clicking Program Setup & Products did not open a dialog');
        });

        test(`no view overflows horizontally at ${width}px`, () => {
          assert.ok(walked.canaryOverflow > 0, 'the overflow detector did not see its own canary');
          for (const result of pages) {
            if (result.console?.length) {
              throw new Error(`${result.id} logged console errors: ${result.console.join(' | ')}`);
            }
            assert.ok(
              result.docOverflow <= 0,
              `${describeFailure(result)}`
            );
            assert.ok(
              result.mainOverflow <= 1,
              `${result.id} main overflows by ${result.mainOverflow}px`
            );
          }
        });

        test(`no sub-tab or alternate panel overflows at ${width}px`, () => {
          const panelStates = walked.panels || [];
          assert.equal(
            panelStates.length,
            PANEL_STATE_COUNT,
            `only ${panelStates.length} alternate panels were measured, expected ${PANEL_STATE_COUNT}`
          );
          // A click on a tab that never switched panels would measure the
          // default one again and pass silently. The views render different
          // amounts of text per panel, so a single length across a view's
          // panels means at least some clicks did nothing.
          const lengthsByView = new Map();
          for (const panel of panelStates) {
            if (panel.control) continue;
            if (!lengthsByView.has(panel.view)) lengthsByView.set(panel.view, new Set());
            lengthsByView.get(panel.view).add(panel.textLength);
          }
          for (const [view, lengths] of lengthsByView) {
            assert.ok(
              lengths.size > 1,
              `${view} measured the same text length for every alternate panel; the tab clicks did not switch panels`
            );
          }

          for (const panel of panelStates) {
            if (panel.console?.length) {
              throw new Error(`${panel.view} → ${panel.label} logged console errors: ${panel.console.join(' | ')}`);
            }
            if (panel.control) {
              assert.equal(panel.active, true, `timeline → "${panel.label}" did not become the active option`);
            }
            const offenders = panel.offenders?.length
              ? `; ${panel.offenders.map((entry) => `${entry.tag}.${entry.cls} +${entry.over}px "${entry.text}"`).join(' | ')}`
              : '';
            assert.ok(
              panel.docOverflow <= 0,
              `${panel.view} → "${panel.label}" overflows by ${panel.docOverflow}px (main ${panel.mainOverflow}px)${offenders}`
            );
            assert.ok(
              panel.mainOverflow <= 1,
              `${panel.view} → "${panel.label}" main overflows by ${panel.mainOverflow}px`
            );
          }
        });
      }
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered nav overflow: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
