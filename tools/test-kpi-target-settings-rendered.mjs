/**
 * Rendered check for the KPI target settings: change the FPY target in Settings
 * and confirm the Overview card, the KPI deep dive, the Reports screen and the
 * exported report all use the new target.
 *
 * The four components are mounted from the compiled sources through the harness
 * in tools/lib/dialog-harness.mjs, so the real input, handlers and render paths
 * are exercised. Fails loudly when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { loadDemoFixtures } from './lib/demo-fixtures.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1280, height: 900 };

const { buildDemoWorkspace } = await loadDemoFixtures();
const WORKSPACE = buildDemoWorkspace({ runsPerVariant: 4, readingsPerSpec: 3, seed: 11, today: '2026-12-04' });
const RECORDS = WORKSPACE.productionRecords;
const COST_PROJECTS = WORKSPACE.costProjects;
const GATE_RECORDS = WORKSPACE.gateRecords;

const NEW_TARGET = '93.7';
const OLD_TARGET = '98.0';
const NEW_DEEP_DIVE = 'Target 93.7%';
const OLD_DEEP_DIVE = 'Target 98%';

const PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;

  const DEFAULT_TARGETS = {
    fpy: 98,
    fy: 99.5,
    efficiency: 90,
    customerClaims: 5,
    annualSavingThb: 10000000,
    mihAchievement: 100
  };
  const records = ${JSON.stringify(RECORDS)};
  const costProjects = ${JSON.stringify(COST_PROJECTS)};
  const gateRecords = ${JSON.stringify(GATE_RECORDS)};
  const result = {};

  // 1. Settings: type a new FPY target and leave the field.
  let settings = { showKpiCards: true, disabledKpiCards: [], kpiTargets: { ...DEFAULT_TARGETS } };
  const changes = [];
  FFM.mount('SettingsView', {
    settings,
    canEdit: true,
    onChange: (patch) => {
      changes.push(patch);
      settings = { ...settings, ...patch };
    }
  });
  await sleep(400);

  const input = document.getElementById('settings-kpi-target-fpy');
  if (!input) {
    return { error: 'the FPY target input was not rendered', console: FFM.errors.slice(0, 2) };
  }
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const before = input.value;
  input.focus();
  setter.call(input, ${JSON.stringify(NEW_TARGET)});
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(100);
  input.blur();
  await sleep(300);

  const targets = (settings.kpiTargets && settings.kpiTargets.fpy === Number(${JSON.stringify(NEW_TARGET)}))
    ? settings.kpiTargets
    : null;
  result.settings = {
    before,
    afterBlur: input.value,
    changeCount: changes.length,
    savedFpy: settings.kpiTargets ? settings.kpiTargets.fpy : null
  };
  if (!targets) {
    result.error = 'the Settings change did not save the new FPY target';
    FFM.unmount();
    return result;
  }

  // 2. Overview card.
  FFM.mount('OverviewView', {
    projects: [],
    records,
    tasks: [],
    gateRecords,
    costProjects,
    customerFeedback: [],
    globalSide: 'ALL',
    scheduleOverrides: {},
    showKpiCards: true,
    disabledKpiCards: [],
    kpiTargets: targets
  });
  await sleep(500);
  const cards = [...document.querySelectorAll('button[aria-controls="overview-kpi-deep-dive"]')];
  const fpyCard = cards.find((button) =>
    String(button.getAttribute('aria-label') || '').startsWith('First Pass Yield')
  );
  result.overview = {
    cardCount: cards.length,
    fpyAriaLabel: fpyCard ? fpyCard.getAttribute('aria-label') : null,
    fpyText: fpyCard ? fpyCard.innerText : null
  };

  // 3. KPI deep dive, opened on the FPY tab.
  FFM.mount('KpiDeepDiveSection', {
    projects: [],
    records,
    gateRecords,
    globalSide: 'ALL',
    costProjects,
    customerFeedback: [],
    scheduleOverrides: {},
    kpiTargets: targets,
    focusKpiKey: 'fpy',
    focusToken: 1
  });
  await sleep(500);
  const deepDiveText = document.body.innerText || '';
  result.deepDive = {
    hasNewTarget: deepDiveText.includes(${JSON.stringify(NEW_DEEP_DIVE)}),
    hasOldTarget: deepDiveText.includes(${JSON.stringify(OLD_DEEP_DIVE)})
  };

  // 4. Reports screen and the exported report file.
  FFM.mount('ReportsView', {
    projects: [],
    records,
    costProjects,
    customerFeedback: [],
    gateRecords,
    scheduleOverrides: {},
    kpiTargets: targets,
    scopeLabel: 'All programs'
  });
  await sleep(600);
  const reportText = document.body.innerText || '';
  const fpyArticle = [...document.querySelectorAll('article')].find((article) =>
    (article.innerText || '').includes('First Pass Yield')
  );
  result.reports = {
    fpyArticle: fpyArticle ? fpyArticle.innerText : null,
    hasNewTarget: reportText.includes('vs \\u2265 ${NEW_TARGET}%'),
    hasOldTarget: reportText.includes('vs \\u2265 ${OLD_TARGET}%')
  };

  let captured = null;
  const originalCreate = URL.createObjectURL;
  const originalClick = HTMLAnchorElement.prototype.click;
  URL.createObjectURL = (blob) => {
    captured = blob;
    return 'blob:kpi-target-test';
  };
  HTMLAnchorElement.prototype.click = function () {};
  const exportButton = [...document.querySelectorAll('button')].find((button) =>
    (button.innerText || '').includes('Export report')
  );
  if (exportButton) {
    exportButton.click();
    await sleep(300);
  }
  URL.createObjectURL = originalCreate;
  HTMLAnchorElement.prototype.click = originalClick;
  const exportedHtml = captured ? await captured.text() : '';
  result.exported = {
    clicked: Boolean(exportButton),
    htmlLength: exportedHtml.length,
    pages: (exportedHtml.match(/<section class="page/g) || []).length,
    hasTileTarget: exportedHtml.includes('vs \\u2265 ${NEW_TARGET}%'),
    hasTargetsLine: exportedHtml.includes('FPY \\u2265 ${NEW_TARGET}%'),
    hasOldTarget: exportedHtml.includes('\\u2265 ${OLD_TARGET}%')
  };

  result.console = FFM.errors.slice(0, 2);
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
  console.error(`FAIL rendered KPI target settings: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered KPI target settings: no Chrome or Edge found on this machine');
  } else {
    const harness = await buildHarness(['SettingsView', 'OverviewView', 'KpiDeepDiveSection', 'ReportsView']);
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(harness);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      await browser.navigate(`http://127.0.0.1:${server.address().port}/`);
      const exposed = await browser.evaluate('window.__FFM ? window.__FFM.names.join(",") : ""');
      if (exposed !== 'SettingsView,OverviewView,KpiDeepDiveSection,ReportsView') {
        throw new Error(`the harness exposed [${exposed}], not the four KPI target components`);
      }

      const result = await browser.evaluate(PROBE);
      if (result?.error) throw new Error(result.error);
      if (result?.console?.length) throw new Error(`console errors: ${result.console.join(' | ')}`);

      test('changing the FPY target in Settings saves the new target', () => {
        assert.equal(result.settings.before, '98', `the FPY target input started at "${result.settings.before}"`);
        assert.equal(result.settings.afterBlur, NEW_TARGET, `the FPY target input read "${result.settings.afterBlur}" after the edit`);
        assert.ok(result.settings.changeCount > 0, 'editing the FPY target did not call onChange');
        assert.equal(result.settings.savedFpy, Number(NEW_TARGET), `Settings saved FPY target ${result.settings.savedFpy}`);
      });

      test('the Overview FPY card shows the new target', () => {
        assert.ok(result.overview.fpyAriaLabel, 'the Overview FPY card was not rendered');
        assert.ok(
          result.overview.fpyAriaLabel.includes(`target ${NEW_TARGET}%`),
          `the Overview FPY card aria-label read: ${result.overview.fpyAriaLabel}`
        );
        assert.ok(
          result.overview.fpyText.includes(`Target ${NEW_TARGET}%`),
          `the Overview FPY card text read: ${result.overview.fpyText}`
        );
      });

      test('the KPI deep dive shows the new FPY target', () => {
        assert.ok(result.deepDive.hasNewTarget, `the deep dive did not show "${NEW_DEEP_DIVE}"`);
        assert.ok(!result.deepDive.hasOldTarget, `the deep dive still showed the default "${OLD_DEEP_DIVE}"`);
      });

      test('the Reports screen shows the new FPY target', () => {
        assert.ok(result.reports.fpyArticle, 'the Reports screen did not render the FPY card');
        assert.ok(
          result.reports.fpyArticle.includes(`vs \u2265 ${NEW_TARGET}%`),
          `the Reports FPY card read: ${result.reports.fpyArticle}`
        );
        assert.ok(result.reports.hasNewTarget, `the Reports screen did not show "vs \u2265 ${NEW_TARGET}%"`);
        assert.ok(!result.reports.hasOldTarget, `the Reports screen still showed "vs \u2265 ${OLD_TARGET}%"`);
      });

      test('the exported report uses the new FPY target', () => {
        assert.ok(result.exported.clicked, 'the Export report button was not rendered');
        assert.ok(result.exported.htmlLength > 0, 'clicking Export report produced no HTML');
        assert.equal(result.exported.pages, 3, `the exported report had ${result.exported.pages} pages`);
        assert.ok(result.exported.hasTileTarget, `the exported report did not show "vs \u2265 ${NEW_TARGET}%"`);
        assert.ok(result.exported.hasTargetsLine, `the exported report targets line did not show "FPY \u2265 ${NEW_TARGET}%"`);
        assert.ok(!result.exported.hasOldTarget, `the exported report still showed "\u2265 ${OLD_TARGET}%"`);
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered KPI target settings: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
