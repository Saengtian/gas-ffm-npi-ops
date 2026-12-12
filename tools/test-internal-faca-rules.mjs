import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const part1Src = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found`);
  const end = src.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return src.slice(start, end + 2);
}

const block = part1Src.split('// >>> internal-faca-rules')[1]?.split('// <<< internal-faca-rules')[0];
assert.ok(block, 'internal FACA rules block is missing');
const api = new Function(`
${extractFunction(part1Src, 'csvText')}
${block}
return { INTERNAL_FACA_STATUSES, INTERNAL_FACA_SEVERITIES, INTERNAL_FACA_RISKS,
  normalizeFailureMode, nextInternalFacaId, findOpenInternalFaca,
  registerInternalFacaFromRecord, buildInternalFacaRecord, internalFacaStats, internalFacaCsv };
`)();

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

const record = {
  id: 'REC-X3082-0001', model: 'X3082', phase: 'EVT', station: 'Fan Assembly',
  config: 'ME11', side: 'RHS', date: '2026-12-01',
  defectItems: [
    { id: 'd1', mode: 'Solder bridge', falloutQty: 10, salvageQty: 2 },
    { id: 'd2', mode: 'Void', falloutQty: 0, salvageQty: 0 }
  ]
};

check('status, severity and risk vocabularies are pinned', () => {
  assert.deepEqual(api.INTERNAL_FACA_STATUSES, ['Open', 'In Progress', 'Pending Verification', 'Closed', 'Blocked']);
  assert.deepEqual(api.INTERNAL_FACA_SEVERITIES, ['Critical', 'Major', 'Minor']);
  assert.deepEqual(api.INTERNAL_FACA_RISKS, ['High', 'Medium', 'Low']);
});

check('failure modes normalize case and repeated spaces', () => {
  assert.equal(api.normalizeFailureMode('  Solder   bridge '), 'solder bridge');
});

check('IDs use the record year, three digits, and scan id and display id', () => {
  assert.equal(api.nextInternalFacaId([], '2026-12-01'), 'IFACA-26-001');
  const cases = [
    { id: 'IFACA-26-001', facaId: 'IFACA-26-001' },
    { id: 'IFACA-26-003', facaId: 'IFACA-26-009' }
  ];
  assert.equal(api.nextInternalFacaId(cases, '2026-12-05'), 'IFACA-26-010');
});

check('registration creates one case per qualifying defect and skips zero quantities', () => {
  const out = api.registerInternalFacaFromRecord([], record);
  assert.equal(out.cases.length, 1);
  assert.equal(out.createdIds.length, 1);
  const c = out.cases[0];
  assert.equal(c.model, 'X3082');
  assert.equal(c.failure, 'Solder bridge');
  assert.equal(c.status, 'Open');
  assert.equal(c.severity, 'Major');
  assert.equal(c.riskLevel, 'Medium');
  assert.deepEqual(c.sourceRecordIds, ['REC-X3082-0001']);
  assert.equal(c.dateOpened, '2026-12-01');
  assert.equal(c.firstSeen, '2026-12-01');
  assert.equal(c.lastSeen, '2026-12-01');
  assert.equal(c.station, 'Fan Assembly');
  assert.equal(c.config, 'ME11');
  assert.equal(c.side, 'RHS');
});

check('a second record appends to the open case and keeps analysis untouched', () => {
  const first = api.registerInternalFacaFromRecord([], record);
  const analysed = first.cases.map((c) => ({ ...c, rootCause: 'Flux', action: 'Fix nozzle', responsibility: 'A', status: 'In Progress' }));
  const second = { ...record, id: 'REC-X3082-0002', date: '2026-12-03' };
  const out = api.registerInternalFacaFromRecord(analysed, second);
  assert.equal(out.cases.length, 1);
  assert.deepEqual(out.cases[0].sourceRecordIds, ['REC-X3082-0001', 'REC-X3082-0002']);
  assert.equal(out.cases[0].lastSeen, '2026-12-03');
  assert.equal(out.cases[0].rootCause, 'Flux');
  assert.equal(out.cases[0].responsibility, 'A');
  assert.equal(out.cases[0].status, 'In Progress');
});

check('re-saving the same record is idempotent', () => {
  const first = api.registerInternalFacaFromRecord([], record);
  const again = api.registerInternalFacaFromRecord(first.cases, record);
  assert.equal(again.cases.length, 1);
  assert.equal(again.createdIds.length, 0);
  assert.deepEqual(again.cases[0].sourceRecordIds, ['REC-X3082-0001']);
});

check('a closed case does not absorb a new occurrence', () => {
  const first = api.registerInternalFacaFromRecord([], record);
  const closed = first.cases.map((c) => ({ ...c, status: 'Closed', closedDate: '2026-12-02' }));
  const next = { ...record, id: 'REC-X3082-0002', date: '2026-12-03' };
  const out = api.registerInternalFacaFromRecord(closed, next);
  assert.equal(out.cases.length, 2);
  const fresh = out.cases.find((c) => c.id !== closed[0].id);
  assert.equal(fresh.status, 'Open');
  assert.equal(fresh.recurrenceOf, closed[0].id);
  assert.deepEqual(fresh.sourceRecordIds, ['REC-X3082-0002']);
});

check('re-saving the source record of a closed case does not create a recurrence', () => {
  const first = api.registerInternalFacaFromRecord([], record);
  const closed = first.cases.map((c) => ({ ...c, status: 'Closed' }));
  const again = api.registerInternalFacaFromRecord(closed, record);
  assert.equal(again.cases.length, 1);
});

check('model and mode matching is case-insensitive and ignores Closed cases', () => {
  const cases = [
    { id: 'IFACA-26-001', model: 'X3082', failure: 'Solder  BRIDGE', status: 'Closed' },
    { id: 'IFACA-26-002', model: 'x3082', failure: 'solder bridge', status: 'Open' }
  ];
  assert.equal(api.findOpenInternalFaca(cases, 'X3082', 'Solder Bridge').id, 'IFACA-26-002');
  assert.equal(api.findOpenInternalFaca([cases[0]], 'X3082', 'Solder bridge'), null);
});

check('form normalization trims, defaults and sets closed date', () => {
  const clean = api.buildInternalFacaRecord(
    { model: ' x3082 ', failure: ' Solder  bridge ', status: 'Closed' },
    null, [], '2026-12-12'
  );
  assert.equal(clean.id, 'IFACA-26-001');
  assert.equal(clean.model, 'X3082');
  assert.equal(clean.failure, 'Solder  bridge');
  assert.equal(clean.status, 'Closed');
  assert.equal(clean.closedDate, '2026-12-12');
  assert.equal(clean.severity, 'Major');
  assert.equal(clean.riskLevel, 'Medium');
  assert.deepEqual(clean.sourceRecordIds, []);

  const reopened = api.buildInternalFacaRecord({ status: 'Open' }, clean, [clean], '2026-12-13');
  assert.equal(reopened.id, clean.id);
  assert.equal(reopened.closedDate, '');
});

check('stats count open (not Closed), high risk open, blocked and closed', () => {
  const stats = api.internalFacaStats([
    { status: 'Open', riskLevel: 'High' },
    { status: 'In Progress', riskLevel: 'Low' },
    { status: 'Blocked', riskLevel: 'High' },
    { status: 'Closed', riskLevel: 'High' }
  ]);
  assert.deepEqual(stats, { total: 4, open: 3, highRisk: 2, blocked: 1, closed: 1 });
});

check('CSV has the pinned header, source ids and formula-safe cells', () => {
  const cases = [{ id: 'IFACA-26-001', facaId: 'IFACA-26-001', dateOpened: '2026-12-01', model: 'X3082', failure: '=cmd', severity: 'Major', riskLevel: 'High', rootCause: 'Flux', action: 'Fix', responsibility: 'A', status: 'Open', dueDate: '', closedDate: '', verification: '', driveLink: '', sourceRecordIds: ['REC-1'] }];
  const csv = api.internalFacaCsv(cases);
  assert.ok(csv.startsWith('FACA ID,Date,Model,Failure,Severity,Risk,RootCause,Action,Responsibility,Status,DueDate,ClosedDate,Verification,DriveLink,SourceRecords'));
  assert.ok(csv.includes('REC-1'));
  assert.ok(csv.includes("'=cmd"));
});

console.log(`test-internal-faca-rules: ${passed} checks passed`);
