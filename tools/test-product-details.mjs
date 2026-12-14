import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataSrc = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8').replace(/\r\n/g, '\n');
const part5Src = readFileSync(join(ROOT, 'Part5_Modules.html'), 'utf8').replace(/\r\n/g, '\n');

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found in source`);
  const end = src.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return src.slice(start, end + 2);
}

const api = new Function(
  [
    'const MODEL_FAMILY_ORDER = ["MB14\\"", "MB16\\"", "iMac", "MacMini", "Display"];',
    "function inferFamilyFromModel() { return 'MB14\"'; }",
    "function nextId(prefix, items) { return prefix + String((Array.isArray(items) ? items.length : 0) + 1); }",
    extractFunction(dataSrc, 'isActiveNpiModel'),
    extractFunction(dataSrc, 'productCharacteristicsText'),
    extractFunction(dataSrc, 'productDisplayPhotoUrl'),
    extractFunction(dataSrc, 'normalizeProductRegistry'),
    extractFunction(dataSrc, 'saveProductToRegistry'),
    'return { normalizeProductRegistry, saveProductToRegistry, productDisplayPhotoUrl, productCharacteristicsText };'
  ].join('\n')
)();

const { normalizeProductRegistry, saveProductToRegistry, productDisplayPhotoUrl } = api;

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

check('normalize keeps description, characteristics, weight and photo link', () => {
  const [product] = normalizeProductRegistry([{
    id: 'PRD-X4026', model: 'X4026', familyGroup: 'MB14"', pl: 'TM-04', pe: 'TM-12',
    description: '  14" FDB fan module  ',
    characteristics: 'Bearing: fluid dynamic\n\n  Connector: 4-pin PWM  \n',
    weight: ' 412 g ',
    photoUrl: ' https://example.com/fan.jpg '
  }]);
  assert.equal(product.description, '14" FDB fan module');
  assert.equal(product.characteristics, 'Bearing: fluid dynamic\nConnector: 4-pin PWM');
  assert.equal(product.weight, '412 g');
  assert.equal(product.photoUrl, 'https://example.com/fan.jpg');
});

check('legacy rows without the detail fields normalize to empty strings', () => {
  const [product] = normalizeProductRegistry([{ model: 'X4151', familyGroup: 'MB14"' }]);
  assert.equal(product.description, '');
  assert.equal(product.characteristics, '');
  assert.equal(product.weight, '');
  assert.equal(product.photoUrl, '');
});

check('save stores the detail fields on add and on edit', () => {
  const added = saveProductToRegistry([], {
    model: 'X4026', familyGroup: 'MB14"', pl: '', pe: '',
    description: 'Fan module', characteristics: 'Bearing: FDB', weight: '412 g', photoUrl: 'https://example.com/fan.jpg'
  });
  assert.equal(added.ok, true);
  assert.equal(added.product.description, 'Fan module');
  assert.equal(added.product.characteristics, 'Bearing: FDB');
  assert.equal(added.product.weight, '412 g');
  assert.equal(added.product.photoUrl, 'https://example.com/fan.jpg');

  const edited = saveProductToRegistry(added.products, { model: 'X4026', familyGroup: 'MB14"', weight: '500 g' }, added.product.id);
  assert.equal(edited.ok, true);
  assert.equal(edited.product.weight, '500 g');
  assert.equal(edited.product.description, 'Fan module', 'a partial save must not blank stored details');
  assert.equal(edited.product.photoUrl, 'https://example.com/fan.jpg');
});

check('a photo link that is neither http(s) nor a Drive link is rejected', () => {
  const result = saveProductToRegistry([], { model: 'X4026', familyGroup: 'MB14"', photoUrl: 'not a link' });
  assert.equal(result.ok, false);
  assert.match(result.error, /Photo must be/);
});

check('Google Drive file links become thumbnail URLs for display', () => {
  assert.equal(
    productDisplayPhotoUrl('https://drive.google.com/file/d/1AbC_dEf/view?usp=sharing'),
    'https://drive.google.com/thumbnail?id=1AbC_dEf&sz=w400'
  );
  assert.equal(
    productDisplayPhotoUrl('https://drive.google.com/open?id=1AbC_dEf'),
    'https://drive.google.com/thumbnail?id=1AbC_dEf&sz=w400'
  );
  assert.equal(productDisplayPhotoUrl('https://example.com/fan.jpg'), 'https://example.com/fan.jpg');
  assert.equal(productDisplayPhotoUrl('fan.jpg'), '');
  assert.equal(productDisplayPhotoUrl(''), '');
});

check('the product card and dialog render the detail fields', () => {
  assert.ok(part5Src.includes('productDisplayPhotoUrl(product.photoUrl)'), 'card shows no photo');
  assert.ok(part5Src.includes('Photo link'), 'dialog has no photo link field');
  assert.ok(part5Src.includes('Description / Specification'), 'dialog has no description field');
  assert.ok(part5Src.includes('Characteristics'), 'dialog has no characteristics field');
  assert.ok(part5Src.includes('>Weight<') || part5Src.includes('>Weight</'), 'card/dialog has no weight field');
});

console.log(`\ntest-product-details: ${passed} checks passed`);
