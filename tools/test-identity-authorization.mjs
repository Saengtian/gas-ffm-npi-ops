import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Code.js ships in this checkout, next to the Part files. A machine that keeps
// its copy in a separate clone points FFM_APP_ROOT at that folder instead.
const ROOT = process.env.FFM_APP_ROOT
  ? resolve(process.env.FFM_APP_ROOT)
  : join(dirname(fileURLToPath(import.meta.url)), '..');
const CODE_PATH = join(ROOT, 'Code.js');

// Nothing to assert against without the backend source, and a missing checkout
// is a property of the machine, not of this commit: skip, do not fail.
if (!existsSync(CODE_PATH)) {
  console.log(
    `SKIP identity authorization: no Code.js at ${CODE_PATH} — set FFM_APP_ROOT to the checkout that has it`
  );
  process.exit(0);
}

const src = readFileSync(CODE_PATH, 'utf8');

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

test('No teamMemberId anywhere in Code.js', () => {
  assert.ok(!src.includes('teamMemberId'), 'a client-chosen actor still reaches the server');
});

test('No dangling actorId in Code.js', () => {
  assert.ok(!src.includes('actorId'), 'a removed internal-mode identifier remains');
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

console.log('\n=== Test 4: Client source assertions (Task 5) ===');

const settingsSrc = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8');
const appSrc = readFileSync(join(ROOT, 'Part2_App.html'), 'utf8');
const modulesSrc = readFileSync(join(ROOT, 'Part5_Modules.html'), 'utf8');

test('No identityMode in Part1_Data.html', () => {
  assert.ok(!settingsSrc.includes('identityMode:'), 'settings still emit identityMode');
});

test('No ownerMemberId in Part1_Data.html', () => {
  assert.ok(!settingsSrc.includes('ownerMemberId:'), 'settings still emit ownerMemberId');
});

test('No isInternalIdentity in Part1_Data.html', () => {
  assert.ok(!settingsSrc.includes('function isInternalIdentity('), 'isInternalIdentity still present');
});

test('No shell.signingAs in Part1_Data.html', () => {
  assert.ok(!settingsSrc.includes('shell.signingAs'), 'dead actor-selection copy remains');
});

test('rosterBanner has (members, canEdit) signature in Part1_Data.html', () => {
  assert.match(settingsSrc, /function rosterBanner\(members, canEdit\)/);
});

test('No teamMemberId in Part2_App.html', () => {
  assert.ok(!appSrc.includes('teamMemberId'), 'a save still carries a client-chosen actor');
});

test('No "Signing as" in Part2_App.html', () => {
  assert.ok(!appSrc.includes('Signing as'), 'the deployed sidebar still offers actor selection');
});

test('No shell.signingAs in Part2_App.html', () => {
  assert.ok(!appSrc.includes('shell.signingAs'), 'shell.signingAs still present');
});

test('No cloudSync.identityMode in Part2_App.html', () => {
  assert.ok(!appSrc.includes('cloudSync.identityMode'), 'cloudSync.identityMode still present');
});

test('Local preview says identity is simulated', () => {
  assert.match(appSrc, /Local preview \u2014 identity is simulated/);
});

test('Local preview keeps the spec-required simulated-user picker, display only', () => {
  assert.match(appSrc, /aria-label="Simulate user"/);
  assert.match(appSrc, /ffm-preview-actor/);
  assert.ok(!appSrc.includes('teamMemberId'), 'the preview actor must not enter the save payload');
});

test('Sign-off records the roster name behind the signed-in address', () => {
  assert.match(appSrc, /rosterMemberForEmail\(teamMembers, signer\)/);
});

test('No "Identity Mode" in Part5_Modules.html', () => {
  assert.ok(!modulesSrc.includes('Identity Mode'), 'Settings still offers identity modes');
});

test('No ownerMemberId in Part5_Modules.html', () => {
  assert.ok(!modulesSrc.includes('ownerMemberId'), 'ownerMemberId still present');
});

console.log('\n=== All tests complete ===');

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exitCode = 1;
} else {
  console.log('\nAll tests passed');
}