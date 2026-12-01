/**
 * The MIH shipment verdict is the one place that decides whether a line reached
 * FATP on time, and the build matrix column, the KPI tile, the deep dive and the
 * report deck all print whatever it returns. These tests pin every branch: the two
 * ways to fail (late plan, short shipment), the three ways to stay open (nothing
 * reported, no ETD, no MIH), and the date formats the plan actually stores.
 *
 * Rule: a reported shipment date is the fact and outranks the plan's ETD in both
 * directions; with no shipment date on file a plan that lands after MIH is still a
 * miss; otherwise a reported Actual Ship covering the requirement, departing on
 * time, is Achieved. Equality counts as on time on either date.
 *
 * The verdict is time-aware: once the MIH date has arrived, a line that is not
 * Achieved is Not meet, so the column agrees with the KPI instead of calling a
 * miss "Pending". Pending means only "the MIH date is still ahead".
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
    'mihShipmentStatus: typeof mihShipmentStatus !== "undefined" ? mihShipmentStatus : undefined' +
    '});'
)(moduleObj, moduleObj.exports);

const { MIH_SHIPMENT_STATUS, mihShipmentStatus } = moduleObj.exports;

let checks = 0;
const check = (label, fn) => {
  fn();
  checks += 1;
  console.log(`PASS ${label}`);
};

const MIH = '2027-01-12';
const ETD = '2027-01-08';
const REQ = 485;

/** A line that would be Achieved, so each case can change exactly one input. */
const line = (overrides = {}) => ({
  actualShip: REQ,
  hasActualShip: true,
  shipmentReq: REQ,
  etd: ETD,
  mih: MIH,
  // Pinned before the MIH date so "not due yet" cases do not drift with the clock.
  today: '2027-01-01',
  ...overrides
});

const verdict = (overrides) => mihShipmentStatus(line(overrides));

check('Achieved: full quantity on a plan that lands before MIH', () => {
  assert.equal(verdict({}), MIH_SHIPMENT_STATUS.achieved);
});

check('Achieved: shipping more than required is still achieved', () => {
  assert.equal(verdict({ actualShip: REQ + 15 }), MIH_SHIPMENT_STATUS.achieved);
});

check('Achieved: ETD on the MIH date itself is on time, not late', () => {
  assert.equal(verdict({ etd: MIH }), MIH_SHIPMENT_STATUS.achieved);
});

check('Not meet: a plan landing after MIH fails even with the full quantity', () => {
  assert.equal(verdict({ etd: '2027-01-13' }), MIH_SHIPMENT_STATUS.late);
});

check('Not meet: a reported shipment date after MIH outranks a clean plan', () => {
  // The plan said the 8th and the quantity is complete, but the material left on
  // the 15th, so shipment to MIH was late and the tile has to count it.
  assert.equal(verdict({ actualShipDate: '2027-01-15' }), MIH_SHIPMENT_STATUS.late);
});

check('Achieved: an on-time shipment date outranks a late plan', () => {
  // The plan drifted past MIH but the line actually shipped in time; the reported
  // date is the fact, so the line is not a miss.
  assert.equal(
    verdict({ etd: '2027-01-20', actualShipDate: '2027-01-09' }),
    MIH_SHIPMENT_STATUS.achieved
  );
});

check('Achieved: a shipment date exactly on the MIH date is on time', () => {
  assert.equal(verdict({ actualShipDate: MIH }), MIH_SHIPMENT_STATUS.achieved);
});

check('Pending: an on-time shipment date still needs the full quantity', () => {
  assert.equal(
    verdict({ actualShipDate: '2027-01-09', actualShip: REQ - 1 }),
    MIH_SHIPMENT_STATUS.pending
  );
});

check('Pending: a shipment date with no quantity reported cannot be judged', () => {
  assert.equal(
    verdict({ actualShipDate: '2027-01-09', actualShip: 0, hasActualShip: false }),
    MIH_SHIPMENT_STATUS.pending
  );
});

check('A shipment date stored as a range is read from its first day', () => {
  assert.equal(verdict({ actualShipDate: '2027-01-06 – 2027-01-09' }), MIH_SHIPMENT_STATUS.achieved);
  assert.equal(verdict({ actualShipDate: '2027-01-14 – 2027-01-16' }), MIH_SHIPMENT_STATUS.late);
});

check('Not meet: a late plan fails before quantity is even considered', () => {
  assert.equal(
    verdict({ etd: '2027-01-20', actualShip: 0, hasActualShip: false }),
    MIH_SHIPMENT_STATUS.late
  );
});

check('Pending: on time but one piece short, before the MIH date', () => {
  assert.equal(verdict({ actualShip: REQ - 1 }), MIH_SHIPMENT_STATUS.pending);
});

check('Not meet: the same short line once its MIH date arrives', () => {
  assert.equal(verdict({ actualShip: REQ - 1, today: MIH }), MIH_SHIPMENT_STATUS.late);
  assert.equal(verdict({ actualShip: REQ - 1, today: '2027-02-01' }), MIH_SHIPMENT_STATUS.late);
});

check('Not meet: a due line nobody reported a shipment for', () => {
  assert.equal(
    verdict({ actualShip: 0, hasActualShip: false, today: '2027-01-20' }),
    MIH_SHIPMENT_STATUS.late
  );
});

check('Pending: one day before the MIH date is still open', () => {
  assert.equal(
    verdict({ actualShip: 0, hasActualShip: false, today: '2027-01-11' }),
    MIH_SHIPMENT_STATUS.pending
  );
});

check('Achieved: a line that shipped on time stays Achieved after its MIH passes', () => {
  assert.equal(verdict({ today: '2027-03-01' }), MIH_SHIPMENT_STATUS.achieved);
});

check('Not meet: a due line with no plan date cannot claim to be on time', () => {
  assert.equal(verdict({ etd: '', today: '2027-02-01' }), MIH_SHIPMENT_STATUS.late);
});

check('Pending: on time with nothing reported yet', () => {
  // A blank Actual Ship is not a reported zero, so the line stays open.
  assert.equal(verdict({ actualShip: 0, hasActualShip: false }), MIH_SHIPMENT_STATUS.pending);
});

check('Pending: no plan date at all', () => {
  assert.equal(verdict({ etd: '' }), MIH_SHIPMENT_STATUS.pending);
  assert.equal(verdict({ etd: null }), MIH_SHIPMENT_STATUS.pending);
  assert.equal(verdict({ etd: undefined }), MIH_SHIPMENT_STATUS.pending);
});

check('Pending: no MIH date at all', () => {
  assert.equal(verdict({ mih: '' }), MIH_SHIPMENT_STATUS.pending);
  assert.equal(verdict({ mih: null }), MIH_SHIPMENT_STATUS.pending);
});

check('Pending: an unreadable date is treated as missing, not as late', () => {
  assert.equal(verdict({ etd: 'TBC' }), MIH_SHIPMENT_STATUS.pending);
  assert.equal(verdict({ mih: 'TBD' }), MIH_SHIPMENT_STATUS.pending);
  assert.equal(verdict({ etd: '2027-02-31' }), MIH_SHIPMENT_STATUS.pending); // not a real day
});

check('Date ranges are read from their first ISO date on both sides', () => {
  // The plan stores ETD / MIH as "start – end" ranges on some programs.
  const range = (etd, mih) =>
    mihShipmentStatus({ actualShip: REQ, hasActualShip: true, shipmentReq: REQ, etd, mih });

  assert.equal(
    range('2027-01-06 – 2027-01-08', '2027-01-12 – 2027-01-14'),
    MIH_SHIPMENT_STATUS.achieved
  );
  // The range starts before MIH but ends after it: the first date is the one judged.
  assert.equal(
    range('2027-01-06 – 2027-01-20', '2027-01-12 – 2027-01-14'),
    MIH_SHIPMENT_STATUS.achieved
  );
  // A range whose first date is past MIH is late.
  assert.equal(
    range('2027-01-15 – 2027-01-18', '2027-01-12 – 2027-01-14'),
    MIH_SHIPMENT_STATUS.late
  );
  // A range on the MIH side is read from its start, so an ETD on that start passes.
  assert.equal(
    range('2027-01-11 – 2027-01-13', '2027-01-12 – 2027-01-14'),
    MIH_SHIPMENT_STATUS.achieved
  );
});

check('A line with no shipment requirement and a report is trivially met', () => {
  // Nothing to ship cannot be a miss; the matrix still has to print a verdict.
  assert.equal(
    mihShipmentStatus({ actualShip: 0, hasActualShip: true, shipmentReq: 0, etd: ETD, mih: MIH }),
    MIH_SHIPMENT_STATUS.achieved
  );
});

check('The three verdict strings are the ones the UI prints', () => {
  assert.equal(MIH_SHIPMENT_STATUS.achieved, 'Achieved');
  assert.equal(MIH_SHIPMENT_STATUS.late, 'Not meet');
  assert.equal(MIH_SHIPMENT_STATUS.pending, 'Pending');
});

console.log(`\n${checks} checks passed`);
