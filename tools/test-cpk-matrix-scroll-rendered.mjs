/**
 * The Cpk matrix opens scrolled to the active NPI phase instead of the far-left
 * phase columns. The active NPI projects are in EVT; a summary upload adds P2
 * columns before the EVT columns of the same section, so the matrix has to
 * scroll to reach EVT.
 *
 * Fails loudly when no Chromium is installed., when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 700, height: 900 };

const DEMO = '{ runsPerVariant: 4, readingsPerSpec: 3, seed: 11 }';

const BOOT = `
  window.__FFM_DEMO__ = ${DEMO};
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  FFM.mount('App', {});
  await sleep(900);
  const tr = FFM.tr;
  const group = document.querySelector('[data-nav-group="record"]');
  if (!group) return { error: 'the Record nav group was not rendered' };
  const item = [...document.querySelectorAll('nav button')].find(
    (button) => button.textContent.trim() === tr('nav.cpk')
  );
  if (!item) return { error: 'the Cpk nav item was not rendered' };
  item.click();
  await sleep(800);
  const bootNotice = document.querySelector('button[aria-label="Dismiss notification"]');
  if (bootNotice) {
    bootNotice.click();
    await sleep(100);
  }
`;

const PROBE = `(async () => {
  ${BOOT}
  const upload = [...document.querySelectorAll('button')].find(
    (button) => button.innerText.trim() === tr('ui.uploadExcelCsv')
  );
  if (!upload) return { error: 'the Upload Excel / CSV button was not rendered' };
  upload.click();
  await sleep(500);
  const pipe = document.querySelector(
    '[role="dialog"][aria-labelledby="dialog-cpk-import-pipeline-modal-title"]'
  );
  if (!pipe) return { error: 'the pipeline modal did not open' };
  const csv = [
    'Model,Phase,Side,Config,ParamCode,Mean,StdDev,SampleSize',
    'X4151,P2,RHS,ME11,ZAVG,9.82,0.045,64',
    'X4151,P2,LHS,ME11,ZAVG,9.80,0.045,64',
    'X4151,EVT,RHS,ME11,ZAVG,9.83,0.040,64',
    'X4151,EVT,LHS,ME11,ZAVG,9.81,0.040,64',
    'X4151,EVT,RHS,ME12,ZAVG,9.83,0.040,64',
    'X4151,EVT,LHS,ME12,ZAVG,9.81,0.040,64',
    'X4151,EVT,RHS,ME13,ZAVG,9.83,0.040,64',
    'X4151,EVT,LHS,ME13,ZAVG,9.81,0.040,64',
    'X4151,EVT,RHS,ME14,ZAVG,9.83,0.040,64',
    'X4151,EVT,LHS,ME14,ZAVG,9.81,0.040,64',
    'X4151,EVT,RHS,ME15,ZAVG,9.83,0.040,64',
    'X4151,EVT,LHS,ME15,ZAVG,9.81,0.040,64'
  ].join(String.fromCharCode(10));
  const input = pipe.querySelector('input[type="file"]');
  if (!input) return { error: 'the pipeline modal has no file input' };
  const dt = new DataTransfer();
  dt.items.add(new File([csv], 'scroll_probe.csv', { type: 'text/csv' }));
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(1000);
  const commit = [...pipe.querySelectorAll('button')].find((button) => {
    const text = button.innerText.trim();
    return text.indexOf('Update Cpk Dashboard') === 0 && text.indexOf('(0 Matched)') < 0;
  });
  if (!commit) {
    return { error: 'the parsed CSV did not match', pipeText: pipe.innerText.slice(0, 700) };
  }
  const commitText = commit.innerText.trim();
  commit.click();
  await sleep(1000);
  const toastDismiss = document.querySelector('button[aria-label="Dismiss notification"]');
  const toast = toastDismiss ? toastDismiss.parentElement.innerText : '';
  if (toastDismiss) {
    toastDismiss.click();
    await sleep(100);
  }
  const boxes = [...document.querySelectorAll('[data-cpk-matrix-scroll]')].map((box) => {
    const table = box.querySelector('table');
    const boxRect = box.getBoundingClientRect();
    const frozen = table.querySelector('thead tr:first-child th');
    const headerCells = [...table.querySelectorAll('thead tr:last-child th')];
    const focusCol = Number(box.getAttribute('data-cpk-focus-col'));
    const target = Number.isFinite(focusCol) && focusCol >= 0 ? headerCells[focusCol] : null;
    const labels = headerCells.map(
      (th) => th.querySelector('button[aria-label]')?.getAttribute('aria-label') || ''
    );
    const firstRect = headerCells[0] ? headerCells[0].getBoundingClientRect() : null;
    const targetRect = target ? target.getBoundingClientRect() : null;
    const frozenRect = frozen ? frozen.getBoundingClientRect() : null;
    return {
      focusCol,
      labels,
      scrollLeft: box.scrollLeft,
      maxScroll: box.scrollWidth - box.clientWidth,
      clientWidth: box.clientWidth,
      frozenRight: frozenRect ? frozenRect.right - boxRect.left : null,
      targetLeft: targetRect ? targetRect.left - boxRect.left : null,
      targetRight: targetRect ? targetRect.right - boxRect.left : null,
      firstLeft: firstRect ? firstRect.left - boxRect.left : null
    };
  });
  return { commitText, toast, boxes, errors: FFM.errors.slice(0, 3) };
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
  console.error(`FAIL rendered Cpk matrix scroll: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered Cpk matrix scroll: no Chrome or Edge found on this machine');
  } else {
    const harness = await buildHarness(['App']);
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(harness);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/`;

    try {
      await browser.navigate(url);
      const result = await browser.evaluate(PROBE);
      if (result?.error) throw new Error(`${result.error} :: ${result.pipeText || ''}`);
      if (result.errors?.length) throw new Error(`console errors: ${result.errors.join(' | ')}`);

      const contextParts = (label) => label.split(': ').slice(1).join(': ').split(' · ');
      const evtIndex = (box) => box.labels.findIndex((label) => contextParts(label)[1] === 'EVT');
      const evtBox = result.boxes.find((box) => evtIndex(box) >= 0);

      test('the upload adds EVT columns after P2 columns in a section wider than the screen', () => {
        assert.ok(evtBox, `no section has an EVT column: ${JSON.stringify(result.boxes.map((b) => b.labels))}`);
        assert.ok(result.commitText.indexOf('12 Matched') >= 0, `the commit button read "${result.commitText}"`);
        assert.ok(result.toast.indexOf('Updated Cpk Dashboard') >= 0, `the toast read "${result.toast}"`);
        const index = evtIndex(evtBox);
        assert.ok(index > 0, `EVT is at column ${index}, the probe needs earlier phase columns`);
        assert.ok(evtBox.maxScroll > 0, `the section does not scroll (max scroll ${evtBox.maxScroll})`);
      });

      test('the matrix scrolls to the first active NPI phase column', () => {
        assert.ok(evtBox, 'no section has an EVT column');
        assert.equal(
          evtBox.focusCol,
          evtIndex(evtBox),
          `the focus column is ${evtBox.focusCol}, the first EVT column is ${evtIndex(evtBox)}`
        );
        assert.ok(evtBox.scrollLeft > 0, `the matrix stayed at scrollLeft ${evtBox.scrollLeft}`);
      });

      test('the active phase column sits right of the frozen column and is in view', () => {
        assert.ok(evtBox, 'no section has an EVT column');
        assert.ok(
          Math.abs(evtBox.targetLeft - evtBox.frozenRight) <= 2,
          `the EVT column starts at ${evtBox.targetLeft}, the frozen column ends at ${evtBox.frozenRight} (scrollLeft ${evtBox.scrollLeft}/${evtBox.maxScroll}, columns ${evtBox.labels.length}, client ${evtBox.clientWidth}, targetRight ${evtBox.targetRight})`
        );
        assert.ok(
          evtBox.targetRight <= evtBox.clientWidth,
          `the EVT column ends at ${evtBox.targetRight}, past the visible ${evtBox.clientWidth}`
        );
      });

      test('the earlier phase columns scroll out of view behind the frozen column', () => {
        assert.ok(evtBox, 'no section has an EVT column');
        assert.ok(
          evtBox.firstLeft < evtBox.frozenRight,
          `the first column starts at ${evtBox.firstLeft}, the frozen column ends at ${evtBox.frozenRight}`
        );
      });

      test('a section without an active phase column stays at the left edge', () => {
        const otherBoxes = result.boxes.filter((box) => box !== evtBox);
        for (const box of otherBoxes) {
          if (evtIndex(box) >= 0) continue;
          assert.equal(box.focusCol, -1, `a section without EVT still has focus column ${box.focusCol}`);
          assert.equal(box.scrollLeft, 0, `a section without EVT scrolled to ${box.scrollLeft}`);
        }
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered Cpk matrix scroll: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
