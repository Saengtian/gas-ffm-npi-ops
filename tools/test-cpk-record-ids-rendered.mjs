/**
 * When the saved workspace still holds old Cpk readings that share one id, the
 * load gives each later copy its own id and saves the repaired list back once.
 * Then edit, delete and restore can find each reading.
 *
 * Runs the real App in headless Chromium with a fake google.script.run that
 * returns the old workspace. Fails loudly when no Chromium is installed., when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1200, height: 900 };

const PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  const base = {
    model: 'X4151',
    phase: 'EVT',
    side: 'RHS',
    config: 'ME11',
    specId: 'SPEC-TIR',
    stdDev: 0.001,
    sampleSize: 64
  };
  const spec = {
    id: 'SPEC-TIR',
    code: 'TIR_W',
    name: 'TIR width',
    unit: 'mm',
    model: 'X4151',
    station: 'Rotor Assembly',
    specType: 'two-sided',
    lsl: 0,
    nominal: 0.005,
    usl: 0.01,
    cpkTarget: 1.33,
    effectiveFrom: '2025-01-01',
    limitsProvisional: false
  };
  const data = {
    projects: [],
    tasks: [],
    gateRecords: {},
    productionRecords: [],
    masterProcesses: [],
    masterSpecs: [spec],
    cpkRecords: [
      Object.assign({}, base, { id: 'CPK-RAW-X4151-RHS-ME11-TIR', date: '2026-11-13', mean: 0.005, sourceFile: 'a.xlsx', uploadBatchId: 'B1' }),
      Object.assign({}, base, { id: 'CPK-RAW-X4151-RHS-ME11-TIR', date: '2026-12-01', mean: 0.006, sourceFile: 'b.xlsx', uploadBatchId: 'B2' })
    ],
    costProjects: [],
    customerFeedback: [],
    internalFaca: [],
    teamMembers: [],
    products: []
  };
  const saves = [];
  let success = null;
  let failure = null;
  const runner = {
    withSuccessHandler(fn) { success = fn; return runner; },
    withFailureHandler(fn) { failure = fn; return runner; },
    loadWorkspaceState() {
      const res = {
        initialized: true,
        userEmail: 'qa@minebea.co.th',
        isOwner: true,
        sheetUrl: '',
        revision: 7,
        lastSavedAt: '2026-12-01T00:00:00.000Z',
        lastSavedBy: 'qa@minebea.co.th',
        data: data
      };
      setTimeout(() => success && success(res), 0);
    },
    reconcileSignOffLedger() {
      setTimeout(() => success && success({ appended: 0, uncommittedCount: 0 }), 0);
    },
    saveWorkspaceState(json, summary, revision, refreshMirrors, attemptId) {
      saves.push({ json: json, summary: summary, revision: revision });
      setTimeout(() => success && success({
        ok: true,
        revision: (Number(revision) || 0) + 1,
        lastSavedAt: '2026-12-24T12:00:00.000Z',
        lastSavedBy: 'qa@minebea.co.th',
        userEmail: 'qa@minebea.co.th'
      }), 0);
    }
  };
  window.google = { script: { run: runner } };
  FFM.mount('App', {});
  await sleep(4200);
  const stored = saves.length ? JSON.parse(saves[0].json) : null;
  return {
    saves: saves.map(function (save) { return { summary: save.summary, revision: save.revision }; }),
    cpkRecords: stored ? stored.cpkRecords : null,
    errors: FFM.errors.slice(0, 3),
    failure: failure ? String(failure) : ''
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

const browser = await startBrowser(VIEWPORT).catch((error) => {
  console.error(`FAIL rendered Cpk record ids: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered Cpk record ids: no Chrome or Edge found on this machine');
  } else {
    const harness = await buildHarness(['App']);
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(harness);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      await browser.navigate(`http://127.0.0.1:${server.address().port}/`);
      const measured = await browser.evaluate(PROBE);
      if (measured?.errors?.length) throw new Error(`console errors: ${measured.errors.join(' | ')}`);

      test('an old workspace with a duplicate Cpk id saves unique ids back once', () => {
        assert.equal(measured.cpkRecords?.length, 2, `the saved list had ${measured.cpkRecords?.length} readings`);
        assert.deepEqual(
          measured.cpkRecords.map((record) => record.id),
          ['CPK-RAW-X4151-RHS-ME11-TIR', 'CPK-RAW-X4151-RHS-ME11-TIR-2026-12-01']
        );
        assert.equal(measured.saves.length, 1, `the load triggered ${measured.saves.length} saves`);
      });

      test('the save summary says the old readings got unique ids', () => {
        assert.match(measured.saves[0]?.summary || '', /1 old Cpk reading\(s\) unique IDs/);
        assert.match(measured.saves[0]?.summary || '', /Saved|Auto-sync|Google Sheet|unique IDs/i);
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered Cpk record ids: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
