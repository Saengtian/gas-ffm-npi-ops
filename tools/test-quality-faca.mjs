import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const part1Src = read('Part1_Data.html');
const part2Src = read('Part2_App.html');
const codeSrc = read('Code.js');
const part5Src = read('Part5_Modules.html');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

check('workspace payload and hydration carry internalFaca', () => {
  assert.ok(part2Src.includes('internalFaca,'), 'payload is missing internalFaca');
  assert.ok(part2Src.includes('setInternalFaca(data.internalFaca'), 'hydration does not load internalFaca');
  assert.ok(part2Src.includes('const [internalFaca, setInternalFaca]'), 'state slice is missing');
  assert.ok(part1Src.includes("internalFaca: 'Internal FACA'"), 'slice label is missing');
});

check('product-family re-tagging and usage counts include internalFaca', () => {
  const usage = part1Src.slice(part1Src.indexOf('function countProductUsage('));
  assert.ok(usage.slice(0, usage.indexOf('\n}\n')).includes("'internalFaca'"), 'usage count skips internalFaca');
  const retag = part1Src.slice(part1Src.indexOf('function applyProductFamilyToWorkspace('));
  assert.ok(retag.slice(0, retag.indexOf('\n}\n')).includes('internalFaca: productFamilyUpdate'), 'family re-tag skips internalFaca');
});

check('Code.js creates and rewrites the InternalFACA mirror tab', () => {
  assert.ok(codeSrc.includes("'internalFaca'"), 'server slice list is missing internalFaca');
  assert.ok(codeSrc.includes("'InternalFACA'"), 'mirror tab list is missing InternalFACA');
  assert.ok(codeSrc.includes("writeTable('InternalFACA'"), 'mirror writer is missing');
});

check('old payloads default internalFaca to an empty array', () => {
  assert.match(part2Src, /useState\(\(\) =>\s*\[?\]?|useState\(\[\]\)/, 'state has no array default');
  assert.ok(part2Src.includes('if (Array.isArray(data.internalFaca))'), 'hydration is not guarded');
});

const NAV_KEYS = ['nav.feedback', 'qualityFaca.tabCustomer', 'qualityFaca.tabInternal'];
const INTERNAL_KEYS = [
  'internalFaca.subtitle', 'internalFaca.total', 'internalFaca.open', 'internalFaca.highRisk',
  'internalFaca.blocked', 'internalFaca.closed', 'internalFaca.search', 'internalFaca.allStatuses',
  'internalFaca.allRisks', 'internalFaca.allModels', 'internalFaca.log', 'internalFaca.empty',
  'internalFaca.emptyHint', 'internalFaca.colIdDate', 'internalFaca.colModel', 'internalFaca.colFailure',
  'internalFaca.colRisk', 'internalFaca.colRootCause', 'internalFaca.colAction', 'internalFaca.colOwner',
  'internalFaca.colDue', 'internalFaca.colStatus', 'internalFaca.colEvidence', 'internalFaca.edit',
  'internalFaca.delete', 'internalFaca.export', 'internalFaca.newTitle', 'internalFaca.editTitle',
  'internalFaca.fieldFacaId', 'internalFaca.fieldDate', 'internalFaca.fieldModel', 'internalFaca.fieldFailure',
  'internalFaca.fieldSeverity', 'internalFaca.fieldRisk', 'internalFaca.fieldRiskNote', 'internalFaca.fieldContainment',
  'internalFaca.fieldRootCause', 'internalFaca.fieldAction', 'internalFaca.fieldOwner', 'internalFaca.fieldStatus',
  'internalFaca.fieldDue', 'internalFaca.fieldClosed', 'internalFaca.fieldDrive', 'internalFaca.fieldVerification',
  'internalFaca.fieldLinked', 'internalFaca.fieldSource', 'internalFaca.fieldContext', 'internalFaca.deleteTitle',
  'internalFaca.deleteBody', 'internalFaca.alreadyOpen', 'internalFaca.logFromRecord', 'internalFaca.required',
  'internalFaca.driveHint', 'internalFaca.occurrences'
];

check('nav label is Quality FACA in all three languages', () => {
  assert.equal(part1Src.split("'nav.feedback': 'Quality FACA'").length - 1, 1);
  const quality = part1Src.split("'nav.feedback':").length - 1;
  assert.equal(quality, 3, 'nav.feedback must exist in en/th/ja');
  assert.ok(!part1Src.includes("'nav.feedback': 'Customer Feedback'"), 'English label was not renamed');
});

check('every new FACA key exists in English, Thai and Japanese', () => {
  for (const key of [...NAV_KEYS, ...INTERNAL_KEYS]) {
    const count = part1Src.split(`'${key}':`).length - 1;
    assert.equal(count, 3, `${key} found ${count} times, expected 3`);
  }
});

check('one feedback route renders a two-tab QualityFacaView', () => {
  assert.ok(part5Src.includes('function QualityFacaView('), 'QualityFacaView is missing');
  assert.ok(part5Src.includes("'quality-faca-tab-customer'"), 'customer tab is missing');
  assert.ok(part5Src.includes("'quality-faca-tab-internal'"), 'internal tab is missing');
  assert.ok(part5Src.includes('<CustomerFeedbackView'), 'customer view is not rendered');
  assert.ok(part2Src.includes('<QualityFacaView'), 'switch does not use QualityFacaView');
  assert.ok(part2Src.includes("id: 'feedback'"), 'feedback route id changed or disappeared');
});

check('nav badge adds non-Closed internal cases', () => {
  assert.ok(part2Src.includes('scopedInternalFaca'), 'nav does not read scopedInternalFaca');
  assert.ok(part2Src.includes("c.status !== 'Closed'"), 'internal open count is missing');
});

check('the internal tab has a summary strip, filters and full table', () => {
  assert.ok(part5Src.includes('function InternalFacaView('), 'InternalFacaView is missing');
  for (const id of ['internal-faca-add', 'internal-faca-export', 'internal-faca-search']) {
    assert.ok(part5Src.includes(`data-testid="${id}"`), `${id} is missing`);
  }
  for (const key of ['colIdDate', 'colFailure', 'colRootCause', 'colAction', 'colOwner', 'colDue', 'colStatus', 'colEvidence']) {
    assert.ok(part5Src.includes(`internalFaca.${key}`), `${key} header is missing`);
  }
  assert.ok(part5Src.includes('INTERNAL_FACA_STATUSES'), 'status vocabulary is not used');
});

check('export uses the pure CSV helper and the filtered rows', () => {
  assert.ok(part1Src.includes('function internalFacaCsv('), 'CSV helper is missing');
  assert.ok(part2Src.includes('const handleExportInternalFaca'), 'App export handler is missing');
  assert.ok(part2Src.includes('exportInternalFacaCsv'), 'export helper is not called');
});

check('internal FACA modal exposes every required field and status', () => {
  assert.ok(part5Src.includes('function InternalFacaModal('), 'InternalFacaModal is missing');
  assert.ok(part5Src.includes('function DeleteInternalFacaModal('), 'delete modal is missing');
  for (const key of ['fieldFacaId', 'fieldDate', 'fieldModel', 'fieldFailure', 'fieldSeverity',
    'fieldRisk', 'fieldRiskNote', 'fieldContainment', 'fieldRootCause', 'fieldAction',
    'fieldOwner', 'fieldStatus', 'fieldDue', 'fieldClosed', 'fieldDrive', 'fieldVerification',
    'fieldLinked', 'fieldSource']) {
    assert.ok(part5Src.includes(`internalFaca.${key}`), `${key} is missing from the form`);
  }
});

check('App owns add, edit, delete and status handlers', () => {
  for (const name of ['handleSaveInternalFaca', 'handleDeleteInternalFaca', 'handleUpdateInternalFacaStatus',
    'handleOpenInternalFacaNew', 'handleOpenInternalFacaPrefill']) {
    assert.ok(part2Src.includes(`const ${name}`), `${name} is missing`);
  }
  assert.ok(part2Src.includes('<InternalFacaModal'), 'App does not render the modal');
  assert.ok(part2Src.includes('<DeleteInternalFacaModal'), 'App does not render the delete modal');
});

check('add, edit and import register internal FACA cases', () => {
  assert.ok(part2Src.includes('const registerInternalFacaForRecords'), 'registration helper is missing');
  const helper = part2Src.slice(part2Src.indexOf('const registerInternalFacaForRecords'));
  assert.ok(helper.includes('registerInternalFacaFromRecord(acc, rec)'), 'helper does not reduce records');
  assert.ok(part2Src.includes('registerInternalFacaForRecords([newRec])'), 'add does not register');
  assert.ok(part2Src.includes('registerInternalFacaForRecords([updatedRec])'), 'edit does not register');
  assert.ok(part2Src.includes('registerInternalFacaForRecords(plan.accepted)'), 'import does not register');
});

check('deleting a production record leaves its FACA case alone', () => {
  const start = part2Src.indexOf('const handleDeleteProductionRecord');
  const end = part2Src.indexOf('\n  };', start);
  assert.ok(start !== -1 && end !== -1, 'delete handler not found');
  assert.ok(!part2Src.slice(start, end).includes('InternalFaca'), 'delete touches internal FACA');
});

const part3Src = read('Part3_ViewsA.html');
check('the production defect table no longer carries a FACA row action', () => {
  const view = part3Src.slice(part3Src.indexOf('function ProductionRecordsView('));
  assert.ok(!view.includes('production-log-internal-faca'), 'the row action test id is still rendered');
  assert.ok(!view.includes('onLogInternalFaca(r, d)'), 'the row action is still wired');
  assert.ok(view.includes('production.colNetReject'), 'the defect table lost its last column');
});

check('KPI deep dive threads a second FACA action', () => {
  assert.ok(part5Src.includes('onLogInternalFaca'), 'Part5 does not accept the internal callback');
  assert.ok(part3Src.includes('onLogInternalFaca={onLogInternalFaca}'), 'Overview does not pass it down');
  assert.ok(part2Src.includes('onLogInternalFaca={handleLogInternalFacaFromDefect}'), 'App does not pass the KPI handler');
});

check('manual add reuses an open case instead of duplicating', () => {
  assert.ok(part2Src.includes('findOpenInternalFaca(internalFaca'), 'manual add does not dedup');
  assert.ok(part2Src.includes('handleLogInternalFacaFromRecord'), 'record handler is missing');
  assert.ok(part2Src.includes('setInternalFacaPrefill'), 'prefill is never opened');
});

console.log(`test-quality-faca: ${passed} checks passed`);
