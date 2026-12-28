/**
 * Rendered check for Gate Sign-Off: Add Sign-Off Row is disabled once a gate
 * has two signers, and Approve & Lock is available after two signatures when
 * every exit criterion is done.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1440, height: 1000 };

const PROJECT = {
  id: 'PRJ-TEST-1',
  model: 'X4151',
  phase: 'EVT',
  side: 'RHS',
  status: 'On Track',
  buildMatrix: [
    {
      config: 'ME11',
      side: 'RHS',
      apnRev: '610-00943 / Rev.0',
      code7E: '0001UXH',
      fbu: 1,
      main: 1,
      rel: 0,
      mbo: 0,
      iqc: 0,
      ipqc: 0,
      ort: 0,
      estYieldLoss: 0,
      parts: [],
      vendors: ''
    }
  ]
};

const PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  const tr = FFM.tr;
  const labels = {
    add: tr('gate.signoff.row.add'),
    maxTitle: tr('gate.signoff.row.max', { n: 2 }),
    approve: tr('gate.approveLock'),
    approveTitle: tr('gate.approveLockTitle', { ready: 1, selected: 1 }),
    blocking: tr('gate.blocking')
  };
  const lines = (dossier) => ({ 'PRJ-TEST-1': { 'ME11-RHS': { prep: dossier } } });
  const doneCriteria = [
    { id: 'c1', label: 'Design review closed', category: 'Governance', checked: true },
    { id: 'c2', label: 'Readiness evidence checked', category: 'Governance', checked: true }
  ];
  const mountGate = async (dossier) => {
    const finalized = [];
    const added = [];
    FFM.mount('GateSignOffView', {
      projects: ${JSON.stringify([PROJECT])},
      selectedProject: ${JSON.stringify(PROJECT)},
      onSelectProject: () => {},
      globalSide: 'RHS',
      selectedLineKey: 'ME11-RHS',
      selectedLineKeys: ['ME11-RHS'],
      onUpdateSelectedLines: () => {},
      selectedGateId: 'prep',
      onSelectGate: () => {},
      gateRecords: lines(dossier),
      scheduleOverrides: {},
      tasks: [],
      onToggleCriterion: () => {},
      onAddCriterion: () => {},
      onDeleteCriterion: () => {},
      onAddApprover: (...args) => added.push(args),
      onDeleteApprover: () => {},
      onOpenSignOffModal: () => {},
      onFinalizeGate: (...args) => finalized.push(args),
      onAddEvidence: () => {},
      onOpenGate: () => {},
      onSelectTask: () => {}
    });
    await sleep(300);
    const buttons = [...document.querySelectorAll('button')];
    const textOf = (button) => (button.innerText || '').replace(/\\s+/g, ' ').trim();
    const add = buttons.find((button) => textOf(button) === labels.add);
    const approve = buttons.find((button) => textOf(button).startsWith(labels.approve));
    const blocking = buttons.find((button) => textOf(button) === labels.blocking);
    return { add, approve, blocking, added, finalized };
  };

  // Two signers, all exit criteria done: the signer list is full and release is ready.
  const full = await mountGate({
    status: 'In Review',
    targetDate: '2026-12-30',
    criteria: doneCriteria,
    approvers: [
      { role: 'Engineering Manager', name: 'Horikawa', options: ['Horikawa'], decision: 'Approved', remark: 'Ready', updatedAt: '2026-12-20' },
      { role: 'QA Manager', name: 'Panida', options: ['Panida'], decision: 'Approved', remark: 'Ready', updatedAt: '2026-12-21' }
    ],
    evidence: [],
    auditLog: []
  });
  const twoSigner = {
    addFound: Boolean(full.add),
    addDisabled: Boolean(full.add && full.add.disabled),
    addTitle: full.add ? full.add.getAttribute('title') || '' : '',
    approveFound: Boolean(full.approve),
    approveDisabled: Boolean(full.approve && full.approve.disabled),
    approveTitle: full.approve ? full.approve.getAttribute('title') || '' : '',
    blockingFound: Boolean(full.blocking)
  };
  if (full.add) full.add.click();
  await sleep(120);
  twoSigner.addCalls = full.added.length;
  if (full.approve) full.approve.click();
  await sleep(120);
  twoSigner.finalized = full.finalized;
  FFM.unmount();

  // One signature, all exit criteria done: the gate is not ready yet.
  const partial = await mountGate({
    status: 'In Review',
    targetDate: '2026-12-30',
    criteria: doneCriteria,
    approvers: [
      { role: 'Engineering Manager', name: 'Horikawa', options: ['Horikawa'], decision: 'Approved', remark: 'Ready', updatedAt: '2026-12-20' }
    ],
    evidence: [],
    auditLog: []
  });
  const oneSigner = {
    addFound: Boolean(partial.add),
    addDisabled: Boolean(partial.add && partial.add.disabled),
    approveFound: Boolean(partial.approve),
    blockingFound: Boolean(partial.blocking)
  };
  FFM.unmount();

  return { labels, twoSigner, oneSigner, errors: FFM.errors.slice(0, 3) };
})()`;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

let browser = null;
let server = null;
try {
  const harness = await buildHarness(['GateSignOffView']);
  server = createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(harness);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  browser = await startBrowser(VIEWPORT);
  await browser.navigate(`http://127.0.0.1:${server.address().port}/`);
  const result = await browser.evaluate(PROBE);
  if (result.errors?.length) throw new Error(`console errors: ${result.errors.join(' | ')}`);

  test('Add Sign-Off Row is disabled when a gate has two signers', () => {
    assert.equal(result.labels.add, 'Add Sign-Off Row');
    assert.equal(result.twoSigner.addFound, true, 'the Add Sign-Off Row button is missing');
    assert.equal(result.twoSigner.addDisabled, true, 'Add Sign-Off Row is enabled with two signers');
    assert.equal(
      result.twoSigner.addTitle,
      result.labels.maxTitle,
      `the disabled button title read "${result.twoSigner.addTitle}"`
    );
    assert.equal(result.twoSigner.addCalls, 0, 'clicking the disabled button still added a signer');
  });

  test('Approve & Lock is available after two signatures when exit criteria are done', () => {
    assert.equal(result.labels.approve, 'Approve & Lock');
    assert.equal(result.twoSigner.approveFound, true, 'the Approve & Lock button is missing');
    assert.equal(result.twoSigner.approveDisabled, false, 'Approve & Lock is disabled');
    assert.equal(
      result.twoSigner.approveTitle,
      result.labels.approveTitle,
      `the button title read "${result.twoSigner.approveTitle}"`
    );
    assert.equal(result.twoSigner.blockingFound, false, 'the blocking-release control is shown instead');
    assert.deepEqual(
      result.twoSigner.finalized,
      [['PRJ-TEST-1', ['ME11-RHS'], 'prep']],
      'clicking Approve & Lock did not request the gate for the ready line'
    );
  });

  test('one signature keeps the gate short of Approve & Lock', () => {
    assert.equal(result.oneSigner.addFound, true, 'the Add Sign-Off Row button is missing');
    assert.equal(result.oneSigner.addDisabled, false, 'Add Sign-Off Row is disabled with one signer');
    assert.equal(result.oneSigner.approveFound, false, 'Approve & Lock appears with only one signature');
    assert.equal(result.oneSigner.blockingFound, true, 'the blocking-release control is missing');
  });
} catch (error) {
  console.error(`FAIL rendered gate sign-off: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
  if (server) {
    server.close();
    if (server.closeAllConnections) server.closeAllConnections();
  }
}
