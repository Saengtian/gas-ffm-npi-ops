/**
 * Guard for the Sheet-build scope validity timing:
 *
 * In the Apps Script build the app first renders the built-in sample rows while
 * the Sheet workspace loads. A view link may carry a Model, Process, Family,
 * Phase or Side that exists only in the Sheet. The validity checks must wait
 * for that load:
 *
 *  - before the Sheet data arrives, link values that the sample rows do not
 *    offer (even unknown values) stay active and are not reset to ALL;
 *  - after the Sheet data arrives, live-only values stay and really unknown
 *    values drop to ALL.
 *
 * The test mounts the full App from the dialog harness with a fake
 * google.script.run that answers loadWorkspaceState after a delay. Skipped,
 * loudly, when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1440, height: 1000 };
const LOAD_DELAY_MS = 3500;
const LIVE_PROCESS = '1. Preparation & IQC';
const LIVE_FAMILY = 'MB77"';

// The Sheet workspace the fake server returns. It holds scope values the
// built-in sample rows do not have: model X9999 (family MB77", side Single,
// process 1) and a DVT phase for the active NPI model X4026.
const LIVE_WORKSPACE = {
  initialized: true,
  revision: 1,
  lastSavedAt: null,
  lastSavedBy: null,
  userEmail: 'gas-tester@minebea.co.th',
  sheetUrl: '',
  isOwner: true,
  data: {
    settings: {},
    products: [],
    projects: [
      {
        id: 'PRJ-LIVE-1',
        model: 'X9999',
        phase: 'MP',
        side: 'Single',
        familyGroup: LIVE_FAMILY,
        name: 'Live Program'
      },
      {
        id: 'PRJ-LIVE-2',
        model: 'X4026',
        phase: 'DVT',
        side: 'RHS',
        familyGroup: 'MB14"',
        name: 'Live NPI Program'
      }
    ],
    productionRecords: [
      {
        id: 'REC-LIVE-1',
        model: 'X9999',
        familyGroup: LIVE_FAMILY,
        phase: 'MP',
        station: 'Fan Assembly',
        processStep: LIVE_PROCESS,
        config: 'LV',
        side: 'Single',
        input: 1000,
        plannedTimeHr: 8,
        date: '2026-12-01',
        defectItems: [],
        downtimeEvents: []
      }
    ],
    masterProcesses: [],
    masterSpecs: [],
    cpkRecords: [],
    costProjects: [],
    customerFeedback: [],
    teamMembers: []
  }
};

const FAKE_GAS_SCRIPT = `<script>
(function () {
  window.__FAKE_GAS__ = { delivered: false, deliveredAt: 0 };
  window.__FAKE_WORKSPACE__ = ${JSON.stringify(LIVE_WORKSPACE)};
  function makeRun() {
    let success = function () {};
    let failure = function () {};
    const run = new Proxy({}, {
      get(target, prop) {
        if (prop === 'withSuccessHandler') return function (fn) { success = fn; return run; };
        if (prop === 'withFailureHandler') return function (fn) { failure = fn; return run; };
        if (typeof prop !== 'string') return undefined;
        return function () {
          if (prop === 'loadWorkspaceState') {
            setTimeout(function () {
              window.__FAKE_GAS__.delivered = true;
              window.__FAKE_GAS__.deliveredAt = Date.now();
              success(window.__FAKE_WORKSPACE__);
            }, ${LOAD_DELAY_MS});
          } else if (prop === 'reconcileSignOffLedger') {
            setTimeout(function () { success({ appended: 0, uncommittedCount: 0 }); }, 0);
          } else {
            setTimeout(function () {
              success({ revision: 1, warnings: [], lastSavedAt: new Date().toISOString(), lastSavedBy: '', userEmail: 'gas-tester@minebea.co.th' });
            }, 0);
          }
          return run;
        };
      }
    });
    return run;
  }
  window.google = { script: { run: makeRun() } };
})();
</script>`;

const PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  window.__FFM.errors.length = 0;
  window.__FFM.mount('App', {});
  for (let i = 0; i < 80; i += 1) {
    if (document.querySelector('aside') && document.querySelector('header button[aria-controls="global-scope-controls"]')) break;
    await sleep(50);
  }
  await sleep(250);

  const openScope = async () => {
    const toggle = [...document.querySelectorAll('header button[aria-controls="global-scope-controls"]')].find(
      (button) => button.getBoundingClientRect().width > 0
    );
    if (toggle && toggle.getAttribute('aria-expanded') === 'false') {
      toggle.click();
      await sleep(250);
    }
    for (let i = 0; i < 5; i += 1) {
      if (document.querySelector('select[aria-label="Model filter"]') && document.querySelector('input[aria-label="Period from"]')) return;
      const more = [...document.querySelectorAll('header button')].find((button) => /^more/i.test(button.textContent.trim()));
      if (!more || more.getAttribute('aria-expanded') === 'true') break;
      more.click();
      await sleep(200);
    }
  };

  const readScope = () => {
    const field = (label) => {
      const select = document.querySelector('select[aria-label="' + label + '"]');
      if (!select) return { value: null, changed: false };
      return {
        value: select.value,
        changed: select.closest('div').className.includes('border-blue-300')
      };
    };
    const text = document.body.innerText || '';
    const runsMatch = text.match(/(\\d+)\\s+(?:production\\s+)?runs?\\s+(?:in scope|scoped)/);
    return {
      family: field('Family filter'),
      model: field('Model filter'),
      phase: field('Phase filter'),
      side: field('Side filter'),
      process: field('Process filter'),
      runs: runsMatch ? Number(runsMatch[1]) : null
    };
  };

  await openScope();
  const before = readScope();
  const deliveredBeforeRead = window.__FAKE_GAS__.delivered;

  for (let i = 0; i < 120; i += 1) {
    if (window.__FAKE_GAS__.delivered) break;
    await sleep(100);
  }
  await sleep(1500);
  await openScope();
  const after = readScope();
  const delivered = window.__FAKE_GAS__.delivered;

  window.__FFM.unmount();
  return { before, deliveredBeforeRead, after, delivered, console: window.__FFM.errors.slice(0, 3) };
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
  console.error(`FAIL scope validity timing: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP scope validity timing: no Chrome or Edge found on this machine');
  } else {
    const harness = (await buildHarness(['App'])).replace('<body>', `<body>\n${FAKE_GAS_SCRIPT}`);
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(harness);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const BASE = `http://127.0.0.1:${server.address().port}/`;

    try {
      // 1) Live-only values: Model, Process, Family and Side absent from the sample rows.
      await browser.navigate(
        `${BASE}?view=overview&kpi=fpy&grain=run&model=X9999&family=${encodeURIComponent(LIVE_FAMILY)}&phase=MP&side=Single&process=${encodeURIComponent(LIVE_PROCESS)}`
      );
      const liveOnly = await browser.evaluate(PROBE);
      if (liveOnly.console?.length) throw new Error(`console errors: ${liveOnly.console.join(' | ')}`);

      test('before the Sheet data arrives, live-only link values are not dropped', () => {
        assert.equal(liveOnly.deliveredBeforeRead, false, 'the probe read after the Sheet data already arrived');
        for (const key of ['family', 'model', 'side', 'process']) {
          assert.equal(liveOnly.before[key].changed, true, `the ${key} filter was reset to ALL before the Sheet data arrived`);
        }
        assert.equal(liveOnly.before.runs, 0, `the sample rows leaked through the live-only Model (${liveOnly.before.runs} runs)`);
      });

      test('after the Sheet data arrives, live-only link values stay', () => {
        assert.equal(liveOnly.delivered, true, 'the fake Sheet load never answered');
        assert.equal(liveOnly.after.model.value, 'X9999', `Model became ${liveOnly.after.model.value}`);
        assert.equal(liveOnly.after.family.value, LIVE_FAMILY, `Family became ${liveOnly.after.family.value}`);
        assert.equal(liveOnly.after.phase.value, 'MP', `Phase became ${liveOnly.after.phase.value}`);
        assert.equal(liveOnly.after.side.value, 'Single', `Side became ${liveOnly.after.side.value}`);
        assert.equal(liveOnly.after.process.value, LIVE_PROCESS, `Process became ${liveOnly.after.process.value}`);
        assert.equal(liveOnly.after.runs, 1, `the live record was not in scope (${liveOnly.after.runs} runs)`);
      });

      // 2) Live-only Phase: DVT exists only in the Sheet rows.
      await browser.navigate(`${BASE}?view=overview&kpi=fpy&grain=run&model=X4026&phase=DVT`);
      const livePhase = await browser.evaluate(PROBE);
      if (livePhase.console?.length) throw new Error(`console errors: ${livePhase.console.join(' | ')}`);

      test('the Phase filter waits for the Sheet data and keeps a live-only DVT phase', () => {
        assert.equal(livePhase.deliveredBeforeRead, false, 'the probe read after the Sheet data already arrived');
        assert.equal(livePhase.before.phase.changed, true, 'the Phase filter was reset to ALL before the Sheet data arrived');
        assert.equal(livePhase.after.phase.value, 'DVT', `Phase became ${livePhase.after.phase.value} after the load`);
        assert.equal(livePhase.after.phase.changed, true, 'the Phase filter lost its active state after the load');
      });

      // 3) Values unknown to both the sample rows and the Sheet: held during load, dropped after.
      await browser.navigate(`${BASE}?view=overview&kpi=fpy&grain=run&model=NOPE&family=NOPE&phase=NOPE&side=NOPE&process=NOPE`);
      const unknown = await browser.evaluate(PROBE);
      if (unknown.console?.length) throw new Error(`console errors: ${unknown.console.join(' | ')}`);

      test('unknown values stay during the Sheet load, then drop to ALL once it answers', () => {
        assert.equal(unknown.deliveredBeforeRead, false, 'the probe read after the Sheet data already arrived');
        for (const key of ['family', 'model', 'phase', 'side', 'process']) {
          assert.equal(unknown.before[key].changed, true, `the unknown ${key} value was dropped before the Sheet data arrived`);
          assert.equal(unknown.after[key].value, 'ALL', `the unknown ${key} value stayed after the Sheet data arrived`);
          assert.equal(unknown.after[key].changed, false, `the ${key} filter stayed active after an unknown value was dropped`);
        }
        assert.equal(unknown.before.runs, 0, `unknown scope showed ${unknown.before.runs} sample runs`);
        assert.ok(unknown.after.runs > 0, `scope ALL showed ${unknown.after.runs} runs after the load`);
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL scope validity timing: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
