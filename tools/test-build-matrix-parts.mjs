/**
 * The build matrix names its non-shipment quantities "Production Requirement":
 * MBO + IQC + IPQC + ORT + Est. Loss. OQC became IPQC and DOE became ORT, so an
 * archived row must still total the same as before. The single vendor sentence is
 * now nine parts; a legacy row derives them without rewriting what was saved.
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
    'BUILD_MATRIX_PART_KEYS: typeof BUILD_MATRIX_PART_KEYS !== "undefined" ? BUILD_MATRIX_PART_KEYS : undefined,' +
    'BUILD_MATRIX_SHIPMENT_COLUMNS: typeof BUILD_MATRIX_SHIPMENT_COLUMNS !== "undefined" ? BUILD_MATRIX_SHIPMENT_COLUMNS : undefined,' +
    'BUILD_MATRIX_PRODUCTION_COLUMNS: typeof BUILD_MATRIX_PRODUCTION_COLUMNS !== "undefined" ? BUILD_MATRIX_PRODUCTION_COLUMNS : undefined,' +
    'BUILD_MATRIX_GATE_COLUMNS: typeof BUILD_MATRIX_GATE_COLUMNS !== "undefined" ? BUILD_MATRIX_GATE_COLUMNS : undefined,' +
    'computeBuildMatrixRow: typeof computeBuildMatrixRow !== "undefined" ? computeBuildMatrixRow : undefined,' +
    'parseBuildMatrixParts: typeof parseBuildMatrixParts !== "undefined" ? parseBuildMatrixParts : undefined,' +
    'normalizeBuildMatrixParts: typeof normalizeBuildMatrixParts !== "undefined" ? normalizeBuildMatrixParts : undefined,' +
    'formatBuildMatrixParts: typeof formatBuildMatrixParts !== "undefined" ? formatBuildMatrixParts : undefined' +
    '});'
)(moduleObj, moduleObj.exports);

const {
  BUILD_MATRIX_PART_KEYS,
  BUILD_MATRIX_SHIPMENT_COLUMNS,
  BUILD_MATRIX_PRODUCTION_COLUMNS,
  BUILD_MATRIX_GATE_COLUMNS,
  computeBuildMatrixRow,
  parseBuildMatrixParts,
  normalizeBuildMatrixParts,
  formatBuildMatrixParts
} = moduleObj.exports;

let checks = 0;
const check = (label, fn) => {
  fn();
  checks += 1;
  console.log(`PASS ${label}`);
};

const PART_KEYS = [
  'pillow',
  'cover',
  'impeller',
  'fpc',
  'screw',
  'foams',
  'tape',
  'pullTab',
  'other'
];

check('the nine parts are fixed and in display order', () => {
  assert.deepEqual(BUILD_MATRIX_PART_KEYS, PART_KEYS);
});

check('Shipment, Production and Gate name their columns in table order', () => {
  assert.deepEqual(BUILD_MATRIX_SHIPMENT_COLUMNS, [
    'shipmentReq',
    'actualShip',
    'fatpMihStatus'
  ]);
  assert.deepEqual(BUILD_MATRIX_PRODUCTION_COLUMNS, ['productionReq', 'totalProduction']);
  assert.deepEqual(BUILD_MATRIX_GATE_COLUMNS, ['gate']);
});

check('Production Requirement sums MBO + IQC + IPQC + ORT + Loss', () => {
  const c = computeBuildMatrixRow({
    fbu: 188,
    main: 623,
    rel: 57,
    mbo: 30,
    iqc: 15,
    ipqc: 15,
    ort: 20,
    estYieldLoss: 35
  });
  assert.equal(c.productionReq, 30 + 15 + 15 + 20 + 35);
  assert.equal(c.totalProduction, 188 + 623 + 57 + c.productionReq);
  assert.equal(c.additionalReq, c.productionReq, 'the old alias still reads');
});

check('a legacy row with OQC/DOE totals exactly what it did before', () => {
  const legacy = computeBuildMatrixRow({
    fbu: 188,
    main: 623,
    rel: 57,
    mbo: 30,
    iqc: 15,
    oqc: 15,
    doe: 20,
    estYieldLoss: 35
  });
  assert.equal(legacy.ipqc, 15);
  assert.equal(legacy.ort, 20);
  assert.equal(legacy.productionReq, 115);
  assert.equal(legacy.totalProduction, 188 + 623 + 57 + 115);
});

check('a saved IPQC/ORT wins over a stale OQC/DOE', () => {
  const c = computeBuildMatrixRow({ ipqc: 5, oqc: 99, ort: 7, doe: 99 });
  assert.equal(c.ipqc, 5);
  assert.equal(c.ort, 7);
});

check('negative and blank quantities clamp to zero', () => {
  const c = computeBuildMatrixRow({ mbo: -5, iqc: '', ipqc: null, ort: 0, estYieldLoss: 'x' });
  assert.equal(c.productionReq, 0);
});

check('a legacy vendor sentence splits into the nine parts', () => {
  const parts = parseBuildMatrixParts(
    'Anjie Pillow (DOE1-3) · KHC Cover · Memtech Impeller · Avary FPC · RC Bushing'
  );
  assert.equal(parts.pillow, 'Anjie Pillow (DOE1-3)');
  assert.equal(parts.cover, 'KHC Cover');
  assert.equal(parts.impeller, 'Memtech Impeller');
  assert.equal(parts.fpc, 'Avary FPC');
  assert.equal(parts.other, 'RC Bushing', 'unmatched text is kept, not dropped');
  assert.deepEqual(Object.keys(parts), PART_KEYS);
});

check('"Tapered Cover" is a Cover, not Tape', () => {
  const parts = parseBuildMatrixParts('KHC Tapered Cover · Nitto Tape');
  assert.equal(parts.cover, 'KHC Tapered Cover');
  assert.equal(parts.tape, 'Nitto Tape');
});

check('formatBuildMatrixParts round-trips the filled parts in order', () => {
  const parts = parseBuildMatrixParts('KHC Pillow · KHC Cover · Lotes Impeller · Flexium FPC · POR Foam');
  assert.equal(formatBuildMatrixParts(parts), 'KHC Pillow · KHC Cover · Lotes Impeller · Flexium FPC · POR Foam');
});

check('a stored parts object is read as-is, missing keys become empty', () => {
  const parts = normalizeBuildMatrixParts({ pillow: 'Anjie', other: 'RC Bushing' }, 'ignored');
  assert.equal(parts.pillow, 'Anjie');
  assert.equal(parts.other, 'RC Bushing');
  assert.equal(parts.cover, '');
  assert.equal(parts.pullTab, '');
});

check('a row with neither parts nor vendors renders empty', () => {
  const c = computeBuildMatrixRow({});
  assert.deepEqual(Object.keys(c.parts), PART_KEYS);
  assert.equal(formatBuildMatrixParts(c.parts), '');
});

// ---- source checks: the table and the dialog carry the new shape ----
const views = readFileSync(join(ROOT, 'Part3_ViewsA.html'), 'utf8');
const dialog = readFileSync(join(ROOT, 'Part4_ViewsB.html'), 'utf8');

check('the table shows Production Requirement and Details of Parts', () => {
  assert.match(views, /matrix\.productionRequirement/);
  assert.match(views, /matrix\.detailsOfParts/);
  assert.match(views, /matrix\.productionReq/);
});

check('the table no longer has the old numeric subheaders', () => {
  assert.doesNotMatch(views, />OQC</);
  assert.doesNotMatch(views, />DOE</);
  assert.doesNotMatch(views, />Est\. Loss</);
  assert.doesNotMatch(views, />Add\. Req\.</);
  assert.match(views, /tr\('matrix\.buildTotalFormula'\)/);
});

check('the two production columns are For Testing and Input, each with a body cell', () => {
  assert.doesNotMatch(views, /Total Prod\./);
  assert.match(views, /tr\('matrix\.productionReq'\)/);
  assert.match(views, /tr\('matrix\.totalProduction'\)/);
  assert.match(views, /\{c\.productionReq\.toLocaleString\(\)\}/);
  assert.match(views, /\{c\.totalProduction\.toLocaleString\(\)\}/);
  assert.doesNotMatch(views, /c\.additionalReq/);
  assert.doesNotMatch(views, /c\.oqc|c\.doe/);
});

check('MIH sits under Shipment Requirement and Production Requirement holds two columns', () => {
  const shipmentHeading = views.indexOf('Shipment Requirement &amp; Actual');
  const header = views.slice(shipmentHeading - 400, views.indexOf('</thead>', shipmentHeading));
  assert.match(
    header,
    /colSpan=\{BUILD_MATRIX_SHIPMENT_COLUMNS\.length\}[\s\S]*?Shipment Requirement &amp; Actual/
  );
  assert.match(
    header,
    /colSpan=\{BUILD_MATRIX_PRODUCTION_COLUMNS\.length\}[\s\S]*?matrix\.productionRequirement/
  );
  assert.match(
    header,
    /colSpan=\{BUILD_MATRIX_GATE_COLUMNS\.length\}[\s\S]*?\{tr\('ui\.gate'\)\}/
  );
  // The two MIH columns close the shipment group, before any production column.
  const shipment = header.slice(header.indexOf('Actual Ship'), header.indexOf("tr('matrix.productionReq')"));
  assert.match(shipment, /FATP MIH/);
  assert.match(shipment, /Date · Status/);
});

check('each group spans exactly the columns under it', () => {
  const groupRowEnd = views.indexOf(
    '</tr>',
    views.indexOf('Shipment Requirement &amp; Actual')
  );
  assert.ok(groupRowEnd >= 0, 'the group header row is missing from the table');
  const subHeaderEnd = views.indexOf('</tr>', groupRowEnd + '</tr>'.length);
  assert.ok(subHeaderEnd > groupRowEnd, 'the sub-header row is missing from the table');
  const cells = views.slice(groupRowEnd, subHeaderEnd);
  const countHeaders = (slice) => (slice.match(/<th\b/g) || []).length;
  const productionStart = cells.lastIndexOf('<th', cells.indexOf("{tr('matrix.productionReq')}"));
  const gateStart = cells.lastIndexOf('<th', cells.indexOf("{tr('ui.gate')}"));
  const shipReqStart = cells.lastIndexOf('<th', cells.indexOf('Ship Req.'));
  assert.ok(
    shipReqStart > 0 && productionStart > shipReqStart && gateStart > productionStart,
    'the group sub-headers moved'
  );
  assert.equal(
    countHeaders(cells.slice(shipReqStart, productionStart)),
    BUILD_MATRIX_SHIPMENT_COLUMNS.length,
    'the shipment heading and its columns disagree'
  );
  assert.equal(
    countHeaders(cells.slice(productionStart, gateStart)),
    BUILD_MATRIX_PRODUCTION_COLUMNS.length,
    'the production heading and its columns disagree'
  );
  assert.equal(
    countHeaders(cells.slice(gateStart)),
    BUILD_MATRIX_GATE_COLUMNS.length,
    'the gate heading and its columns disagree'
  );
});

check('Details of Parts is one column per part, not one wide cell', () => {
  assert.doesNotMatch(views, /min-w-\[200px\]/);
  assert.match(views, /BUILD_MATRIX_PART_KEYS\.map\(\(key, partIdx\) =>[\s\S]{0,40}?<th/);
  assert.match(views, /tr\(`matrix\.part\.\$\{key\}`\)/);
});

check('the dialog has nine part inputs and the new numeric labels', () => {
  assert.match(dialog, /BUILD_MATRIX_PART_KEYS\.map/);
  assert.match(dialog, /form\.parts\[key\]/);
  assert.match(dialog, /matrix\.ipqc/);
  assert.match(dialog, /matrix\.ort/);
  assert.match(dialog, /preview\.productionReq/);
  assert.doesNotMatch(dialog, /preview\.additionalReq/);
  assert.doesNotMatch(dialog, /'Vendor Split \/ DOE Notes'/);
});

check('Ship Req. shows the FBU+Main+REL equation in the body and the totals', () => {
  for (const scope of ['c', 'totals']) {
    const equation =
      'FBU+Main+REL = ${' +
      scope +
      '.fbu.toLocaleString()}+${' +
      scope +
      '.main.toLocaleString()}+${' +
      scope +
      '.rel.toLocaleString()}';
    assert.ok(views.includes(equation), `${scope} Ship Req. equation missing`);
  }
  // The equation is one nowrap line under the total, with 0 in the position of
  // each part the line does not carry, so it never breaks after the equals sign.
  assert.equal((views.match(/whitespace-nowrap">\s*\{`FBU\+Main\+REL = /g) || []).length, 2);
});

check('a Ship Req. part that a line does not carry reads 0 in the equation', () => {
  const onlyMain = computeBuildMatrixRow({ main: 500 });
  assert.deepEqual([onlyMain.fbu, onlyMain.main, onlyMain.rel], [0, 500, 0]);
  const mainRel = computeBuildMatrixRow({ main: 500, rel: 80 });
  assert.deepEqual([mainRel.fbu, mainRel.main, mainRel.rel], [0, 500, 80]);
  const all = computeBuildMatrixRow({ fbu: 100, main: 500, rel: 80 });
  assert.deepEqual([all.fbu, all.main, all.rel], [100, 500, 80]);
  assert.equal(all.shipmentReq, 680);
});

check('the matrix sorts Left before Right, then Config, by default', () => {
  assert.match(views, /const BUILD_MATRIX_SIDE_ORDER = \['LHS', 'RHS'/);
  assert.match(views, /const \[sideFirst, setSideFirst\] = useState\(true\)/);
  assert.match(views, /const sideRank = \(side\) => \{\s+const index = BUILD_MATRIX_SIDE_ORDER\.indexOf\(side\)/);
});

check('each gate cell names its gate above the status badge', () => {
  // Short visible form ("G4 MBO & OK2B"), full label kept for title/aria.
  assert.match(
    views,
    /const currentGate = NPI_GATES\.find\(\(g\) => g\.id === p\.currentGateId\);[\s\S]*?const gateShortLabel = currentGate\s*\? `\$\{currentGate\.code\} \$\{currentGate\.short\}`\s*: gateLabel;/
  );
  assert.match(
    views,
    /<span className="block mb-1 text-\[11px\] font-semibold leading-tight text-slate-500 dark:text-slate-400">\s*\{gateShortLabel\}\s*<\/span>\s*<StatusBadge status=\{gateStatus\} \/>/
  );
  assert.match(views, /aria-label=\{`\$\{gateLabel\} for \$\{lineKey\}: \$\{gateStatus\}`\}/);
  assert.match(views, /title=\{`\$\{gateLabel\} for \$\{lineKey\}: \$\{gateStatus\}`\}/);
});

console.log(`\n${checks} checks passed`);
