/**
 * Internal Identity Mode regression test.
 *
 * When `identityMode: 'internal'` is set, the app must authorize saves and
 * gate signatures by an internally selected roster member id instead of the
 * signed-in Google Workspace email, and the roster email banner must vanish.
 *
 * Google mode behavior is unchanged and expected to keep matching email.
 *
 * Assertions run against client source and the generated clients so a
 * reverted source or a stale bundle/copy can't silently slip through.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => readFileSync(join(ROOT, name), 'utf8');

const settings = read('Part1_Data.html');
const code = read('Code.js');
const app = read('Part2_App.html');
const modules = read('Part5_Modules.html');
const bundle = read('Bundle.html');
const preview = read('LocalPreview.html');

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

test('identityMode and ownerMemberId defaults travel with every save', () => {
  assert.ok(settings.includes("identityMode: 'google',"), 'APP_SETTINGS_DEFAULTS lacks identityMode');
  assert.ok(settings.includes("ownerMemberId: ''"), 'APP_SETTINGS_DEFAULTS lacks ownerMemberId');
  assert.ok(
    settings.includes('const identityMode = source.identityMode === \'internal\' ? \'internal\' : \'google\';'),
    'normalizeAppSettings does not resolve identityMode'
  );
  assert.ok(
    settings.includes("ownerMemberId: String(source.ownerMemberId == null ? '' : source.ownerMemberId).trim()"),
    'normalizeAppSettings does not read ownerMemberId'
  );
  assert.ok(
    settings.includes('function isInternalIdentity(settings) {'),
    'isInternalIdentity helper missing'
  );
  assert.ok(
    settings.includes('return Boolean(settings && settings.identityMode === \'internal\');'),
    'isInternalIdentity helper incorrect'
  );
});

test('roster banner is suppressed entirely in internal mode', () => {
  assert.ok(
    settings.includes('function rosterBanner(members, canEdit, settings) {'),
    'rosterBanner signature changed'
  );
  assert.ok(
    settings.includes("if (isInternalIdentity(settings)) return { mode: 'hidden', missing: [] };"),
    'rosterBanner does not suppress itself in internal mode'
  );
  assert.ok(
    app.includes('const banner = rosterBanner(teamMembers, canEditWorkspace, appSettings);'),
    'app call site does not pass appSettings to rosterBanner'
  );
});

test('server-side save/sign authorization uses member.id in internal mode', () => {
  assert.ok(code.includes('function rosterMemberForId_(members, memberId) {'), 'rosterMemberForId_ missing');
  assert.ok(
    code.includes('function rosterMemberForActor_(members, actorId, actorEmail, identityMode) {'),
    'rosterMemberForActor_ missing'
  );
  assert.ok(
    code.includes('if (identityMode === \'internal\') return rosterMemberForId_(members, actorId);'),
    'rosterMemberForActor_ does not dispatch to id lookup'
  );
  assert.ok(
    code.includes(
      'function authorizeWorkspaceSave_(previous, payload, actorEmail, isOwner, ownerEmail, actorId, identityMode, ownerMemberId) {'
    ),
    'authorizeWorkspaceSave_ signature missing internal-mode args'
  );
  assert.ok(
    code.includes("const isInternalOwner = identityMode === 'internal' && !!ownerMemberId && !!member &&"),
    'isInternalOwner guard missing'
  );
  assert.ok(code.includes('payload && payload.teamMemberId'), 'actor id not forwarded on save path');
  assert.ok(code.includes("'google'"), 'identityMode fallback to google missing');
  assert.ok(code.includes('userEmail: actorLabel'), 'audit ledger not attributing internal actor');
});

test('saveWorkspaceState allows internal mode without Google email', () => {
  assert.ok(
    code.includes("const identityMode = (payload && payload.settings && payload.settings.identityMode) || 'google';"),
    'saveWorkspaceState does not read identityMode from payload'
  );
  assert.ok(code.includes('const actorId = payload && payload.teamMemberId;'), 'actorId not extracted');
  assert.ok(
    code.includes("if (!userEmail && !(identityMode === 'internal' && actorId))"),
    'saveWorkspaceState does not permit internal mode without Google email'
  );
});

test('internal-mode header picks a roster member and keeps the choice', () => {
  assert.ok(
    app.includes('const [selectedActorId, setSelectedActorId] = useState(() => {'),
    'selectedActorId state missing'
  );
  assert.ok(
    app.includes("localStorage.setItem('ffm-selected-actor', selectedId);"),
    'selected actor not persisted'
  );
  assert.ok(app.includes('{cloudSync.identityMode === \'internal\' ? ('), 'internal-mode header branch missing');
  assert.ok(
    app.includes(
      "title={translateMessage(language, 'shell.signingAs')}>{translateMessage(language, 'shell.signingAs')}"
    ),
    'Signing as label missing'
  );
  assert.ok(
    app.includes("aria-label={translateMessage(language, 'shell.signingAs')}"),
    'signing-as select missing label'
  );
});

test('every save carries teamMemberId when internal mode is active', () => {
  assert.ok(
    app.includes(
      'teamMemberId: (appSettings && appSettings.identityMode === \'internal\') ? selectedActorId : \'\''
    ),
    'teamMemberId not carried in internal mode payload'
  );
});

test('SettingsView offers an identity mode toggle and owner dropdown', () => {
  assert.ok(
    modules.includes("<h3 className={titleClass}>{tr('view.identityMode')}</h3>"),
    'Identity Mode section missing'
  );
  assert.ok(
    modules.includes("{ value: 'internal', label: t('settings.identityInternal') }"),
    'internal mode option missing'
  );
  assert.ok(
    modules.includes("onClick={() => onChange({ identityMode: option.value })}"),
    'identity mode toggle handler missing'
  );
  assert.ok(
    modules.includes("value={(settings && settings.ownerMemberId) || ''}"),
    'ownerMemberId dropdown missing'
  );
});

test('generated clients contain internal identity copy', () => {
  const copy = ['identityMode', 'teamMemberId', 'ownerMemberId', 'Signing as', 'Internal (no email)'];
  for (const [name, source] of [['Bundle.html', bundle], ['LocalPreview.html', preview]]) {
    for (const c of copy) {
      assert.ok(source.includes(c), `${name} is missing "${c}"`);
    }
  }
});
