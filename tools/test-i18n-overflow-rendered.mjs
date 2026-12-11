/**
 * Long translations break layouts that pass in English: a filter chip or a
 * table header grows, and a pane that fitted starts scrolling sideways.
 *
 * This switches the real <App/> to Thai and Japanese through Settings, then
 * measures two surfaces:
 *
 *  - the global scope bar at phone, tablet and desktop widths (opened first
 *    below `sm`, where it is collapsed);
 *  - every table rendered by every view at 1024/1280, compared with the English
 *    baseline. Tables that already scroll in English (the 24-column build
 *    matrix, the 16-column production log) are deliberately allowed to keep
 *    scrolling; a table that fits in English must not start scrolling in Thai
 *    or Japanese.
 *
 * The Master Specifications table is asserted on its own as well, because the
 * six-column refit is the one the test exists to protect.
 *
 * Skipped, loudly, when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const LANGUAGES = [
  { code: 'en' },
  { code: 'th', label: 'ไทย' },
  { code: 'ja', label: '日本語' }
];

const TABLE_WIDTHS = [1024, 1280];
const SCOPE_WIDTHS = [390, 768, 1024, 1280];

// The rail's four groups, with each group's entries in render order.
const GROUPS = [
  ['overview', 'projects', 'production'],
  ['actions', 'tasks', 'feedback'],
  ['setup', 'cpk', 'costs'],
  ['quality', 'forecast', 'team', 'reports', 'settings']
];

const SWITCH_PROBE = (label) => `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.mount('App', {});
  await sleep(500);

  const nav = document.querySelector('nav');
  const header = [...nav.querySelectorAll('button[aria-expanded]')][3];
  if (!header) return { error: 'the Review group header was not rendered' };
  if (header.getAttribute('aria-expanded') !== 'true') {
    header.click();
    await sleep(300);
  }
  const entries = [...header.parentElement.querySelectorAll('button')].filter((button) => button !== header);
  if (entries.length !== 5) return { error: 'the Review group rendered ' + entries.length + ' entries' };
  entries[4].click();
  await sleep(500);

  const button = [...document.querySelectorAll('button')].find(
    (candidate) => (candidate.textContent || '').trim() === ${JSON.stringify(label)}
  );
  if (!button) return { error: 'the ' + ${JSON.stringify(label)} + ' language button was not found' };
  button.click();
  await sleep(500);
  return { ok: true, stored: localStorage.getItem('ffm-language') };
})()`;

const WALK_PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;

  FFM.mount('App', {});
  await sleep(500);

  const nav = document.querySelector('nav');
  if (!nav) return { error: 'the app shell did not render a nav' };

  const headers = () => [...nav.querySelectorAll('button[aria-expanded]')];
  const views = [];
  for (let g = 0; g < 4; g++) {
    let header = headers()[g];
    if (header.getAttribute('aria-expanded') !== 'true') {
      header.click();
      await sleep(250);
      header = headers()[g];
    }

    const ids = ${JSON.stringify(GROUPS)}[g];
    const entryAt = (i) => [...header.parentElement.querySelectorAll('button')].filter((button) => button !== header)[i];
    const firstCount = [...header.parentElement.querySelectorAll('button')].filter((button) => button !== header).length;
    if (firstCount !== ids.length) {
      return { error: 'group ' + g + ' rendered ' + firstCount + ' entries, expected ' + ids.length };
    }

    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (id === 'setup') continue; // the nav entry opens a dialog, not a page
      const entry = entryAt(i);
      if (!entry) return { error: 'entry ' + id + ' disappeared before it could be clicked' };
      entry.click();
      await sleep(300);

      // The specs table lives behind the second Cpk sub-tab, not the default one,
      // and its label is translated, so resolve it through the app's translator.
      if (id === 'cpk') {
        const tab = [...document.querySelectorAll('button')].find((button) =>
          (button.textContent || '').trim().startsWith(FFM.tr('cpkTab.specs'))
        );
        if (!tab) return { error: 'the specs tab (' + FFM.tr('cpkTab.specs') + ') was not rendered' };
        tab.click();
        await sleep(400);
      }

      const measureTables = () => {
        const tables = [];
        document.querySelectorAll('main table').forEach((table, index) => {
          const scroller = table.closest('[class*="overflow-x-auto"]') || table.parentElement;
          const first = table.querySelector('thead th');
          tables.push({
            index,
            columns: table.querySelectorAll('thead th').length,
            overflow: scroller.scrollWidth - scroller.clientWidth,
            width: scroller.clientWidth,
            label: (first ? first.textContent : '').trim().slice(0, 40),
            specs: (table.textContent || '').includes(FFM.tr('cpk.limits'))
          });
        });
        return tables;
      };
      views.push({ id, tables: measureTables() });

      // The Gantt is a tab inside Projects & Matrix now, behind its own label.
      if (id === 'projects') {
        const tab = [...document.querySelectorAll('button')].find((button) =>
          (button.textContent || '').trim() === FFM.tr('nav.timeline')
        );
        if (!tab) return { error: 'the timeline tab (' + FFM.tr('nav.timeline') + ') was not rendered' };
        tab.click();
        await sleep(400);
        views.push({ id: 'timeline', tables: measureTables() });

        // Gate Sign-Off is a tab in Projects & Matrix too. Its label may carry
        // the pending sign-off count, so match the prefix rather than equality.
        const gateTab = [...document.querySelectorAll('button[role="tab"]')].find((button) =>
          (button.textContent || '').trim().startsWith(FFM.tr('nav.gates'))
        );
        if (!gateTab) return { error: 'the Gate Sign-Off tab (' + FFM.tr('nav.gates') + ') was not rendered' };
        gateTab.click();
        await sleep(400);
        views.push({ id: 'gates', tables: measureTables() });

        // The Sign-off Ledger is a tab in Projects & Matrix too.
        const ledgerTab = [...document.querySelectorAll('button[role="tab"]')].find(
          (button) => (button.textContent || '').trim() === FFM.tr('nav.ledger')
        );
        if (!ledgerTab) return { error: 'the Sign-off Ledger tab (' + FFM.tr('nav.ledger') + ') was not rendered' };
        ledgerTab.click();
        await sleep(400);
        views.push({ id: 'ledger', tables: measureTables() });
      }
    }
  }

  // Proves the language actually reached the DOM: a switch that silently fell
  // back to English would otherwise measure English twice.
  const text = document.body.innerText || '';
  return {
    views,
    thai: (text.match(/[\u0E00-\u0E7F]/g) || []).length,
    kana: (text.match(/[\u3040-\u30FF]/g) || []).length,
    console: FFM.errors.slice(0, 3)
  };
})()`;

const SCOPE_PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;

  FFM.mount('App', {});
  await sleep(500);

  const toggle = [...document.querySelectorAll('button[aria-controls="global-scope-controls"]')].find(
    (button) => button.offsetParent !== null
  );
  if (!toggle) return { error: 'no visible scope toggle' };
  if (toggle.getAttribute('aria-expanded') === 'false') {
    toggle.click();
    await sleep(350);
  }

  const bar = document.querySelector('#global-scope-controls');
  if (!bar) return { error: 'the scope bar was not rendered' };
  const row = bar.firstElementChild;
  return {
    display: getComputedStyle(bar).display,
    barOverflow: bar.scrollWidth - bar.clientWidth,
    rowOverflow: row ? row.scrollWidth - row.clientWidth : null,
    width: bar.clientWidth,
    filters: bar.querySelectorAll('button[aria-pressed]').length,
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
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

function tableKey(viewId, table) {
  return `${viewId}#${table.index}`;
}

let browser = null;
try {
  browser = await startBrowser({ width: 1024, height: 900 }).catch((error) => {
    console.error(`FAIL rendered i18n overflow: ${error.message}`);
    process.exitCode = 1;
    return null;
  });

  if (!browser) {
    console.log('SKIP rendered i18n overflow: no Chrome or Edge found on this machine');
  } else {
    const harness = await buildHarness(['App']);
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(harness);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/`;

    try {
      const baseline = new Map(); // `${width}|${view}#${index}` -> English table
      const walks = new Map(); // `${code}@${width}` -> views

      for (const { code, label } of LANGUAGES) {
        await browser.setViewport(1024, 900);
        await browser.navigate(url);

        if (label) {
          const switched = await browser.evaluate(SWITCH_PROBE(label));
          if (switched?.error) throw new Error(`${code}: ${switched.error}`);
          test(`Settings switches the app to ${code}`, () => {
            assert.equal(switched.stored, code, `ffm-language stayed ${switched.stored}`);
          });
        }

        for (const width of TABLE_WIDTHS) {
          await browser.setViewport(width, 900);
          const walked = await browser.evaluate(WALK_PROBE);
          if (walked?.error) throw new Error(`${code}@${width}: ${walked.error}`);
          if (walked.console?.length) throw new Error(`${code}@${width} console errors: ${walked.console.join(' | ')}`);

          const views = walked.views;
          walks.set(`${code}@${width}`, views);

          test(`every view and table rendered in ${code} at ${width}px`, () => {
            assert.equal(views.length, 16, `only ${views.length} page views were visited`);
            if (code === 'th') assert.ok(walked.thai > 10, 'the page kept English text after switching to Thai');
            if (code === 'ja') assert.ok(walked.kana > 10, 'the page kept English text after switching to Japanese');
            assert.ok(views.some((view) => view.tables.length > 0), 'no table rendered in any view');
            for (const view of views) {
              for (const table of view.tables) {
                assert.ok(table.width > 0, `${view.id} table#${table.index} has no width`);
              }
            }
          });

          if (code === 'en') {
            for (const view of views) {
              for (const table of view.tables) {
                baseline.set(`${width}|${tableKey(view.id, table)}`, table);
              }
            }
          }
        }

        for (const width of SCOPE_WIDTHS) {
          await browser.setViewport(width, 900);
          const scope = await browser.evaluate(SCOPE_PROBE);
          if (scope?.error) throw new Error(`${code}@${width}: ${scope.error}`);
          if (scope.console?.length) throw new Error(`${code}@${width} console errors: ${scope.console.join(' | ')}`);

          test(`the scope bar does not overflow in ${code} at ${width}px`, () => {
            assert.notEqual(scope.display, 'none', 'the scope bar stayed collapsed after the toggle');
            assert.ok(scope.filters > 0, 'no scope filter buttons rendered');
            assert.ok(scope.barOverflow <= 0, `the scope bar overflows by ${scope.barOverflow}px`);
            assert.ok(scope.rowOverflow <= 0, `the scope filter row overflows by ${scope.rowOverflow}px`);
            assert.ok(scope.docOverflow <= 0, `the page overflows horizontally by ${scope.docOverflow}px`);
          });
        }
      }

      // English baseline: a table that already scrolls in English is left alone;
      // one that fits must keep fitting in the longer translations.
      for (const width of TABLE_WIDTHS) {
        for (const { code } of LANGUAGES.filter((language) => language.code !== 'en')) {
          const views = walks.get(`${code}@${width}`);

          test(`no table gains horizontal scrolling in ${code} at ${width}px`, () => {
            for (const view of views) {
              for (const table of view.tables) {
                const english = baseline.get(`${width}|${tableKey(view.id, table)}`);
                if (!english || english.overflow > 0) continue;
                assert.ok(
                  table.overflow <= 0,
                  `${view.id} table#${table.index} (${table.columns} columns, "${table.label}") ` +
                    `fits in English at ${english.width}px but overflows by ${table.overflow}px in ${code}`
                );
              }
            }
          });

          test(`the six-column Master Specifications table fits in ${code} at ${width}px`, () => {
            const cpk = views.find((view) => view.id === 'cpk');
            const specs = cpk && cpk.tables.find((table) => table.specs);
            assert.ok(specs, 'the Master Specifications table was not rendered');
            assert.equal(specs.columns, 6, `the spec table rendered ${specs.columns} columns`);
            assert.ok(
              specs.overflow <= 0,
              `the spec table overflows by ${specs.overflow}px in ${code} at ${width}px`
            );
          });
        }
      }
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered i18n overflow: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
