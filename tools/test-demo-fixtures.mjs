/**
 * The demo fixture generator must give the preview and the rendered tests real
 * history: several runs per variant, a Pareto with modes at different totals, Cpk
 * readings on different dates, and gate approvals the seeds never carried.
 *
 * A generator that quietly returned one run per variant would still let every
 * chart render — it would just show a single point again — so the shape is
 * asserted here rather than left to the rendered tests.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDemoFixtures } from './lib/demo-fixtures.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TODAY = '2026-12-04';

const {
  buildDemoWorkspace,
  buildDemoProductionRecords,
  buildDemoCpkRecords,
  buildDemoGateHistory,
  applyDemoGateHistory,
  gateApprovalIso,
  computeProductionMetrics
} = await loadDemoFixtures();

for (const [name, fn] of Object.entries({
  buildDemoWorkspace,
  buildDemoProductionRecords,
  buildDemoCpkRecords,
  buildDemoGateHistory,
  applyDemoGateHistory,
  gateApprovalIso,
  computeProductionMetrics
})) {
  assert.equal(typeof fn, 'function', `${name} is missing from Part1_Data.html`);
}

const workspace = buildDemoWorkspace({ runsPerVariant: 4, readingsPerSpec: 3, seed: 11, today: TODAY });

let checks = 0;
function check(label, fn) {
  try {
    fn();
    checks += 1;
    console.log(`PASS ${label}`);
  } catch (error) {
    console.error(`FAIL ${label}: ${error.message}`);
    process.exitCode = 1;
  }
}

const variantKey = (record) => `${record.model} · ${record.config} ${record.side}`;
const byVariant = new Map();
workspace.productionRecords.forEach((record) => {
  const key = variantKey(record);
  byVariant.set(key, (byVariant.get(key) || []).concat([record]));
});

check('every variant carries several dated runs', () => {
  assert.ok(byVariant.size >= 3, `only ${byVariant.size} variants were generated`);
  for (const [key, runs] of byVariant.entries()) {
    assert.equal(runs.length, 4, `${key} has ${runs.length} runs, not 4`);
    const dates = new Set(runs.map((run) => run.date));
    assert.equal(dates.size, runs.length, `${key} reuses a date across runs`);
    const sorted = runs.map((run) => run.date).sort();
    assert.ok(sorted[0] < sorted[sorted.length - 1], `${key} has no date spread`);
  }
});

check('the FPY trend moves instead of drawing one flat point per variant', () => {
  const values = workspace.productionRecords.map((record) => computeProductionMetrics(record).fpy);
  const spread = Math.max(...values) - Math.min(...values);
  assert.ok(spread > 2, `FPY only varies by ${spread.toFixed(2)} points across the demo`);
  assert.ok(new Set(values.map((value) => value.toFixed(1))).size >= 6, 'the runs repeat the same FPY values');
});

check('the Pareto panels see several modes at different totals', () => {
  const totals = new Map();
  workspace.productionRecords.forEach((record) => {
    (record.defectItems || []).forEach((item) => {
      totals.set(item.mode, (totals.get(item.mode) || 0) + item.falloutQty);
    });
  });
  assert.ok(totals.size >= 4, `only ${totals.size} defect modes were generated`);
  const values = [...totals.values()];
  assert.ok(new Set(values).size >= 4, 'the defect modes all carry the same total');
  assert.ok(Math.max(...values) > Math.min(...values) * 2, 'no mode dominates the Pareto');
});

check('a scoped variant reads differently from the whole scope', () => {
  const scoped = workspace.productionRecords.filter((record) => variantKey(record) === [...byVariant.keys()][0]);
  const scopedFpy =
    scoped.reduce((sum, record) => sum + computeProductionMetrics(record).fpy, 0) / scoped.length;
  const allFpy =
    workspace.productionRecords.reduce((sum, record) => sum + computeProductionMetrics(record).fpy, 0) /
    workspace.productionRecords.length;
  assert.ok(Math.abs(scopedFpy - allFpy) > 0.05, 'the scoped and whole-scope averages are the same number');
});

check('the Cpk history has several dated readings per spec', () => {
  assert.ok(workspace.cpkRecords.length >= 8, `only ${workspace.cpkRecords.length} Cpk readings were generated`);
  const bySpec = new Map();
  workspace.cpkRecords.forEach((record) => bySpec.set(record.specId, (bySpec.get(record.specId) || []).concat([record])));
  assert.ok(bySpec.size >= 4, `only ${bySpec.size} specs carry readings`);
  let specsWithMovement = 0;
  for (const [specId, readings] of bySpec.entries()) {
    assert.ok(readings.length >= 3, `${specId} has ${readings.length} readings, not 3`);
    assert.equal(new Set(readings.map((reading) => reading.date)).size, readings.length, `${specId} reuses a date`);
    const labels = new Set(readings.map((reading) => `${reading.mean}/${reading.stdDev}`));
    if (labels.size > 1) specsWithMovement += 1;
    readings.forEach((reading) => {
      assert.ok(Array.isArray(reading.rawValues) && reading.rawValues.length === reading.sampleSize, `${reading.id} has no raw values`);
      assert.ok(reading.stdDev > 0, `${reading.id} has no spread`);
    });
  }
  assert.ok(specsWithMovement >= 3, `only ${specsWithMovement} specs move between readings`);
});

check('the gate history signs gates the seeds leave open, with dated approvers', () => {
  const patches = buildDemoGateHistory({ seed: 11, today: TODAY });
  assert.ok(patches.length >= 8, `only ${patches.length} gate patches were generated`);
  const records = workspace.gateRecords;
  const dated = patches.filter((patch) => {
    const gate = records[patch.projectId] && records[patch.projectId][patch.lineKey];
    const dossier = gate ? gate[patch.gateId] : null;
    if (!dossier || dossier.status !== 'Approved') return false;
    return gateApprovalIso(records, patch.projectId, `${patch.lineKey}`, patch.gateId, TODAY) === patch.approvedAt;
  });
  assert.equal(dated.length, patches.length, `${patches.length - dated.length} patched gates lost their approval date`);
  const lines = new Set(patches.map((patch) => `${patch.projectId}::${patch.lineKey}`));
  assert.ok(lines.size >= 3, `the gate history covers only ${lines.size} lines`);
});

check('the MIH gate carries the same dated sign-off the ledger shows', () => {
  const patches = buildDemoGateHistory({ seed: 11, today: TODAY }).filter((patch) => patch.gateId === 'mih');
  assert.ok(patches.length >= 1, 'no demo line signs the MIH gate');
  patches.forEach((patch) => {
    const iso = gateApprovalIso(workspace.gateRecords, patch.projectId, patch.lineKey, 'mih', TODAY);
    assert.equal(iso, patch.approvedAt, `${patch.projectId}/${patch.lineKey} MIH date was ${iso}`);
  });
});

check('the generator is deterministic per seed and varies with another seed', () => {
  const again = buildDemoWorkspace({ runsPerVariant: 4, readingsPerSpec: 3, seed: 11, today: TODAY });
  assert.equal(JSON.stringify(again.productionRecords), JSON.stringify(workspace.productionRecords), 'the same seed produced different runs');
  assert.equal(JSON.stringify(again.cpkRecords), JSON.stringify(workspace.cpkRecords), 'the same seed produced different Cpk readings');
  const other = buildDemoProductionRecords({ runsPerVariant: 4, seed: 99, today: TODAY });
  assert.notEqual(JSON.stringify(other), JSON.stringify(workspace.productionRecords), 'a different seed produced identical runs');
});

check('the preview opts into the demo workspace and the bundle reads the flag', () => {
  const preview = readFileSync(join(ROOT, 'build_local_preview.py'), 'utf8');
  assert.match(preview, /__FFM_DEMO__\s*=/, 'build_local_preview.py does not set __FFM_DEMO__');
  const localPreview = readFileSync(join(ROOT, 'LocalPreview.html'), 'utf8');
  assert.match(localPreview, /__FFM_DEMO__/, 'LocalPreview.html carries no demo flag');
  // The flag must sit after the config object closes. Writing it into the middle of
  // that literal produced a SyntaxError that blanked the preview while every
  // string assertion still passed.
  const configClose = localPreview.indexOf("userEmail: 'local-preview@minebea.co.th'");
  const demoAt = localPreview.indexOf('window.__FFM_DEMO__');
  assert.ok(configClose > 0, 'the preview lost its GAS config block');
  assert.ok(demoAt > configClose, 'the demo flag is written before the config object closes');
  const between = localPreview
    .slice(configClose, demoAt)
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n')
    .trimEnd();
  assert.match(between, /\};$/, 'the demo flag does not follow the closed config object');
  const bundle = readFileSync(join(ROOT, 'Bundle.html'), 'utf8');
  assert.match(bundle, /__FFM_DEMO__/, 'Bundle.html never reads __FFM_DEMO__');
  const preview2 = readFileSync(join(ROOT, 'build_local_preview.py'), 'utf8');
  assert.equal(/runsPerVariant/.test(preview2), true, 'the preview flag carries no run count');
});

console.log('');
console.log(`${checks} checks passed.`);
