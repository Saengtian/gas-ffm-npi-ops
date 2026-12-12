import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(ROOT, 'Code.js'), 'utf8');
const api = new Function(src + '\nreturn {' +
  'TEAM_MASTER_TAB: typeof TEAM_MASTER_TAB !== "undefined" ? TEAM_MASTER_TAB : null,' +
  'TEAM_MASTER_HEADERS: typeof TEAM_MASTER_HEADERS !== "undefined" ? TEAM_MASTER_HEADERS : null,' +
  'teamAssignmentRows_: typeof teamAssignmentRows_ !== "undefined" ? teamAssignmentRows_ : null' +
  '};')();

function test(name, fn) {
  try { fn(); console.log(`PASS ${name}`); }
  catch (err) { console.error(`FAIL ${name}: ${err.message}`); process.exitCode = 1; }
}

const payload = {
  teamMembers: [
    { id: 'TM-01', name: 'Boss', role: 'Engineering Manager', reportsTo: '', email: '', products: [], externalProducts: [] },
    { id: 'TM-02', name: 'PL One', role: 'Program Leader', reportsTo: 'TM-01', email: 'pl@example.com', products: ['X4152', ' x4152 '], externalProducts: ['MacMini'] },
    { id: 'TM-03', name: 'PE Two', role: 'NPI Engineer', reportsTo: 'TM-01', email: '', products: [], externalProducts: [] }
  ],
  products: [
    { model: 'X4152', pl: 'TM-02', pe: 'TM-03' },
    { model: ' x4152 ', pl: 'TM-02', pe: '' },
    { model: 'X9999', pl: 'GHOST', pe: '' }
  ],
  projects: [{ id: 'P1', model: 'X4152' }, { id: 'P2', model: 'x4152' }]
};

test('tab name and headers are the agreed nine columns', () => {
  assert.equal(api.TEAM_MASTER_TAB, 'TeamProductMaster');
  assert.deepEqual(api.TEAM_MASTER_HEADERS, [
    'MemberID', 'Name', 'Role', 'ReportsTo', 'Email',
    'Model', 'AssignmentSource', 'AssignmentType', 'ProgramCount'
  ]);
});

test('a member with no assignment still appears once as None', () => {
  const rows = api.teamAssignmentRows_(payload);
  assert.deepEqual(rows.find((r) => r[0] === 'TM-01'),
    ['TM-01', 'Boss', 'Engineering Manager', '', '', '', 'None', '', 0]);
});

test('external products are listed with zero programs', () => {
  const rows = api.teamAssignmentRows_(payload);
  assert.deepEqual(rows.find((r) => r[0] === 'TM-02' && r[7] === 'External'),
    ['TM-02', 'PL One', 'Program Leader', 'Boss', 'pl@example.com', 'MacMini', 'TeamRoster', 'External', 0]);
});

test('roster and Product Master rows are both emitted, with duplicate keys collapsed', () => {
  const rows = api.teamAssignmentRows_(payload);
  const owned = rows.filter((r) => r[0] === 'TM-02' && r[7] === 'Owned');
  const pl = rows.filter((r) => r[0] === 'TM-02' && r[7] === 'PL');
  assert.equal(owned.length, 1);
  assert.equal(pl.length, 1);
  assert.deepEqual(owned[0], ['TM-02', 'PL One', 'Program Leader', 'Boss', 'pl@example.com', 'X4152', 'TeamRoster', 'Owned', 2]);
  assert.deepEqual(pl[0], ['TM-02', 'PL One', 'Program Leader', 'Boss', 'pl@example.com', 'X4152', 'ProductMaster', 'PL', 2]);
});

test('a deleted member named as PL/PE is ignored', () => {
  const rows = api.teamAssignmentRows_(payload);
  assert.equal(rows.some((r) => r[0] === 'GHOST'), false);
  assert.equal(rows.some((r) => r[5] === 'X9999'), false);
});

test('missing or malformed slices produce no rows', () => {
  assert.deepEqual(api.teamAssignmentRows_({}), []);
  assert.deepEqual(api.teamAssignmentRows_({ teamMembers: [{ id: 'T', name: 'Solo' }], products: null, projects: 'bad' }),
    [['T', 'Solo', '', '', '', '', 'None', '', 0]]);
});

test('the tab is created and rebuilt through the existing mirror path', () => {
  assert.match(src, /const TEAM_MASTER_TAB = 'TeamProductMaster'/);
  assert.match(src, /\['Projects', 'Tasks', 'ProductionRecords', 'MasterSpecs', 'Holidays', 'CpkRecords', 'CostProjects', 'CustomerFeedback', 'InternalFACA', TEAM_MASTER_TAB\]/);
  assert.match(src, /if \(Array\.isArray\(payload\.teamMembers\)\) \{\s*writeTable\(TEAM_MASTER_TAB, TEAM_MASTER_HEADERS, teamAssignmentRows_\(payload\)\);\s*\}/);
  assert.match(src, /dataRows\.map\(safeSheetRow_\)/);
  assert.match(src, /TeamProductMaster/); // architecture comment list
});
