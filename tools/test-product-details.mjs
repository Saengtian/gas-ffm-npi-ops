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
    extractFunction(dataSrc, 'productPhotoLinks'),
    extractFunction(dataSrc, 'productDisplayPhotoUrl'),
    extractFunction(dataSrc, 'productProfilePhoto'),
    extractFunction(dataSrc, 'normalizeProductPhotos'),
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

check('normalize keeps description, characteristics, weight and photo links', () => {
  const [product] = normalizeProductRegistry([{
    id: 'PRD-X4026', model: 'X4026', familyGroup: 'MB14"', pl: 'TM-04', pe: 'TM-12',
    description: '  14" FDB fan module  ',
    characteristics: 'Bearing: fluid dynamic\n\n  Connector: 4-pin PWM  \n',
    weight: ' 412 g ',
    photoUrls: [' https://example.com/fan.jpg ', 'https://example.com/side.jpg', 'https://example.com/fan.jpg'],
    profilePhotoUrl: 'https://example.com/side.jpg'
  }]);
  assert.equal(product.description, '14" FDB fan module');
  assert.equal(product.characteristics, 'Bearing: fluid dynamic\nConnector: 4-pin PWM');
  assert.equal(product.weight, '412 g');
  assert.deepEqual(product.photoUrls, ['https://example.com/fan.jpg', 'https://example.com/side.jpg']);
  assert.equal(product.profilePhotoUrl, 'https://example.com/side.jpg');
});

check('legacy rows without the detail fields normalize to empty values', () => {
  const [product] = normalizeProductRegistry([{ model: 'X4151', familyGroup: 'MB14"' }]);
  assert.equal(product.description, '');
  assert.equal(product.characteristics, '');
  assert.equal(product.weight, '');
  assert.deepEqual(product.photoUrls, []);
  assert.equal(product.profilePhotoUrl, '');
});

check('a legacy single photoUrl becomes the only photo and the profile photo', () => {
  const [product] = normalizeProductRegistry([{
    model: 'X4026', familyGroup: 'MB14"', photoUrl: 'https://example.com/fan.jpg'
  }]);
  assert.deepEqual(product.photoUrls, ['https://example.com/fan.jpg']);
  assert.equal(product.profilePhotoUrl, 'https://example.com/fan.jpg');
});

check('the profile photo falls back to the first link when it is not in the list', () => {
  const [product] = normalizeProductRegistry([{
    model: 'X4026', familyGroup: 'MB14"',
    photoUrls: ['https://example.com/fan.jpg', 'https://example.com/side.jpg'],
    profilePhotoUrl: 'https://example.com/gone.jpg'
  }]);
  assert.equal(product.profilePhotoUrl, 'https://example.com/fan.jpg');
});

check('save stores the detail fields and photo links on add and on edit', () => {
  const added = saveProductToRegistry([], {
    model: 'X4026', familyGroup: 'MB14"', pl: '', pe: '',
    description: 'Fan module', characteristics: 'Bearing: FDB', weight: '412 g',
    photoUrls: 'https://example.com/fan.jpg\nhttps://example.com/side.jpg',
    profilePhotoUrl: 'https://example.com/side.jpg'
  });
  assert.equal(added.ok, true);
  assert.equal(added.product.description, 'Fan module');
  assert.equal(added.product.characteristics, 'Bearing: FDB');
  assert.equal(added.product.weight, '412 g');
  assert.deepEqual(added.product.photoUrls, ['https://example.com/fan.jpg', 'https://example.com/side.jpg']);
  assert.equal(added.product.profilePhotoUrl, 'https://example.com/side.jpg');

  const edited = saveProductToRegistry(added.products, { model: 'X4026', familyGroup: 'MB14"', weight: '500 g' }, added.product.id);
  assert.equal(edited.ok, true);
  assert.equal(edited.product.weight, '500 g');
  assert.equal(edited.product.description, 'Fan module', 'a partial save must not blank stored details');
  assert.deepEqual(edited.product.photoUrls, ['https://example.com/fan.jpg', 'https://example.com/side.jpg']);
  assert.equal(edited.product.profilePhotoUrl, 'https://example.com/side.jpg');

  const picked = saveProductToRegistry(added.products, {
    model: 'X4026', familyGroup: 'MB14"',
    photoUrls: 'https://example.com/fan.jpg',
    profilePhotoUrl: 'https://example.com/side.jpg'
  }, added.product.id);
  assert.equal(picked.ok, true);
  assert.equal(picked.product.profilePhotoUrl, 'https://example.com/fan.jpg', 'a profile link no longer listed falls back to the first link');
});

check('a photo link that is neither http(s) nor a Drive link is rejected', () => {
  const result = saveProductToRegistry([], {
    model: 'X4026', familyGroup: 'MB14"',
    photoUrls: 'https://example.com/fan.jpg\nnot a link'
  });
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

check('the product card shows the profile photo and the dialog edits the link list', () => {
  assert.ok(part5Src.includes('productDisplayPhotoUrl(product.profilePhotoUrl)'), 'card does not show the profile photo');
  assert.ok(part5Src.includes('Photo links'), 'dialog has no photo links field');
  assert.ok(part5Src.includes('aria-label="Profile photo"'), 'dialog has no profile photo picker');
  assert.ok(part5Src.includes('Description / Specification'), 'dialog has no description field');
  assert.ok(part5Src.includes('Characteristics'), 'dialog has no characteristics field');
  assert.ok(part5Src.includes('>Weight<') || part5Src.includes('>Weight</'), 'card/dialog has no weight field');
});

console.log(`\ntest-product-details: ${passed} checks passed`);
