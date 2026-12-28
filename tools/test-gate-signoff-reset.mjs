/**
 * Gate sign-off reset: every program and gate returns to Pending, every
 * signature returns to Pending, each dossier keeps at most two signers from the
 * approval matrix, and approval needs only those two signatures.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const codeSrc = readFileSync('Code.js', 'utf8');
const dataSrc = readFileSync('Part1_Data.html', 'utf8');
const appSrc = readFileSync('Part2_App.html', 'utf8');
const viewsSrc = readFileSync('Part3_ViewsA.html', 'utf8');
let failures = 0;

function check(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`FAIL ${name}: ${error.message}`);
  }
}

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} not found`);
  const end = /\r?\n}\r?\n/.exec(source.slice(start));
  assert.ok(end, `${name} has no closing brace`);
  return source.slice(start, start + end.index + end[0].length);
}

function arrowHandler(source, name) {
  const start = source.indexOf(`const ${name} = (`);
  assert.ok(start >= 0, `${name} not found`);
  const next = source.indexOf('\n  const ', start + 1);
  const end = next > start ? next : source.length;
  return source.slice(start, end);
}

const identityKey_ = (value) => String(value == null ? '' : value).trim().toLowerCase();
const gateSignoffResetData_ = new Function(
  'identityKey_',
  `${extractFunction(codeSrc, 'gateSignoffResetData_')}\nreturn gateSignoffResetData_;`
)(identityKey_);

const GATE_APPROVER_SLOTS = 2;
const helpers = new Function(
  'GATE_APPROVER_SLOTS',
  `${extractFunction(dataSrc, 'gateSignedApproverCount')}
   ${extractFunction(dataSrc, 'gateMissingSignatureCount')}
   return { gateSignedApproverCount, gateMissingSignatureCount };`
)(GATE_APPROVER_SLOTS);

check('reset clears statuses and signatures on all programs and gates and caps signers at two', () => {
  const data = {
    projects: [
      { id: 'P1', currentGateId: 'mbo', status: 'On Track' },
      { id: 'P2', currentGateId: 'prep', status: 'On Track' }
    ],
    gateRecords: {
      P1: {
        'ME11-RHS': {
          prep: {
            status: 'Approved',
            criteria: [{ id: 'c1', checked: true }],
            evidence: [{ label: 'EV', url: 'https://drive.google.com/x' }],
            auditLog: [{ actor: 'A', action: 'Approved & Locked' }],
            approvers: [
              { role: 'Engineering Manager', name: 'Horikawa', decision: 'Approved', remark: 'ok', updatedAt: '2026-11-20' },
              { role: 'Quality Manager', name: 'Panida', decision: 'Approved', remark: 'ok', updatedAt: '2026-11-20' },
              { role: 'Extra', name: 'Extra Signer', decision: 'Pending', remark: '', updatedAt: '' }
            ]
          },
          bbr: {
            status: 'In Review',
            criteria: [{ id: 'c2', checked: false }],
            evidence: [],
            auditLog: [],
            approvers: [
              { role: 'Program Leader', name: 'Saengtian', options: ['Saengtian'], decision: 'Conditional', remark: 'cond', updatedAt: '2026-11-21' },
              { role: 'Quality Head', name: 'Fujita', options: ['Fujita'], decision: 'Pending', remark: '', updatedAt: '' }
            ]
          }
        }
      },
      P2: {
        'ME11-LHS': {
          pbr: {
            status: 'Blocked',
            criteria: [],
            evidence: [],
            auditLog: [],
            approvers: [{ role: 'Engineering Manager', name: 'Horikawa', decision: 'Rejected', remark: 'hold', updatedAt: '2026-11-22' }]
          }
        }
      }
    },
    tasks: [{ id: 'T1', title: 'Keep me' }],
    settings: {
      gateApprovers: { prep: ['TM-01', 'TM-14'] }
    },
    teamMembers: [
      { id: 'TM-01', name: 'Horikawa', role: 'Engineering Manager' },
      { id: 'TM-14', name: 'Panida', role: 'Quality Head' }
    ]
  };
  const result = gateSignoffResetData_(data, data.settings, data.teamMembers);
  const records = result.data.gateRecords;

  assert.equal(records.P1['ME11-RHS'].prep.status, 'Pending');
  assert.equal(records.P1['ME11-RHS'].bbr.status, 'Pending');
  assert.equal(records.P2['ME11-LHS'].pbr.status, 'Pending');
  for (const dossier of [
    records.P1['ME11-RHS'].prep,
    records.P1['ME11-RHS'].bbr,
    records.P2['ME11-LHS'].pbr
  ]) {
    assert.ok(dossier.approvers.length <= 2, 'more than two signers remain');
    for (const approver of dossier.approvers) {
      assert.equal(approver.decision, 'Pending');
      assert.equal(approver.remark, '');
      assert.equal(approver.updatedAt, '');
    }
  }
  assert.deepEqual(
    records.P1['ME11-RHS'].prep.approvers.map((a) => a.name),
    ['Horikawa', 'Panida'],
    'the approval matrix pair should fill both slots'
  );
  assert.deepEqual(
    records.P1['ME11-RHS'].bbr.approvers.map((a) => a.name),
    ['Saengtian', 'Fujita'],
    'a gate with no matrix entry should keep its first two existing signers'
  );
  assert.equal(records.P2['ME11-LHS'].pbr.approvers.length, 1, 'a lone signer is not invented');
  assert.equal(result.changed, true, 'a status or signature change must mark the reset as changed');
  assert.equal(result.warnings.length, 1, 'a gate with one signer must warn');
  assert.match(result.warnings[0], /pbr has 1 signer\(s\)/);
  assert.equal(result.data.projects[0].currentGateId, 'prep');
  assert.equal(result.data.projects[1].currentGateId, 'prep');
  assert.equal(records.P1['ME11-RHS'].prep.criteria[0].checked, true, 'criteria must stay');
  assert.equal(records.P1['ME11-RHS'].prep.evidence[0].url, 'https://drive.google.com/x', 'evidence must stay');
  assert.equal(records.P1['ME11-RHS'].prep.auditLog.length, 1, 'audit log must stay');
  assert.deepEqual(result.data.tasks, data.tasks, 'other slices must stay');
  assert.equal(result.stats.statusesReset, 3);
  assert.equal(result.stats.signaturesCleared, 4);
  assert.equal(result.stats.approversRemoved, 1);
  assert.equal(data.gateRecords.P1['ME11-RHS'].prep.status, 'Approved', 'input data must not be mutated');
});

check('pending signer name or role changes from the approval matrix count as a real reset change', () => {
  const data = {
    projects: [{ id: 'P1', currentGateId: 'prep' }],
    gateRecords: {
      P1: {
        'ME11-RHS': {
          prep: {
            status: 'Pending',
            criteria: [],
            evidence: [],
            auditLog: [],
            approvers: [
              { role: 'Engineering Manager', name: 'Wrong Name One', decision: 'Pending', remark: '', updatedAt: '' },
              { role: 'Wrong Role Two', name: 'Panida', decision: 'Pending', remark: '', updatedAt: '' }
            ]
          },
          bbr: {
            status: 'Pending',
            criteria: [],
            evidence: [],
            auditLog: [],
            approvers: [
              { role: 'Legacy Role', name: 'Horikawa', decision: 'Pending', remark: '', updatedAt: '' },
              { role: 'Quality Head', name: 'Panida', decision: 'Pending', remark: '', updatedAt: '' }
            ]
          }
        }
      }
    },
    settings: { gateApprovers: { prep: ['TM-01', 'TM-14'], bbr: ['TM-01', 'TM-14'] } },
    teamMembers: [
      { id: 'TM-01', name: 'Horikawa', role: 'Engineering Manager' },
      { id: 'TM-14', name: 'Panida', role: 'Quality Head' }
    ]
  };
  const result = gateSignoffResetData_(data, data.settings, data.teamMembers);
  const records = result.data.gateRecords.P1['ME11-RHS'];
  assert.deepEqual(
    records.prep.approvers.map((a) => `${a.role}|${a.name}`),
    ['Engineering Manager|Horikawa', 'Quality Head|Panida'],
    'pending signer names and roles must follow the approval matrix'
  );
  assert.deepEqual(
    records.bbr.approvers.map((a) => `${a.role}|${a.name}`),
    ['Engineering Manager|Horikawa', 'Quality Head|Panida'],
    'pending signer roles must follow the approval matrix'
  );
  assert.equal(result.stats.signerSlotsChanged, 3, 'name and role changes in pending slots must be counted');
  assert.equal(result.changed, true, 'signer slot changes must mark the reset as changed');
  assert.equal(result.stats.statusesReset, 0);
  assert.equal(result.stats.signaturesCleared, 0);
  assert.equal(result.stats.approversRemoved, 0);
  assert.equal(result.stats.currentGatesReset, 0);
  const resetFn = extractFunction(codeSrc, 'resetGateSignoffsToPending');
  assert.ok(resetFn.includes('if (!reset.changed)'), 'the server reset must use the helper changed flag');
  const again = gateSignoffResetData_(result.data, result.data.settings, result.data.teamMembers);
  assert.equal(again.changed, false, 'second reset must be unchanged');
  assert.equal(again.stats.signerSlotsChanged, 0, 'reset must be a no-op after slots match the matrix');
  assert.equal(
    again.stats.statusesReset + again.stats.signaturesCleared + again.stats.approversRemoved +
      again.stats.currentGatesReset + again.stats.signerSlotsChanged,
    0,
    'second reset must find no changes'
  );
});

check('server reset is owner-only, snapshots first, archives the old revision and leaves SignOffLog append-only', () => {
  const resetFn = extractFunction(codeSrc, 'resetGateSignoffsToPending');
  for (const token of [
    'requireSaveActorEmail_(getActiveUserEmail_())',
    'isSpreadsheetOwner_(ss, userEmail)',
    'LockService.getScriptLock()',
    'gateSignoffResetData_(state.data',
    'backupFolder_()',
    'folder.createFile(',
    'archiveStateRevision_(ss, prevRevision, previousRows)',
    "'GATE_SIGNOFF_RESET'",
    'writeStateRows(rows)',
    'syncMirrorSheets_(ss, nextData)'
  ]) {
    assert.ok(resetFn.includes(token), `reset function is missing ${token}`);
  }
  assert.ok(!resetFn.includes('appendSignOffLedger'), 'reset must not edit the append-only SignOffLog');
  assert.match(codeSrc, /\.addItem\('Reset Gate Sign-offs to Pending \(owner\)…', 'resetGateSignoffsFromMenu_'\)/);
  const menuFn = extractFunction(codeSrc, 'resetGateSignoffsFromMenu_');
  assert.ok(menuFn.includes('ui.ButtonSet.YES_NO'), 'menu reset must ask for confirmation');
  assert.ok(menuFn.includes('resetGateSignoffsToPending()'));
});

check('approval needs two signatures and no third signer row can be added', () => {
  assert.equal(helpers.gateSignedApproverCount([{ decision: 'Approved' }, { decision: 'Pending' }]), 1);
  assert.equal(helpers.gateMissingSignatureCount([{ decision: 'Approved' }, { decision: 'Pending' }]), 1);
  assert.equal(helpers.gateSignedApproverCount([{ decision: 'Approved' }, { decision: 'Conditional' }, { decision: 'Pending' }]), 2);
  assert.equal(helpers.gateMissingSignatureCount([{ decision: 'Approved' }, { decision: 'Conditional' }, { decision: 'Pending' }]), 0);
  assert.equal(helpers.gateSignedApproverCount([{ decision: 'Approved' }, { decision: 'Conditional' }, { decision: 'Approved' }]), 2, 'extra legacy signatures are capped at two');
  assert.equal(helpers.gateMissingSignatureCount([{ decision: 'Approved' }, { decision: 'Conditional' }, { decision: 'Approved' }]), 0);

  const finalize = arrowHandler(appSrc, 'handleFinalizeGate');
  assert.ok(finalize.includes('gateSignedApproverCount(gate.approvers) >= GATE_APPROVER_SLOTS'));
  assert.ok(!finalize.includes('gate.approvers.every('), 'the old all-signers rule must be gone');

  const addApprover = arrowHandler(appSrc, 'handleAddApprover');
  assert.ok(addApprover.includes('length >= GATE_APPROVER_SLOTS'), 'adding a third signer must be refused');

  const gateView = extractFunction(viewsSrc, 'GateSignOffView');
  assert.ok(gateView.includes('gateMissingSignatureCount(dossier.approvers)'));
  assert.ok(gateView.includes('const signerSlotsFull'));
  assert.ok(gateView.includes('disabled={scopeLocked || signerSlotsFull}'));
  assert.ok(gateView.includes("tr('gate.signoff.row.max', { n: GATE_APPROVER_SLOTS })"));
  assert.ok(gateView.includes('validKeys.length * GATE_APPROVER_SLOTS'));
});

check('the max-signers label exists in English, Thai and Japanese', () => {
  const start = dataSrc.indexOf('const LANGUAGE_MESSAGES = {');
  const end = dataSrc.indexOf('\n};', start);
  const table = new Function(`return ${dataSrc.slice(start + 'const LANGUAGE_MESSAGES = '.length, end + 2)}`)();
  for (const language of ['en', 'th', 'ja']) {
    assert.ok(table[language]['gate.signoff.row.max'], `${language} is missing gate.signoff.row.max`);
  }
  assert.notEqual(table.th['gate.signoff.row.max'], table.en['gate.signoff.row.max']);
  assert.notEqual(table.ja['gate.signoff.row.max'], table.en['gate.signoff.row.max']);
});

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall gate sign-off reset checks passed');
