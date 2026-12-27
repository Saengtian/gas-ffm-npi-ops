/**
 * Guards the KPI deep dive against mixed-language rendering on the Japanese
 * page: every deep-dive key must be a real translation, and the rendered
 * component must not print the English help phrases in Japanese mode.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { loadDemoFixtures } from './lib/demo-fixtures.mjs';
import { startBrowser } from './lib/headless.mjs';

const { buildDemoWorkspace } = await loadDemoFixtures();
const WORKSPACE = buildDemoWorkspace({ runsPerVariant: 4, readingsPerSpec: 3, seed: 11, today: '2026-12-04' });
const RECORDS = WORKSPACE.productionRecords;

const CLAIMS = RECORDS.slice(0, 12).map((record, index) => ({
  category: 'Claim',
  feedbackDate: record.date,
  model: record.model,
  issueItem: index % 2 === 0 ? 'Scratch' : 'Dent',
  issueCategory: 'Cosmetic',
  ngQty: (index % 3) + 1
}));

const TABS = [
  { key: 'fpy', label: 'kpiTab.fpy' },
  { key: 'fy', label: 'kpiTab.fy' },
  { key: 'eff', label: 'kpiTab.eff' },
  { key: 'uph', label: 'kpiTab.uph' },
  { key: 'claims', label: 'kpiTab.claims' },
  { key: 'saving', label: 'kpiTab.saving' },
  { key: 'mih', label: 'kpiTab.mih' }
];

const FORBIDDEN_ENGLISH = [
  'First Pass Yield (FPY)',
  'Final Yield (FY)',
  'Line Efficiency',
  'Output UPH',
  'Customer Claims',
  'Annual Cost Saving',
  'Shipment to MIH Achieved',
  'Hollow dashed points',
  'By variant (worst first)',
  'By model',
  'By product family',
  'By program',
  'Pareto of loss',
  'Show the production records behind',
  'Scope the deep dive to',
  'Clear variant scope',
  'Active scope',
  'No dated points',
  'No records in this range',
  'No loss records in this range',
  'No fixed target',
  'Deep Dive',
  'rows behind this trend point',
  'single-claim buckets',
  'annual run-rate projection',
  'No G8 FATP MIH sign-off',
  'not a trend',
  'not as a pace trend',
  'not as a yield trend',
  'directional',
  'printed',
  'w/c '
];

// Key-level check: every deep-dive key must be a real translation in Japanese.
{
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const source = fs.readFileSync(path.join(ROOT, 'Part1_Data.html'), 'utf8');
  const start = source.indexOf('const LANGUAGE_MESSAGES = {');
  const end = source.indexOf('\n};', start);
  const table = eval('(' + source.slice(start + 'const LANGUAGE_MESSAGES = '.length, end + 2) + ')');
  const same = new Set([
    'deepDive.col.kpi',
    'deepDive.col.ng',
    'deepDive.rate.ng',
    'deepDive.rate.dppm',
    'deepDive.rate.ngNet',
    'deepDive.unit.percent',
    'deepDive.unit.thb'
  ]);
  const problems = [];
  for (const key of Object.keys(table.en)) {
    if (!key.startsWith('deepDive.')) continue;
    if (same.has(key)) continue;
    if (table.ja[key] === table.en[key]) problems.push(key);
  }
  if (problems.length) {
    console.error('FAIL deep-dive keys still in English for Japanese: ' + problems.slice(0, 10).join(', '));
    process.exitCode = 1;
  } else {
    console.log('PASS deep-dive keys are translated for Japanese');
  }
}

const browser = await startBrowser({ width: 1280, height: 900 }).catch((error) => {
  console.error(`FAIL rendered deep-dive language: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered deep-dive language: no Chrome or Edge found');
  } else {
    const harness = await buildHarness(['KpiDeepDiveSection']);
    const pageHtml = harness.replace('<body>', '<body><script>try{localStorage.setItem("ffm-language","ja")}catch(e){}</script>');
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(pageHtml);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    await browser.navigate(`http://127.0.0.1:${server.address().port}/`);

    let combined = '';
    let consoleErrors = [];
    for (let i = 0; i < TABS.length; i += 1) {
      const tab = TABS[i];
      await browser.evaluate(`(async () => {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const FFM = window.__FFM;
        FFM.unmount();
        FFM.mount('KpiDeepDiveSection', {
          projects: [],
          records: ${JSON.stringify(RECORDS)},
          gateRecords: ${JSON.stringify(WORKSPACE.gateRecords)},
          globalSide: 'ALL',
          costProjects: ${JSON.stringify(WORKSPACE.costProjects)},
          customerFeedback: ${JSON.stringify(CLAIMS)},
          scheduleOverrides: {},
          kpiTabs: ${JSON.stringify(TABS)},
          focusKpiKey: ${JSON.stringify(tab.key)},
          focusToken: ${i + 1}
        });
        await sleep(500);
        const point = document.querySelector('svg g[role="button"]');
        if (point) point.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        await sleep(300);
        return true;
      })()`);
      const snapshot = await browser.evaluate(`(() => {
        const text = document.body.innerText || '';
        const attrs = [...document.querySelectorAll('[aria-label],[title]')]
          .map((element) => element.getAttribute('aria-label') || element.getAttribute('title') || '')
          .filter(Boolean);
        return { text: text + '\\n' + attrs.join('\\n'), errors: window.__FFM.errors.slice(0, 5) };
      })()`);
      combined += '\n' + snapshot.text;
      consoleErrors = consoleErrors.concat(snapshot.errors || []);
    }

    server.close();
    await browser.close();

    const leaked = FORBIDDEN_ENGLISH.filter((phrase) => combined.includes(phrase));
    if (leaked.length) {
      console.error('FAIL Japanese deep dive still shows English: ' + leaked.join(' | '));
      process.exitCode = 1;
    } else {
      console.log('PASS rendered Japanese deep dive has no forbidden English phrases');
    }
    if (!/[ぁ-んァ-ン一-龯]/.test(combined)) {
      console.error('FAIL rendered Japanese deep dive has no Japanese characters');
      process.exitCode = 1;
    } else {
      console.log('PASS rendered Japanese deep dive contains Japanese text');
    }
    if (consoleErrors.length) {
      console.error('FAIL rendered Japanese deep dive console errors: ' + consoleErrors.join(' ; '));
      process.exitCode = 1;
    } else {
      console.log('PASS rendered Japanese deep dive has no console errors');
    }
  }
} finally {
  // browser closed above
}
if (!process.exitCode) console.log('\nall KPI deep-dive language checks passed');
