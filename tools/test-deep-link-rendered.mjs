/**
 * Companion to test-deep-link-hash.mjs, which drives the fragment helpers.
 *
 * That test cannot see the page: App and the Cpk view could stop reading
 * DEEP_LINK, or stop writing the fragment back, and every helper check would
 * still pass. This one loads the real App and the real CpkMasterSpecsView in
 * headless Chromium from a URL that already carries a scope + Cpk fragment,
 * mounts them as a page load does, and asks the rendered screen what happened:
 * did the shell come up on the scope, view and Cpk sub-tab the link named (the
 * scope being every filter the link can carry: portfolio, family, phase, side
 * and the period date), did the Cpk view open on its family and capability
 * band, and did the page write the effective fragment back?
 *
 * Mounting and measuring happen in one page evaluation, as the dialog fit check
 * does: the harness bundle reads DEEP_LINK when the page loads, which is the
 * same path a copied URL takes.
 *
 * The Cpk band needs readings to survive — a focus on a band the matrix has
 * nothing in is deliberately released — so the Cpk cases are mounted with one
 * spec and one green reading instead of the empty seed workspace.
 *
 * Skipped, loudly, when no Chromium is installed (as the dialog fit check is).
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let checks = 0;
function check(label, fn) {
  fn();
  checks += 1;
  console.log(`PASS ${label}`);
}

/** The fragment as an object, so key order and encoding do not matter. */
const fragmentOf = (hash) =>
  Object.fromEntries(new URLSearchParams(String(hash || '').replace(/^#/, '')));

/** Deterministic near-normal readings around 10, as the Cpk fixture tests use. */
function normalish(seed, n) {
  const out = [];
  let s = seed;
  for (let i = 0; i < n; i += 1) {
    s = (s * 9301 + 49297) % 233280;
    out.push(10 + (s / 233280 - 0.5) * 0.4);
  }
  return out;
}

const readings = normalish(11, 40);
const SPEC = {
  id: 'SPEC-DEEPLINK',
  code: 'DL01',
  name: 'Deep-link CTQ',
  station: 'Fan Assembly',
  unit: 'mm',
  specType: 'two-sided',
  lsl: 8,
  nominal: 10,
  usl: 12,
  cpkTarget: 1.33,
  metrology: 'Laser TIR Gauge',
  docRef: 'SPC-DL-01',
  samplingPlan: '100% Inline',
  ctq: true
};
const RECORD = {
  id: 'CPK-DEEPLINK',
  model: 'X4151', // MB14" family
  familyGroup: 'MB14"',
  phase: 'EVT',
  config: '',
  side: 'RHS',
  specId: SPEC.id,
  date: '2026-02-10',
  mean: 10,
  stdDev: 0.1,
  sampleSize: readings.length,
  rawValues: readings
};
// The props the Cpk view's signature destructures: real data, no-op callbacks.
const CPK_PROPS = {
  masterSpecs: [SPEC],
  cpkRecords: [RECORD],
  uploadHistory: [],
  lastUploadBatch: null,
  onOpenCpkChart: null,
  onOpenCpkImport: null,
  onGenerateFfmSpecs: null,
  onImportMasterSpecs: null,
  onOpenNewSpec: null,
  onEditSpec: null,
  onDeleteSpec: null
};

/**
 * Mount the component a page mounts and report what the screen shows once the
 * first render and its effects have settled. Runs inside the page.
 */
const measure = (name, props) => `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  const byTitle = (title) =>
    [...document.querySelectorAll('button')].find((button) => (button.getAttribute('title') || '') === title) || null;
  const out = { hash: null, errors: [] };
  FFM.mount(${JSON.stringify(name)}, ${JSON.stringify(props)});
  await sleep(700);
  out.hash = window.location.hash;
  out.errors = FFM.errors.slice(0, 2);
  ${
    name === 'App'
      ? `let scope = document.getElementById('global-scope-filters');
  // One collapsible scope row: the phone summary and the desktop Scope button
  // flip the same gate, so open it through whichever one this width shows.
  const toggle = [...document.querySelectorAll('button[aria-controls="global-scope-controls"]')].find(
    (button) => button.offsetParent !== null
  );
  if (toggle && !scope) {
    toggle.click();
    await sleep(250);
    scope = document.getElementById('global-scope-filters');
  }
  out.portfolio = scope
    ? [...scope.querySelectorAll('[aria-pressed="true"]')]
        .map((button) => button.textContent.trim())
        .filter((text) => ['All', 'NPI', 'MP'].includes(text))
    : [];
  out.cpkSpecsTable = Boolean(byTitle('Edit Master Specification'));
  out.cpkMatrix = [...document.querySelectorAll('h2')].some((heading) =>
    heading.textContent.includes('Process Capability (Cpk) Matrix')
  );`
      : `const green = byTitle('Highlight only the Capable cells in the Cpk matrix');
  const family = document.querySelector('select[aria-label="Filter Cpk matrix by product family"]');
  out.family = family ? family.value : null;
  out.greenPressed = green ? green.getAttribute('aria-pressed') : null;
  out.greenDisabled = green ? green.disabled : null;
  out.focusChip = Boolean(byTitle('Stop highlighting and show every cell at full strength'));
  out.cpkMatrix = [...document.querySelectorAll('h2')].some((heading) =>
    heading.textContent.includes('Process Capability (Cpk) Matrix')
  );`
  }
  return out;
})()`;

const harness = await buildHarness(['App', 'CpkMasterSpecsView']);
const server = createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(harness);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await startBrowser({ width: 1280, height: 900 }).catch((error) => {
  console.error(`FAIL rendered deep links: ${error.message}`);
  process.exitCode = 1;
  return null;
});

/** A full page load from a URL that already carries the fragment. */
async function loadCase(name, fragment) {
  await browser.navigate(`${base}?case=${name}${fragment ? `#${fragment}` : ''}`);
  await sleep(150);
}

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered deep links: no Chrome or Edge found on this machine');
  } else {
    // --- the shell: a copied scope + Cpk sub-tab link ----------------------
    // `process=ALL` rides along as an explicit default: a page that never writes
    // the fragment back would leave it on the link.
    await loadCase(
      'shell',
      'view=cpk&portfolio=MP&cpkTab=specs&family=MB14%22&phase=EVT&side=RHS&from=2026-01-05&model=X4151&process=ALL'
    );
    const shell = await browser.evaluate(measure('App', {}));

    check('a copied link opens the shell on the scope and view it names', () => {
      assert.deepEqual(shell.portfolio, ['MP'], `the portfolio buttons do not show the link’s scope (${shell.errors.join(' | ')})`);
      assert.equal(shell.cpkSpecsTable, true, 'the Cpk sub-tab from the link is not on screen');
      assert.equal(shell.cpkMatrix, false, 'the Cpk matrix is on screen, so the link’s sub-tab was ignored');
    });

    check('the shell writes the effective fragment back, defaults omitted', () => {
      // Every scope filter the link named must still be there: a page that
      // stopped initialising family, phase, side or from would write the default
      // instead, and the key would disappear from this fragment.
      assert.deepEqual(fragmentOf(shell.hash), {
        view: 'cpk',
        portfolio: 'MP',
        cpkTab: 'specs',
        family: 'MB14"',
        phase: 'EVT',
        side: 'RHS',
        from: '2026-01-05'
      });
    });

    // The link names X4151, which the MP portfolio does not offer: the Model
    // filter validates itself against the options the scope can reach, so a code
    // with nothing behind it falls back to All and the writer drops the key. The
    // other scope filters are carried verbatim because none of them re-validate.
    check('a model the offered catalog does not list is dropped, not echoed', () => {
      assert.equal(
        fragmentOf(shell.hash).model,
        undefined,
        'the Model filter kept a code the MP catalog does not offer, so the scope and the link claim a model with nothing behind it'
      );
    });

    // --- the Cpk view: family filter + focused band ----------------------
    // The matrix sub-tab is the default, so the writer drops `cpkTab` from the
    // copied link instead of echoing it: a page that never wrote the fragment
    // back would leave the key on the URL.
    await loadCase('cpk', 'cpkTab=transposed&cpkFamily=MB14%22&cpkBand=green');
    const cpk = await browser.evaluate(measure('CpkMasterSpecsView', CPK_PROPS));

    check('a Cpk link opens on its family and capability band', () => {
      assert.equal(cpk.cpkMatrix, true, `the Cpk matrix from the link is not on screen (${cpk.errors.join(' | ')})`);
      assert.equal(cpk.family, 'MB14"', 'the Cpk family filter does not show the link’s family');
      assert.equal(cpk.greenPressed, 'true', 'the link’s capability band is not the focused one');
      assert.equal(cpk.greenDisabled, false, 'the focused band card is disabled');
      assert.equal(cpk.focusChip, true, 'the focused band has no visible control, so it was dropped');
    });

    check('the Cpk view writes the effective fragment back, defaults omitted', () => {
      assert.deepEqual(fragmentOf(cpk.hash), {
        cpkFamily: 'MB14"',
        cpkBand: 'green'
      });
    });

    // --- a stale Cpk link: the matrix still opens, the dead keys drop -----
    await loadCase('stale', 'cpkTab=matrix&cpkFamily=MB14%22&cpkBand=purple');
    const stale = await browser.evaluate(measure('CpkMasterSpecsView', CPK_PROPS));

    check('a stale Cpk link opens the matrix without a dead focus', () => {
      assert.equal(stale.cpkMatrix, true, `the Cpk matrix did not open (${stale.errors.join(' | ')})`);
      assert.equal(stale.family, 'MB14"', 'the Cpk family filter does not show the link’s family');
      assert.equal(stale.greenPressed, 'false', 'an unknown band still focuses a summary card');
      assert.equal(stale.focusChip, false, 'an unknown band still holds a focus');
    });

    check('the dead keys are dropped, the valid family kept', () => {
      assert.deepEqual(fragmentOf(stale.hash), { cpkFamily: 'MB14"' });
    });
  }
} catch (error) {
  console.error(`FAIL rendered deep links: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
  server.close();
}

if (process.exitCode) {
  console.log(`\n${checks} check(s) passed before the failure`);
} else if (checks > 0) {
  console.log(`\n${checks} checks passed`);
}
