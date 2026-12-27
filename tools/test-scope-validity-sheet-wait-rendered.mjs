/**
 * Guard for the Sheet-build loading state and scope validity timing.
 *
 * In the Apps Script build the app must not show the built-in sample rows
 * while the Sheet workspace loads. The loading screen hides the shell (no
 * sample numbers to read, no controls to press). Once the Sheet data arrives,
 * the validity checks must run against that live data:
 *
 *  - link values that exist only in the Sheet stay active;
 *  - unknown values drop to ALL.
 *
 * The test mounts the App from the dialog harness with a fake
 * google.script.run that answers loadWorkspaceState after a delay. It fails
 * when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1440, height: 1000 };
const LOAD_DELAY_MS = 3500;
const LIVE_FAMILY = 'MB77"';
const LIVE_PROCESS = '1. Preparation & IQC';
const FILTERS = ['family', 'model', 'phase', 'side', 'process'];
const LOADING_TITLE = 'Loading workspace from Google Sheets';

// The Sheet workspace the fake server returns. It has no settings slice, so
// the scope link values survive only if the validity effect waits for the load.
// Its scope values are absent from the sample rows: X9999 (family MB77", side
// Single, process 1) and DVT for the active NPI model X4026.
const LIVE_WORKSPACE = {
  initialized: true,
  revision: 1,
  isOwner: true,
  data: {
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
  await sleep(400);

  const loading = {
    delivered: window.__FAKE_GAS__.delivered,
    text: document.body.innerText || '',
    shellShown: Boolean(document.querySelector('aside') || document.querySelector('main')),
    controls: document.querySelectorAll('button, select, input, a').length
  };

  const scopeSelect = (name) => document.querySelector('select[aria-label="' + name + ' filter"]');
  const openScope = async () => {
    const toggle = [...document.querySelectorAll('header button[aria-controls="global-scope-controls"]')].find(
      (button) => button.getBoundingClientRect().width > 0
    );
    if (toggle && toggle.getAttribute('aria-expanded') === 'false') {
      toggle.click();
      await sleep(200);
    }
    for (let i = 0; i < 10 && !scopeSelect('Process'); i += 1) {
      const more = [...document.querySelectorAll('header button')].find((button) => /^more/i.test(button.textContent.trim()));
      if (more && more.getAttribute('aria-expanded') !== 'true') more.click();
      await sleep(200);
    }
  };

  const deadline = Date.now() + 12000;
  while (!window.__FAKE_GAS__.delivered && Date.now() < deadline) await sleep(100);
  await sleep(1500);
  await openScope();
  const shellShown = Boolean(document.querySelector('aside') && document.querySelector('main'));
  const afterText = document.body.innerText || '';
  const field = (name) => {
    const select = scopeSelect(name);
    return select
      ? { value: select.value, active: select.closest('div').className.includes('border-blue-300') }
      : { value: null, active: false };
  };
  const after = {
    family: field('Family'),
    model: field('Model'),
    phase: field('Phase'),
    side: field('Side'),
    process: field('Process'),
    shellShown,
    loadingShown: afterText.includes(${JSON.stringify(LOADING_TITLE)})
  };

  window.__FFM.unmount();
  return { loading, after, delivered: window.__FAKE_GAS__.delivered, errors: window.__FFM.errors.slice(0, 3) };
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

function assertLoadingGate(loading, label) {
  assert.equal(loading.delivered, false, `${label}: the probe read after the Sheet data already arrived`);
  assert.match(loading.text, new RegExp(LOADING_TITLE), `${label}: the Sheet loading screen is missing`);
  assert.equal(loading.shellShown, false, `${label}: the app shell (sample rows) is visible while the Sheet loads`);
  assert.equal(loading.controls, 0, `${label}: ${loading.controls} controls are clickable while the Sheet loads`);
  for (const sample of ['X3082', 'X4151', 'Program Overview']) {
    assert.ok(!loading.text.includes(sample), `${label}: sample text "${sample}" is visible while the Sheet loads`);
  }
}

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
    test('the loading screen hides the sample rows before the Sheet data arrives', () => {
      assertLoadingGate(liveOnly.loading, 'live-only');
    });
    test('after the Sheet data arrives, the shell shows and live-only link values stay', () => {
      assert.equal(liveOnly.delivered, true, 'the fake Sheet load never answered');
      assert.equal(liveOnly.after.shellShown, true, 'the app shell stayed hidden after the Sheet data arrived');
      assert.equal(liveOnly.after.loadingShown, false, 'the loading screen stayed after the Sheet data arrived');
      const expected = { model: 'X9999', family: LIVE_FAMILY, phase: 'MP', side: 'Single', process: LIVE_PROCESS };
      for (const [key, value] of Object.entries(expected)) {
        assert.equal(liveOnly.after[key].value, value, `the ${key} filter became ${liveOnly.after[key].value}`);
      }
    });

    // 2) Live-only Phase: DVT exists only in the Sheet rows.
    const livePhase = await probe('?view=overview&kpi=fpy&grain=run&model=X4026&phase=DVT');
    test('the Phase filter waits for the Sheet data and keeps a live-only DVT phase', () => {
      assertLoadingGate(livePhase.loading, 'phase');
      assert.equal(livePhase.delivered, true, 'the fake Sheet load never answered');
      assert.equal(livePhase.after.phase.value, 'DVT', `Phase became ${livePhase.after.phase.value} after the load`);
      assert.equal(livePhase.after.phase.active, true, 'the Phase filter lost its active state after the load');
    });

    // 3) Values unknown to both the sample rows and the Sheet: held during load, dropped after.
    const unknown = await probe('?view=overview&kpi=fpy&grain=run&model=NOPE&family=NOPE&phase=NOPE&side=NOPE&process=NOPE');
    test('unknown values drop to ALL only after the Sheet data arrives', () => {
      assertLoadingGate(unknown.loading, 'unknown');
      assert.equal(unknown.delivered, true, 'the fake Sheet load never answered');
      for (const key of FILTERS) {
        assert.equal(unknown.after[key].value, 'ALL', `the unknown ${key} value stayed after the Sheet data arrived`);
        assert.equal(unknown.after[key].active, false, `the ${key} filter stayed active after an unknown value was dropped`);
      }
    });
  } catch (error) {
    console.error(`FAIL scope validity timing: ${error.message}`);
    process.exitCode = 1;
  } finally {
    if (browser) browser.close();
    if (server) server.close();
  }
