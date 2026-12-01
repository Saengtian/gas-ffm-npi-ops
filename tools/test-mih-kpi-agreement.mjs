/**
 * The "Shipment to MIH Achieved" KPI must score a line exactly the way the build
 * matrix's MIH Status column does. It used to read the G8 sign-off date, which is
 * paperwork, not evidence that the material shipped; these tests pin the shipment
 * rule (ETD vs FATP MIH, Actual Ship vs the shipment requirement) and the roll-up
 * built on it, including the Gantt's own ETD override.
 */
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ESBUILD_LOCAL = join(ROOT, 'node_modules', 'esbuild', 'lib', 'main.js');
const ESBUILD_FALLBACK = 'D:/@DEV Projects/GAS_FFMEC_FB/node_modules/esbuild/lib/main.js';
const esbuildPath = existsSync(ESBUILD_LOCAL) ? ESBUILD_LOCAL : ESBUILD_FALLBACK;
const esbuild = await import(pathToFileURL(esbuildPath).href);

const scriptBody = (file) => {
  const source = readFileSync(join(ROOT, file), 'utf8');
  return source.match(/<script[^>]*>([\s\S]*)<\/script>/)[1];
};

const { code } = esbuild.transformSync(scriptBody('Part1_Data.html'), {
  loader: 'jsx',
  format: 'cjs',
  target: 'es2019'
});
const moduleObj = { exports: {} };
new Function(
  'module',
  'exports',
  code +
    '\nObject.assign(module.exports, {' +
    'MIH_SHIPMENT_STATUS: typeof MIH_SHIPMENT_STATUS !== "undefined" ? MIH_SHIPMENT_STATUS : undefined,' +
    'mihShipmentStatus: typeof mihShipmentStatus !== "undefined" ? mihShipmentStatus : undefined,' +
    'mihShipmentKpiLines: typeof mihShipmentKpiLines !== "undefined" ? mihShipmentKpiLines : undefined,' +
    'summarizeMihAchievement: typeof summarizeMihAchievement !== "undefined" ? summarizeMihAchievement : undefined' +
    '});'
)(moduleObj, moduleObj.exports);

const { MIH_SHIPMENT_STATUS, mihShipmentStatus, mihShipmentKpiLines, summarizeMihAchievement } =
  moduleObj.exports;

let checks = 0;
const check = (label, fn) => {
  fn();
  checks += 1;
  console.log(`PASS ${label}`);
};

const MIH = '2027-01-12';

// ME11 ships the full 485, ME12 reports 300 of 485, ME13 has reported nothing.
const project = () => ({
  id: 'P1',
  model: 'X4026',
  side: 'LHS',
  mihDate: MIH,
  buildMatrix: [
    { config: 'ME11', side: 'LHS', fbu: 300, main: 100, rel: 85, fatpMih: MIH, actualShip: 485 },
    { config: 'ME12', side: 'LHS', fbu: 300, main: 100, rel: 85, fatpMih: MIH, actualShip: 300 },
    { config: 'ME13', side: 'LHS', fbu: 100, main: 50, rel: 0, fatpMih: MIH }
  ]
});

const verdicts = (projects, overrides) =>
  Object.fromEntries(
    mihShipmentKpiLines(projects, overrides || {}).map((line) => [line.lineKey, line.mihStatus])
  );

check('the KPI verdict matches the matrix rule for every line', () => {
  const lines = mihShipmentKpiLines([project()], {});
  assert.equal(lines.length, 3);
  // The default plan puts ETD four days before MIH, so the schedule is on time and
  // only the reported quantity decides the verdict.
  assert.equal(lines[0].mihStatus, MIH_SHIPMENT_STATUS.achieved);
  assert.equal(lines[1].mihStatus, MIH_SHIPMENT_STATUS.pending);
  assert.equal(lines[2].mihStatus, MIH_SHIPMENT_STATUS.pending);
});

check('a reported shipment date drives the verdict, and the KPI follows it', () => {
  const withDates = {
    ...project(),
    buildMatrix: [
      // full quantity, but it left 3 days after MIH
      { config: 'ME11', side: 'LHS', fbu: 300, main: 100, rel: 85, fatpMih: MIH, actualShip: 485, actualShipDate: '2027-01-15' },
      // plan slipped past MIH, but it actually shipped on time
      { config: 'ME12', side: 'LHS', fbu: 300, main: 100, rel: 85, fatpMih: MIH, actualShip: 485, actualShipDate: '2027-01-09' },
      { config: 'ME13', side: 'LHS', fbu: 100, main: 50, rel: 0, fatpMih: MIH }
    ]
  };
  const lines = mihShipmentKpiLines([withDates], {});
  assert.equal(lines[0].mihStatus, MIH_SHIPMENT_STATUS.late);
  assert.equal(lines[1].mihStatus, MIH_SHIPMENT_STATUS.achieved);

  const summary = summarizeMihAchievement(lines, { today: '2027-01-20' });
  assert.equal(summary.due, 3);
  assert.equal(summary.onTime, 1);
  assert.equal(summary.late, 2);
  assert.equal(summary.shipped, 1);
});

check('a dragged ETD past MIH turns an otherwise achieved line into a miss', () => {
  const overrides = { 'P1::ME11-LHS': { etd: '2027-01-20', mih: MIH } };
  assert.equal(verdicts([project()], overrides)['ME11-LHS'], MIH_SHIPMENT_STATUS.late);
});

check('a due line shipped in full counts as on time, and nothing else does', () => {
  const summary = summarizeMihAchievement(mihShipmentKpiLines([project()], {}), { today: '2027-01-20' });
  assert.equal(summary.tracked, 3);
  assert.equal(summary.due, 3);
  assert.equal(summary.onTime, 1);
  assert.equal(summary.late, 2);
  assert.equal(summary.shipped, 1);
  assert.ok(Math.abs(summary.pct - 100 / 3) < 1e-9, 'one of three due lines is 33.3%');
});

check('a due line with no Actual Ship reported is called out separately', () => {
  const summary = summarizeMihAchievement(mihShipmentKpiLines([project()], {}), { today: '2027-01-20' });
  // ME13 has no figure; ME12 has one but is short, so only ME13 is unreported.
  assert.equal(summary.unreported, 1);
});

check('a line whose MIH has not arrived is not scored', () => {
  const summary = summarizeMihAchievement(mihShipmentKpiLines([project()], {}), { today: '2027-01-01' });
  assert.equal(summary.due, 0);
  assert.equal(summary.onTime, 0);
  assert.equal(summary.late, 0);
  assert.equal(summary.nextDue, MIH);
  assert.equal(summary.pct, 0);
});

check('the G8 sign-off no longer moves the KPI', () => {
  // No approved flags are read any more: the summary is built from the shipment
  // verdict alone, so a signed dossier cannot lift a line that shipped nothing.
  const shipped = summarizeMihAchievement(
    mihShipmentKpiLines([project()], {}).map((line) => ({ ...line, approved: true, approvedAt: MIH })),
    { today: '2027-01-20' }
  );
  assert.equal(shipped.onTime, 1);
  assert.equal(shipped.late, 2);
});

check('a line with no plan date or no MIH date stays Pending', () => {
  assert.equal(
    mihShipmentStatus({ actualShip: 500, hasActualShip: true, shipmentReq: 485, etd: '', mih: MIH, today: '2027-01-01' }),
    MIH_SHIPMENT_STATUS.pending
  );
  assert.equal(
    mihShipmentStatus({ actualShip: 500, hasActualShip: true, shipmentReq: 485, etd: '2027-01-08', mih: '', today: '2027-01-01' }),
    MIH_SHIPMENT_STATUS.pending
  );
});

check('an overdue line reads Not meet in the column and counts as a miss in the KPI', () => {
  // The mismatch this pins: a line whose MIH has passed but shipped short (ME12)
  // or not at all (ME13) used to read Pending in the matrix while the KPI counted
  // it as late. One verdict, one clock, so both now say Not meet.
  // Inside FY2026's April–March window and already past, so the roll-up scores it.
  const overdueMih = '2026-09-01';
  const overdueProject = {
    ...project(),
    mihDate: overdueMih,
    buildMatrix: project().buildMatrix.map((row) => ({ ...row, fatpMih: overdueMih }))
  };
  const lines = mihShipmentKpiLines([overdueProject], {});
  assert.deepEqual(lines.map((line) => line.mihStatus), [
    MIH_SHIPMENT_STATUS.achieved,
    MIH_SHIPMENT_STATUS.late,
    MIH_SHIPMENT_STATUS.late
  ]);
  assert.ok(lines.every((line) => line.mihStatus !== MIH_SHIPMENT_STATUS.pending));

  const summary = summarizeMihAchievement(lines, { today: '2026-12-01', fiscalYear: 2026 });
  assert.equal(summary.due, 3);
  assert.equal(summary.onTime, 1);
  assert.equal(summary.late, 2);
});

console.log(`\n${checks} checks passed`);
