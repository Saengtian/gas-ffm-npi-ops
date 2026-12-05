/**
 * Loads the demo fixture generator out of the app sources, so the tests render the
 * same workspace the local preview shows instead of their own hand-written rows.
 *
 * The generator lives in Part1_Data.html because that is where every seed lives;
 * it is compiled with the same esbuild transform the other source tests use.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const EXPORTS = [
  'buildDemoWorkspace',
  'buildDemoProductionRecords',
  'buildDemoCpkRecords',
  'buildDemoGateHistory',
  'applyDemoGateHistory',
  'buildDemoCostProjects',
  'demoVariantSeeds',
  'demoRandom',
  'gateApprovalIso',
  'computeProductionMetrics',
  'costTimelineWindow',
  'costTimelinePct',
  'costTimelineMonths',
  'costTimelineDayOffset',
  'buildCostTimelineRows',
  'costStageOf',
  'sanitizeCostStageDueDates',
  'COST_SAVING_STAGES'
];

export async function loadDemoFixtures() {
  const esbuild = await import('esbuild');
  const source = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8');
  const body = source.match(/<script[^>]*>([\s\S]*)<\/script>/)[1];
  const { code } = esbuild.transformSync(body, { loader: 'jsx', format: 'cjs', target: 'es2019' });
  const moduleObj = { exports: {} };
  new Function(
    'module',
    'exports',
    `${code}\nObject.assign(module.exports, { ${EXPORTS.map(
      (name) => `${name}: typeof ${name} !== 'undefined' ? ${name} : undefined`
    ).join(', ')} });`
  )(moduleObj, moduleObj.exports);
  return moduleObj.exports;
}
