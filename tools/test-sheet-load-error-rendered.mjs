/**
 * Rendered check for the Sheet load error screen.
 *
 * When loadWorkspaceState fails in the Apps Script build, the app must show the
 * error and a Retry button, and must not show the built-in sample rows. Retry
 * must call loadWorkspaceState again and show the live workspace when it works.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1440, height: 1000 };
const ERROR_MESSAGE = 'Simulated Sheet outage';
const ERROR_TITLE = 'Could not load the Sheet data.';
const LOADING_TITLE = 'Loading workspace from Google Sheets';
const LIVE_MODEL = 'X9999';

const LIVE_WORKSPACE = {
  initialized: true,
  revision: 1,
  isOwner: true,
  data: {
    projects: [{ id: 'PRJ-LIVE-1', model: LIVE_MODEL, phase: 'MP', side: 'Single', familyGroup: 'MB77"' }],
    productionRecords: [
      {
        id: 'REC-LIVE-1',
        model: LIVE_MODEL,
        familyGroup: 'MB77"',
        phase: 'MP',
        station: 'Fan Assembly',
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
  window.__FAKE_GAS__ = { attempts: 0 };
  window.__FAKE_WORKSPACE__ = ${JSON.stringify(LIVE_WORKSPACE)};
  let success = function () {};
  let failure = function () {};
  const run = new Proxy({}, {
    get(target, prop) {
      if (prop === 'withSuccessHandler') return function (fn) { success = fn; return run; };
      if (prop === 'withFailureHandler') return function (fn) { failure = fn; return run; };
      return function () {
        if (prop === 'loadWorkspaceState') {
          window.__FAKE_GAS__.attempts += 1;
          const attempt = window.__FAKE_GAS__.attempts;
          setTimeout(function () {
            if (attempt === 1) failure(new Error(${JSON.stringify(ERROR_MESSAGE)}));
            else success(window.__FAKE_WORKSPACE__);
          }, attempt === 1 ? 200 : 800);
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
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  FFM.mount('App', {});

  const text = () => document.body.innerText || '';
  const shellShown = () => Boolean(document.querySelector('aside') || document.querySelector('main'));
  const retryButton = () => [...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Retry');

  for (let i = 0; i < 80 && !text().includes(${JSON.stringify(ERROR_TITLE)}); i += 1) await sleep(100);
  const error = {
    attempts: window.__FAKE_GAS__.attempts,
    body: text(),
    shellShown: shellShown(),
    hasRetry: Boolean(retryButton())
  };

  const retry = retryButton();
  if (retry) retry.click();
  await sleep(150);
  const retrying = {
    attempts: window.__FAKE_GAS__.attempts,
    body: text(),
    shellShown: shellShown()
  };

  for (let i = 0; i < 80 && !shellShown(); i += 1) await sleep(100);
  await sleep(500);

  const scopeSelect = (name) => document.querySelector('select[aria-label="' + name + ' filter"]');
  const toggle = [...document.querySelectorAll('header button[aria-controls="global-scope-controls"]')].find(
    (button) => button.getBoundingClientRect().width > 0
  );
  if (toggle && toggle.getAttribute('aria-expanded') === 'false') {
    toggle.click();
    await sleep(200);
  }
  for (let i = 0; i < 10 && !scopeSelect('Model'); i += 1) {
    const more = [...document.querySelectorAll('header button')].find((button) => /^more/i.test(button.textContent.trim()));
    if (more && more.getAttribute('aria-expanded') !== 'true') more.click();
    await sleep(200);
  }
  const after = {
    attempts: window.__FAKE_GAS__.attempts,
    body: text(),
    shellShown: shellShown(),
    model: scopeSelect('Model') ? scopeSelect('Model').value : null
  };

  FFM.unmount();
  return { error, retrying, after, consoleErrors: FFM.errors.slice(0, 3) };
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

let browser = null;
let server = null;
try {
  const harness = (await buildHarness(['App'])).replace('<body>', `<body>\n${FAKE_GAS_SCRIPT}`);
  server = createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(harness);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  browser = await startBrowser(VIEWPORT);
  await browser.navigate(`http://127.0.0.1:${server.address().port}/?view=overview&kpi=fpy&grain=run&model=${LIVE_MODEL}`);
  const result = await browser.evaluate(PROBE);
  if (result.consoleErrors?.length) throw new Error(`console errors: ${result.consoleErrors.join(' | ')}`);

  test('a failed Sheet load shows the error and Retry, with no sample rows', () => {
    assert.equal(result.error.attempts, 1, `loadWorkspaceState ran ${result.error.attempts} times before the error`);
    assert.ok(result.error.body.includes(ERROR_TITLE), `the error title is missing:\n${result.error.body}`);
    assert.ok(result.error.body.includes(ERROR_MESSAGE), `the error message is missing:\n${result.error.body}`);
    assert.equal(result.error.hasRetry, true, 'the Retry button is missing');
    assert.equal(result.error.shellShown, false, 'the app shell is visible behind the load error');
    for (const sample of ['X3082', 'X4151', 'Program Overview']) {
      assert.ok(!result.error.body.includes(sample), `sample text "${sample}" is visible on the load error screen`);
    }
  });

  test('Retry shows the loading screen without sample rows, then the live workspace', () => {
    assert.equal(result.retrying.attempts, 2, `Retry did not call loadWorkspaceState again (attempts: ${result.retrying.attempts})`);
    assert.ok(result.retrying.body.includes(LOADING_TITLE), `Retry did not show the loading screen:\n${result.retrying.body}`);
    assert.equal(result.retrying.shellShown, false, 'the app shell is visible while Retry loads');
    for (const sample of ['X3082', 'X4151', 'Program Overview']) {
      assert.ok(!result.retrying.body.includes(sample), `sample text "${sample}" is visible while Retry loads`);
    }
    assert.equal(result.after.attempts, 2, 'the live load did not finish');
    assert.equal(result.after.shellShown, true, 'the app shell did not show after Retry succeeded');
    assert.ok(!result.after.body.includes(ERROR_TITLE), 'the error screen stayed after Retry succeeded');
    assert.ok(!result.after.body.includes(LOADING_TITLE), 'the loading screen stayed after Retry succeeded');
    assert.equal(result.after.model, LIVE_MODEL, `the live model was not applied after Retry (${result.after.model})`);
  });
} catch (error) {
  console.error(`FAIL sheet load error screen: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
  if (server) server.close();
}
