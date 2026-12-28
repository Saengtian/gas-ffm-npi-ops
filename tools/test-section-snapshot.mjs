import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataSrc = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');
const appSrc = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found in source`);
  const end = src.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return src.slice(start, end + 2);
}

const propsMatch = dataSrc.match(/const SNAPSHOT_STYLE_PROPS = \[[\s\S]*?\];/);
assert.ok(propsMatch, 'SNAPSHOT_STYLE_PROPS not found in source');

const api = new Function(
  [
    propsMatch[0],
    extractFunction(dataSrc, 'snapshotFileName'),
    extractFunction(dataSrc, 'snapshotStamp'),
    'return { SNAPSHOT_STYLE_PROPS, snapshotFileName, snapshotStamp };'
  ].join('\n')
)();

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

check('only section elements are snapshot targets', () => {
  assert.equal(dataSrc.includes('snapshotIsCardClass'), false, 'card snapshot helper must be removed');
  assert.equal(appSrc.includes('snapshotIsCardClass'), false, 'overlay must not target cards');
  const start = appSrc.indexOf('const findTarget =');
  assert.ok(start !== -1, 'findTarget not found');
  const body = appSrc.slice(start, appSrc.indexOf('const onOver =', start));
  assert.ok(body.includes("el.tagName === 'SECTION'"), 'section target is missing');
  assert.equal(body.includes('className'), false, 'card class check must be removed');
});

check('filenames slugify the heading and carry the stamp', () => {
  assert.equal(api.snapshotFileName('Gate Sign-Off', '20261212-101010'), 'gate-sign-off-20261212-101010.png');
  assert.equal(api.snapshotFileName('', '20261212-101010'), 'snapshot-20261212-101010.png');
  assert.equal(api.snapshotFileName('!!!', null), 'snapshot.png');
  assert.equal(api.snapshotFileName('  Release  Build   Matrix  ', 's'), 'release-build-matrix-s.png');
});

check('the stamp is yyyymmdd-hhmmss local time', () => {
  assert.equal(api.snapshotStamp(new Date(2026, 11, 12, 9, 5, 3)), '20261212-090503');
});

check('the inlined style list covers layout, type and paint', () => {
  for (const prop of ['display', 'background-color', 'font-family', 'border-radius', 'box-shadow', 'transform']) {
    assert.ok(api.SNAPSHOT_STYLE_PROPS.includes(prop), `${prop} missing from SNAPSHOT_STYLE_PROPS`);
  }
  assert.ok(api.SNAPSHOT_STYLE_PROPS.length > 40, 'style list is suspiciously short');
});

check('the overlay component is wired into the app', () => {
  assert.ok(appSrc.includes('function SectionSnapshotOverlay('), 'overlay component missing');
  assert.ok(appSrc.includes('data-snapshot-overlay'), 'overlay marker missing');
  assert.ok(appSrc.includes('foreignObject'), 'PNG serialization missing');
  assert.ok(appSrc.includes("addEventListener('pointerover'"), 'hover listener missing');
  assert.ok(appSrc.includes('<SectionSnapshotOverlay'), 'overlay is not mounted');
});

check('a tainted blob-SVG canvas retries through a data URI', () => {
  // Some browsers taint the canvas for a blob-URL foreignObject SVG, so
  // toBlob throws and the download dies. Probe origin-clean before export
  // and fall back to the same markup carried by a data URI (stays clean).
  assert.ok(appSrc.includes('getImageData(0, 0, 1, 1)'), 'no origin-clean probe before export');
  assert.ok(
    appSrc.includes("'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)"),
    'no data-URI fallback for tainted canvases'
  );
});

check('ui.snapshot exists in all three languages', () => {
  const count = dataSrc.split("'ui.snapshot':").length - 1;
  assert.equal(count, 3, `expected 3 locale entries for ui.snapshot, found ${count}`);
});

console.log(`\ntest-section-snapshot: ${passed} checks passed`);
