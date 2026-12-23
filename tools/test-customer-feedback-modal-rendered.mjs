/**
 * Rendered check for the Edit Customer Feedback modal: MO Build and Build Config
 * are free inputs and do not change with the model phase or each other.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8').replace(/\r\n/g, '\n');

function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found`);
  const end = source.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return source.slice(start, end + 2);
}
const constStart = source.indexOf('const ACTIVE_NPI_MODELS =');
const constEnd = source.indexOf(';', constStart) + 1;
const canonical = new Function(
  `${source.slice(constStart, constEnd)}
${extractFunction('isActiveNpiModel')}
${extractFunction('canonicalProgramPhase')}
${extractFunction('withCanonicalModelPhase')}
return { withCanonicalModelPhase };`
)();
const loaded = canonical.withCanonicalModelPhase({
  id: 'CF-1', model: 'X3784', phase: 'DVT', build: 'MO', buildConfig: 'PILOT-A'
});
assert.equal(loaded.phase, 'MP', 'a non-active model still gets the MP phase');
assert.equal(loaded.build, 'MO', 'load keeps the typed build for a non-active model');
assert.equal(loaded.buildConfig, 'PILOT-A', 'load keeps the typed build config for a non-active model');

const VIEWPORT = { width: 1280, height: 900 };

const PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  const result = {};
  const submitted = [];
  const baseItem = {
    id: 'CF-26-09', location: 'QSMC', feedbackDate: '2026-12-20', facaNo: '',
    severity: 'Major', model: 'X3784', familyGroup: 'MacMini', dateCode: '2647',
    build: 'MO', phase: 'MP', buildConfig: 'PILOT-A', side: 'Single',
    issueCategory: 'Function', issueItem: 'No spin', ngQty: 1, rtvDate: '',
    category: 'FA', eightD: { d1d3: 'Open', d4: 'Open', d5: 'Open', d6: 'Open', d7: 'Open', d8: 'Open' },
    nmbStatus: 'Open', customerStatus: 'Open', remark: '', driveLink: ''
  };
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const typeInto = async (element, value) => {
    element.focus();
    setter.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(80);
  };

  // 1. Edit modal shows the stored values in free inputs.
  FFM.mount('CustomerFeedbackModal', {
    initialItem: baseItem,
    onClose: () => {},
    onSubmit: (form) => submitted.push(form)
  });
  await sleep(250);
  const buildInput = document.querySelector('input[aria-label="MO Build"]');
  const configInput = document.querySelector('input[aria-label="Build Config"]');
  result.buildTag = buildInput ? buildInput.tagName.toLowerCase() : null;
  result.configTag = configInput ? configInput.tagName.toLowerCase() : null;
  result.buildBefore = buildInput ? buildInput.value : null;
  result.configBefore = configInput ? configInput.value : null;
  result.noBuildSelect = ![...document.querySelectorAll('[role="dialog"] select')].some((s) =>
    [...s.options].every((o) => o.value === 'NPI' || o.value === 'MP')
  );

  // 2. Type a new build and build config with a non-active model.
  await typeInto(buildInput, 'MO-Line2');
  await typeInto(configInput, 'DVT-Custom');
  result.buildAfter = buildInput.value;
  result.configAfter = configInput.value;
  [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Update Case').click();
  await sleep(150);
  result.edited = submitted.length ? {
    build: submitted[0].build,
    buildConfig: submitted[0].buildConfig,
    phase: submitted[0].phase,
    model: submitted[0].model
  } : null;
  result.editErrors = FFM.errors.slice(0, 2);
  FFM.unmount();

  // 3. New feedback modal lets the reader type any build and build config.
  FFM.mount('CustomerFeedbackModal', {
    initialItem: null,
    onClose: () => {},
    onSubmit: (form) => submitted.push(form)
  });
  await sleep(250);
  const newBuild = document.querySelector('input[aria-label="MO Build"]');
  const newConfig = document.querySelector('input[aria-label="Build Config"]');
  await typeInto(newBuild, 'MO');
  await typeInto(newConfig, 'EVT-X');
  await typeInto(document.querySelector('input[aria-label="Issue Item"]'), 'Buzzing noise');
  [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Log Feedback').click();
  await sleep(150);
  result.created = submitted[1] ? { build: submitted[1].build, buildConfig: submitted[1].buildConfig } : null;
  result.newErrors = FFM.errors.slice(0, 2);
  FFM.unmount();

  // 4. Customer Feedback NPI/MP split follows the model portfolio, not MO Build.
  const caseRow = (id, model, build) => ({
    id, no: 1, location: 'QSMC', feedbackDate: '2026-12-20', facaNo: '',
    severity: 'Major', model, familyGroup: 'MB14"', dateCode: '2647',
    build, phase: 'EVT', buildConfig: 'EVT', side: 'RHS & LHS',
    issueCategory: 'Function', issueItem: 'No spin', ngQty: 1, rtvDate: '',
    category: 'FA', eightD: { d1d3: 'Open', d4: 'Open', d5: 'Open', d6: 'Open', d7: 'Open', d8: 'Open' },
    nmbStatus: 'Open', customerStatus: 'Open', remark: '', driveLink: ''
  });
  FFM.mount('CustomerFeedbackView', {
    items: [
      caseRow('CF-A', 'X4151', 'MO'),
      caseRow('CF-B', 'X3784', 'NPI'),
      caseRow('CF-C', 'X4151', 'MP')
    ],
    onOpenNew: () => {}, onEdit: () => {}, onDelete: () => {}, onToggle8D: () => {},
    onUpdateStatus: () => {}, onImportFile: () => {}
  });
  await sleep(300);
  result.portfolioSplit = document.body.textContent.replace(/\s+/g, ' ');
  result.viewErrors = FFM.errors.slice(0, 2);
  FFM.unmount();
  return result;
})()`;

const harness = await buildHarness(['CustomerFeedbackModal', 'CustomerFeedbackView']);
const server = createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(harness);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await startBrowser(VIEWPORT).catch((error) => {
  console.error(`FAIL rendered feedback build inputs: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    console.log('SKIP rendered feedback build inputs: no Chrome or Edge found on this machine');
  } else {
    await browser.navigate(url);
    const result = await browser.evaluate(PROBE);
    assert.ok(!result.error, result.error || 'probe failed');
    assert.equal(result.buildTag, 'input', 'MO Build is a free text input');
    assert.equal(result.configTag, 'input', 'Build Config is a free text input');
    assert.equal(result.noBuildSelect, true, 'there is no NPI/MP build select');
    assert.equal(result.buildBefore, 'MO', 'edit shows the stored build');
    assert.equal(result.configBefore, 'PILOT-A', 'edit shows the stored build config');
    assert.equal(result.buildAfter, 'MO-Line2', 'MO Build keeps what was typed');
    assert.equal(result.configAfter, 'DVT-Custom', 'Build Config keeps what was typed');
    assert.deepEqual(result.edited, {
      build: 'MO-Line2',
      buildConfig: 'DVT-Custom',
      phase: 'MP',
      model: 'X3784'
    }, 'save returns the typed build and build config');
    assert.deepEqual(result.editErrors, [], 'edit modal renders without errors');
    assert.deepEqual(result.created, { build: 'MO', buildConfig: 'EVT-X' }, 'new feedback saves typed build values');
    assert.deepEqual(result.newErrors, [], 'new feedback modal renders without errors');
    assert.match(result.portfolioSplit, /NPI:\s*2\s*·\s*MP:\s*1/, 'NPI/MP split follows the model portfolio');
    assert.deepEqual(result.viewErrors, [], 'feedback view renders without errors');
    console.log('PASS rendered customer feedback build inputs are independent');
  }
} finally {
  await browser?.close?.();
  server.close();
  if (server.closeAllConnections) server.closeAllConnections();
}
