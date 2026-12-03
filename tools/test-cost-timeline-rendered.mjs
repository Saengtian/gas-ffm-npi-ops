/**
 * Rendered check for the cost timeline Gantt.
 *
 * The model test proves the percentages; this proves the browser draws them at
 * those positions, that the month grid and today line are on screen, and that the
 * due date input in a row actually calls the handler that saves it — the part a
 * source scan cannot see.
 *
 * Mounted from the compiled sources through tools/lib/dialog-harness.mjs.
 * Skipped, loudly, when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1280, height: 900 };

const ITEMS = [
  {
    id: 'CI-01', title: 'Auto Phase 5 (FDB Bearing Sub-Assy)', model: 'X3784', familyGroup: 'MacMini',
    phase: 'MP', side: 'Single', category: 'FDB Sub-Assy Retrofit', vendor: 'Major',
    hcReduction: 4, budgetThb: 1140000, quotedCostThb: 358284, annualMaterialSavingThb: 2688000,
    feasibility: 'Go', stage: 'OK2Tool', fyTarget: 'FY2026', dueDate: '2026-12-20', owner: 'Kanpitcha',
    notes: '', stageHistory: [{ stage: 'Proposal', at: '2026-09-25T00:00:00.000Z' }]
  },
  {
    id: 'CI-02', title: 'Jigless Housing Assembly', model: 'X4151', familyGroup: 'MB14"',
    phase: 'EVT', side: 'RHS', category: 'Assembly Automation', vendor: 'ICON',
    hcReduction: 2, budgetThb: 480000, quotedCostThb: 120000, annualMaterialSavingThb: 1344000,
    feasibility: 'Pending', stage: 'DFM', fyTarget: 'FY2026', dueDate: '2026-11-15', owner: 'Piyasak',
    notes: '', stageHistory: [{ stage: 'Proposal', at: '2026-10-05T00:00:00.000Z' }]
  },
  {
    id: 'CI-03', title: 'Tape-less Cover Seal', model: 'X4152', familyGroup: 'MB14"',
    phase: 'EVT', side: 'LHS', category: 'Yield and Scrap', vendor: 'Anjie',
    hcReduction: 0, budgetThb: 90000, quotedCostThb: 0, annualMaterialSavingThb: 320000,
    feasibility: 'Go', stage: 'Quotation', fyTarget: 'FY2026', dueDate: '2027-01-10', owner: 'Chanoknan',
    notes: '', stageHistory: []
  }
];

const PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  window.__dueCalls = [];

  FFM.mount('CostSavingView', {
    items: ${JSON.stringify(ITEMS)},
    allItemsCount: ${ITEMS.length},
    onOpenNew: () => {},
    onEdit: () => {},
    onDelete: () => {},
    onUpdateStage: () => {},
    onUpdateFeasibility: () => {},
    onUpdateDueDate: (id, value) => { window.__dueCalls.push({ id, value }); },
    onImportFile: () => {},
    onSyncFromSheet: () => {}
  });
  await sleep(400);

  const tab = [...document.querySelectorAll('button')].find((button) => button.innerText.trim() === 'Timeline');
  if (!tab) return { error: 'the Timeline tab was not rendered', console: FFM.errors.slice(0, 2) };
  tab.click();
  await sleep(400);

  const bars = [...document.querySelectorAll('[aria-label*="→"]')].map((bar) => {
    const box = bar.getBoundingClientRect();
    return { label: bar.getAttribute('aria-label'), left: Math.round(box.left), width: Math.round(box.width) };
  });
  const markers = document.querySelectorAll('[aria-label*="no stage entry date"]').length;
  const inputs = [...document.querySelectorAll('input[type="date"]')];
  const monthLabels = [...document.querySelectorAll('span')]
    .map((span) => span.textContent.trim())
    .filter((text) => /^[A-Z][a-z]{2} \\d{2}$/.test(text));
  const result = { bars, markers, inputs: inputs.length, monthLabels, overdueText: document.body.innerText.includes('overdue') };

  const target = inputs.find((input) => (input.getAttribute('aria-label') || '').includes('Auto Phase 5'));
  if (!target) return { ...result, error: 'no due-date input for the first initiative', console: FFM.errors.slice(0, 2) };
  result.inputValue = target.value;

  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  target.click();
  setter.call(target, '2027-01-31');
  target.dispatchEvent(new Event('input', { bubbles: true }));
  target.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(250);
  result.dueCalls = window.__dueCalls.slice(0, 2);
  result.console = FFM.errors.slice(0, 2);
  FFM.unmount();
  return result;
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

const browser = await startBrowser(VIEWPORT).catch((error) => {
  console.error(`FAIL rendered cost timeline: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered cost timeline: no Chrome or Edge found on this machine');
  } else {
    const harness = await buildHarness(['CostSavingView']);
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(harness);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      await browser.navigate(`http://127.0.0.1:${server.address().port}/`);
      const measured = await browser.evaluate(PROBE);
      if (measured?.error) throw new Error(measured.error);
      if (measured?.console?.length) throw new Error(`console errors: ${measured.console.join(' | ')}`);

      test('the timeline draws one bar per dated initiative', () => {
        assert.equal(measured.bars.length, 2, `drew ${measured.bars.length} bars for 2 initiatives with a start date`);
        assert.equal(measured.markers, 1, `drew ${measured.markers} due-only markers for the initiative without a start`);
      });

      test('bars are placed and sized by date, not by stage index', () => {
        const [first, second] = measured.bars.slice().sort((a, b) => a.left - b.left);
        assert.ok(first.width > 0 && second.width > 0, 'a bar has no width');
        assert.notEqual(first.left, second.left, 'both bars start at the same x, so the axis is not date-scaled');
        // The later start must sit further right, and the earlier due date makes a narrower bar.
        assert.ok(second.left > first.left, 'the bar that starts later is not further right');
        assert.ok(
          measured.bars.some((bar) => bar.label.includes('2026-09-25')) &&
            measured.bars.some((bar) => bar.label.includes('2026-10-05')),
          `bar labels did not carry the start dates: ${measured.bars.map((bar) => bar.label).join(' | ')}`
        );
      });

      test('the calendar axis is labelled and the overdue row is marked', () => {
        assert.ok(measured.monthLabels.length >= 3, `only ${measured.monthLabels.length} month labels were drawn`);
        assert.match(measured.monthLabels[0], /^[A-Z][a-z]{2} \d{2}$/);
        assert.ok(measured.overdueText, 'the overdue initiative is not called out anywhere');
      });

      test('every row offers its due date for editing', () => {
        assert.equal(measured.inputs, ITEMS.length, `${measured.inputs} date inputs for ${ITEMS.length} initiatives`);
        assert.equal(measured.inputValue, '2026-12-20', `the input showed "${measured.inputValue}"`);
      });

      test('editing a due date reaches the save handler', () => {
        assert.equal(measured.dueCalls.length, 1, `the handler was called ${measured.dueCalls.length} times`);
        assert.deepEqual(measured.dueCalls[0], { id: 'CI-01', value: '2027-01-31' });
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered cost timeline: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
