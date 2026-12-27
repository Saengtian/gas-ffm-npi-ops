/**
 * Guard for the Sheet-build scope validity timing.
 *
 * In the Apps Script build the app renders the built-in sample rows while the
 * Sheet workspace loads. A view link can carry a Model, Process, Family, Phase
 * or Side that exists only in the Sheet, or no data holds at all. The validity
 * checks must wait for that load:
 *
 *  - before the Sheet data arrives, link values that the sample rows do not
 *    offer (even unknown values) stay active and are not reset to ALL;
 *  - after the Sheet data arrives, live-only values stay and unknown values
 *    drop to ALL.
 *
 * The test mounts the App from the dialog harness with a fake
 * google.script.run that answers loadWorkspaceState after a delay. It skips
 * when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { findBrowser, startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1440, height: 1000 };
const LOAD_DELAY_MS = 3500;
const LIVE_FAMILY = 'MB77"';
const LIVE_PROCESS = '1. Preparation & IQC';
const FILTERS = ['family', 'model', 'phase', 'side', 'process'];

// The Sheet workspace the fake server returns. Its scope values are absent
// from the sample rows: X9999 (family MB77", side Single, process 1) and DVT
// for the active NPI model X4026.
const LIVE_WORKSPACE = {
  initialized: true,
  revision: 1,
  isOwner: true,
  data: {
    settings: {},
    projects: [
      { id: 'PRJ-LIVE-1', model: 'X9999', phase: 'MP', side: 'Single', familyGroup: LIVE_FAMILY },
      { id: 'PRJ-LIVE-2', model: 'X4026', phase: 'DVT', side: 'RHS', familyGroup: 'MB14"' }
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
    ]
  }
};

const FAKE_GAS_SCRIPT = `<script>
(function () {
  window.__FAKE_GAS__ = { delivered: false };
  window.__FAKE_WORKSPACE__ = ${JSON.stringify(LIVE_WORKSPACE)};
  let success = function () {};
  const run = new Proxy({}, {
    get(target, prop) {
      if (prop === 'withSuccessHandler') return function (fn) { success = fn; return run; };
      if (prop === 'withFailureHandler') return function () { return run; };
      return function () {
        if (prop === 'loadWorkspaceState') {
          setTimeout(function () { window.__FAKE_GAS__.delivered = true; success(window.__FAKE_WORKSPACE__); }, ${LOAD_DELAY_MS});
        } else {
          setTimeout(function () { success({}); }, 0);
        }
        return run;
      };
    }
  });
  window.google = { script: { run: run } };
})();
</script>`;

const PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  window.__FFM.errors.length = 0;
  window.__FFM.mount('App', {});
  for (let i = 0; i < 80 && !document.querySelector('header button[aria-controls="global-scope-controls"]'); i += 1) await sleep(50);
  await sleep(250);

  const scopeSelect = (name) => document.querySelector('select[aria-label="' + name + ' filter"]');
  const openScope = async () => {
    const toggle = [...document.querySelectorAll('header button[aria-controls="global-scope-controls"]')].find(
      (button) => button.getBoundingClientRect().width > 0
    );
    if (toggle && toggle.getAttribute('aria-expanded') === 'false') {
      toggle.click();
      await sleep(200);
    }
    for (let i = 0; i < 5 && !scopeSelect('Process'); i += 1) {
      const more = [...document.querySelectorAll('header button')].find((button) => /^more/i.test(button.textContent.trim()));
      if (more && more.getAttribute('aria-expanded') !== 'true') more.click();
      await sleep(200);
    }
  };
  const readScope = () => {
    const field = (name) => {
      const select = scopeSelect(name);
      return select
        ? { value: select.value, active: select.closest('div').className.includes('border-blue-300') }
        : { value: null, active: false };
    };
    const runs = (document.body.innerText || '').match(/(\\d+)\\s+(?:production\\s+)?runs?\\s+(?:in scope|scoped)/);
    return {
      family: field('Family'),
      model: field('Model'),
      phase: field('Phase'),
      side: field('Side'),
      process: field('Process'),
      runs: runs ? Number(runs[1]) : null
    };
  };

  await openScope();
  const before = readScope();
  const deliveredBeforeRead = window.__FAKE_GAS__.delivered;

  const deadline = Date.now() + 12000;
  while (!window.__FAKE_GAS__.delivered && Date.now() < deadline) await sleep(100);
  await sleep(1500);
  await openScope();
  const after = readScope();

  window.__FFM.unmount();
  return { before, deliveredBeforeRead, after, delivered: window.__FAKE_GAS__.delivered, errors: window.__FFM.errors.slice(0, 3) };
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

if (!findBrowser()) {
  console.log('SKIP scope validity timing: no Chrome or Edge found on this machine');
} else {
  let browser = null;
  let server = null;
  try {
    const harness = (await buildHarness(['App'])).replace('<body>', `<body>\n${FAKE_GAS_SCRIPT}`);
    server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(harness);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const BASE = `http://127.0.0.1:${server.address().port}/`;
    browser = await startBrowser(VIEWPORT);

    const probe = async (query) => {
      await browser.navigate(BASE + query);
      const result = await browser.evaluate(PROBE);
      if (result.errors?.length) throw new Error(`console errors: ${result.errors.join(' | ')}`);
      return result;
    };

    // 1) Live-only Model, Family, Side and Process.
    const liveOnly = await probe(
      `?view=overview&kpi=fpy&grain=run&model=X9999&family=${encodeURIComponent(LIVE_FAMILY)}&phase=MP&side=Single&process=${encodeURIComponent(LIVE_PROCESS)}`
    );
    test('before the Sheet data arrives, live-only link values are not dropped', () => {
      assert.equal(liveOnly.deliveredBeforeRead, false, 'the probe read after the Sheet data already arrived');
      for (const key of ['family', 'model', 'side', 'process']) {
        assert.equal(liveOnly.before[key].active, true, `the ${key} filter was reset to ALL before the Sheet data arrived`);
      }
      assert.equal(liveOnly.before.runs, 0, `the sample rows leaked through the live-only Model (${liveOnly.before.runs} runs)`);
    });
    test('after the Sheet data arrives, live-only link values stay', () => {
      assert.equal(liveOnly.delivered, true, 'the fake Sheet load never answered');
      const expected = { model: 'X9999', family: LIVE_FAMILY, phase: 'MP', side: 'Single', process: LIVE_PROCESS };
      for (const [key, value] of Object.entries(expected)) {
        assert.equal(liveOnly.after[key].value, value, `the ${key} filter became ${liveOnly.after[key].value}`);
      }
    });

    // 2) Live-only Phase: DVT exists only in the Sheet rows.
    const livePhase = await probe('?view=overview&kpi=fpy&grain=run&model=X4026&phase=DVT');
    test('the Phase filter waits for the Sheet data and keeps a live-only DVT phase', () => {
      assert.equal(livePhase.deliveredBeforeRead, false, 'the probe read after the Sheet data already arrived');
      assert.equal(livePhase.before.phase.active, true, 'the Phase filter was reset to ALL before the Sheet data arrived');
      assert.equal(livePhase.after.phase.value, 'DVT', `Phase became ${livePhase.after.phase.value} after the load`);
      assert.equal(livePhase.after.phase.active, true, 'the Phase filter lost its active state after the load');
    });

    // 3) Values unknown to both the sample rows and the Sheet: held during load, dropped after.
    const unknown = await probe('?view=overview&kpi=fpy&grain=run&model=NOPE&family=NOPE&phase=NOPE&side=NOPE&process=NOPE');
    test('unknown values stay during the Sheet load, then drop to ALL once it answers', () => {
      assert.equal(unknown.deliveredBeforeRead, false, 'the probe read after the Sheet data already arrived');
      for (const key of FILTERS) {
        assert.equal(unknown.before[key].active, true, `the unknown ${key} value was dropped before the Sheet data arrived`);
        assert.equal(unknown.after[key].value, 'ALL', `the unknown ${key} value stayed after the Sheet data arrived`);
        assert.equal(unknown.after[key].active, false, `the ${key} filter stayed active after an unknown value was dropped`);
      }
      assert.equal(unknown.before.runs, 0, `unknown scope showed ${unknown.before.runs} sample runs`);
      assert.ok(unknown.after.runs > 0, `scope ALL showed ${unknown.after.runs} runs after the load`);
    });
  } catch (error) {
    console.error(`FAIL scope validity timing: ${error.message}`);
    process.exitCode = 1;
  } finally {
    if (browser) browser.close();
    if (server) server.close();
  }
}
