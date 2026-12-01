import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = 'D:\\@DEV Projects\\GAS_FFM_CLONE_integration';
const src = readFileSync(ROOT + '/Code.js', 'utf8');

const api = new Function(src + '\nreturn {' +
  'authorizeWorkspaceSave_: authorizeWorkspaceSave_,' +
  'requireSaveActorEmail_: requireSaveActorEmail_,' +
  'stripLegacyIdentitySettings_: stripLegacyIdentitySettings_,' +
  'rosterMemberForActor_: rosterMemberForActor_,' +
  'foreignSignOffEdits_: foreignSignOffEdits_' +
  '};')();

// === Fixtures ===

const member = { id: 'TM-01', name: 'Boss', role: 'Engineering Manager', email: 'boss@minebea.co.th' };

const previous = {
  initialized: true,
  revision: 1,
  teamMembers: [member],
  products: [],
  settings: { identityMode: 'google', ownerEmail: 'owner@minebea.co.th' },
  projects: [],
  gateRecords: {}
};

// A payload that carries everything forward unchanged (no roster/settings/product/project changes)
const unchangedPayload = {
  teamMembers: [member],
  products: [],
  settings: { identityMode: 'google', ownerEmail: 'owner@minebea.co.th' },
  projects: [],
  gateRecords: {}
};

// A payload that changes shared settings (after stripping legacy keys)
const changedSettingsPayload = {
  teamMembers: [member],
  products: [],
  settings: { identityMode: 'internal', defaultPortfolio: 'new-portfolio' },
  projects: [],
  gateRecords: {}
};

const UPPER_BOSS = 'BOSS@MINEBEA.CO.TH';
const UNMAPPED = 'nobody@unknown.co';

let failures = 0;
function test(name, fn) {
  try { fn(); console.log(`PASS ${name}`); }
  catch (err) { console.error(`FAIL ${name}: ${err.message}`); failures++; }
}

console.log('=== Test 1: requireSaveActorEmail_ ===');

test("requireSaveActorEmail_('') throws /could not read your Google Workspace identity/", () => {
  assert.throws(() => api.requireSaveActorEmail_(''), /could not read your Google Workspace identity/);
});

test("requireSaveActorEmail_('  boss@minebea.co.th  ') returns 'boss@minebea.co.th'", () => {
  assert.strictEqual(api.requireSaveActorEmail_('  boss@minebea.co.th  '), 'boss@minebea.co.th');
});

console.log('\n=== Test 2: authorizeWorkspaceSave_ ===');

test('uppercase boss email → ok=true (case-insensitive roster match)', () => {
  const result = api.authorizeWorkspaceSave_(previous, unchangedPayload, UPPER_BOSS, false, 'owner@minebea.co.th');
  assert.strictEqual(result.ok, true);
});

test('unmapped email → ok=false, error mentions team roster addition', () => {
  const result = api.authorizeWorkspaceSave_(previous, unchangedPayload, UNMAPPED, false, 'owner@minebea.co.th');
  assert.strictEqual(result.ok, false);
  assert.match(result.error, /not on the team roster/);
  assert.match(result.error, /Ask the spreadsheet owner to add/);
});

test('owner → ok=true (exempt)', () => {
  const result = api.authorizeWorkspaceSave_(previous, changedSettingsPayload, 'owner@minebea.co.th', true, 'owner@minebea.co.th');
  assert.strictEqual(result.ok, true);
});

test('non-owner on roster changing shared settings → refused with /Only the spreadsheet owner/', () => {
  const result = api.authorizeWorkspaceSave_(previous, changedSettingsPayload, 'boss@minebea.co.th', false, 'owner@minebea.co.th');
  assert.strictEqual(result.ok, false);
  assert.match(result.error, /Only the spreadsheet owner/);
});

test('extra legacy args ignored (forged case with teamMemberId etc → ok false)', () => {
  const result = api.authorizeWorkspaceSave_(previous, unchangedPayload, UNMAPPED, false, 'owner@minebea.co.th', 'TM-01', 'internal', 'TM-01');
  assert.strictEqual(result.ok, false);
});

console.log('\n=== Test 3: Source code pattern assertions ===');

test('No rosterMemberForId_ in Code.js', () => {
  assert.ok(!src.includes('function rosterMemberForId_'), 'rosterMemberForId_ still present');
});

test('No payload && payload.teamMemberId in Code.js', () => {
  assert.ok(!src.includes('payload && payload.teamMemberId'), 'payload && payload.teamMemberId still present');
});

test('No identityMode === \'internal\' in Code.js', () => {
  assert.ok(!src.includes("identityMode === 'internal'"), "identityMode === 'internal' still present");
});

test('Exact signature for authorizeWorkspaceSave_', () => {
  assert.match(src, /function authorizeWorkspaceSave_\(previous, payload, actorEmail, isOwner, ownerEmail\)/);
});

test('Exact signature for requireSaveActorEmail_', () => {
  assert.match(src, /function requireSaveActorEmail_\(email\)/);
});

test('Exact signature for stripLegacyIdentitySettings_', () => {
  assert.match(src, /function stripLegacyIdentitySettings_\(settings\)/);
});

test('Exact signature for rosterMemberForActor_', () => {
  assert.match(src, /function rosterMemberForActor_\(members, actorEmail\)/);
});

test('Exact signature for foreignSignOffEdits_', () => {
  assert.match(src, /function foreignSignOffEdits_\(previousGateRecords, nextGateRecords, actorName, actorEmail\)/);
});

console.log('\n=== All tests complete ===');

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exitCode = 1;
} else {
  console.log('\nAll tests passed');
}