/**
 * Rendered interaction check for the two screens whose defects only appeared on
 * a click: the KPI deep dive (mount → click a variant row → the trend narrows and
 * a point opens the rows behind it) and the build-matrix parts dialog (mount →
 * type into a part field → submit, and the typed part must reach the payload).
 *
 * Source-reading tests could see the handlers; they could not see whether the
 * click actually re-scoped the view, whether the trend point still opened, or
 * whether a controlled part input reset the moment it was typed into.
 *
 * Both components are mounted straight from the compiled sources through the
 * harness in tools/lib/dialog-harness.mjs, so no nav path can hide them.
 * Fails loudly when no Chromium is installed., when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { loadDemoFixtures } from './lib/demo-fixtures.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1280, height: 900 };

// The same generated workspace the local preview runs, so this test measures the
// data the app is actually shown: several dated runs per variant, several modes.
const { buildDemoWorkspace } = await loadDemoFixtures();
const WORKSPACE = buildDemoWorkspace({ runsPerVariant: 4, readingsPerSpec: 3, seed: 11, today: '2026-12-04' });
const RECORDS = WORKSPACE.productionRecords;

const variantKeyOf = (record) => `${record.model} · ${record.config} ${record.side}`;
const VARIANT_KEYS = [...new Set(RECORDS.map(variantKeyOf))];
const VARIANT_SCOPE = VARIANT_KEYS[VARIANT_KEYS.length - 1];
const RUNS_IN_SCOPE = RECORDS.filter((record) => variantKeyOf(record) === VARIANT_SCOPE).length;
const MODES_IN_SCOPE = [
  ...new Set(
    RECORDS.filter((record) => variantKeyOf(record) === VARIANT_SCOPE).flatMap((record) =>
      (record.defectItems || []).map((item) => item.mode)
    )
  )
];

const KPI_PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;

  FFM.mount('KpiDeepDiveSection', {
    projects: [],
    records: ${JSON.stringify(RECORDS)},
    gateRecords: {},
    globalSide: 'ALL',
    costProjects: [],
    customerFeedback: [],
    scheduleOverrides: {}
  });
  await sleep(400);

  const points = () => [...document.querySelectorAll('svg[data-chart="trend"] g[role="button"]')];
  const variantRows = () => [...document.querySelectorAll('button[title^="Scope the deep dive to"]')];
  const scopeLine = () => {
    const label = [...document.querySelectorAll('p')].find((p) => /^Active scope /.test(p.textContent.trim()));
    return label ? label.textContent.trim() : null;
  };

  const result = {
    initialPoints: points().length,
    initialVariants: variantRows().map((row) => row.getAttribute('title')),
    initialScope: scopeLine()
  };

  const target = variantRows().find((row) => row.getAttribute('title') === 'Scope the deep dive to ${VARIANT_SCOPE}');
  if (!target) {
    result.error = 'no variant row titled for ' + ${JSON.stringify(VARIANT_SCOPE)};
    FFM.unmount();
    return result;
  }
  target.click();
  await sleep(350);

  const active = document.querySelector('button[title="Clear variant scope"]');
  result.activeVariant = active ? active.getAttribute('aria-pressed') : null;
  result.pointsAfterVariant = points().length;
  result.scopeAfterVariant = scopeLine();
  result.variantScopedHeadline = document.body.innerText.includes(${JSON.stringify(VARIANT_SCOPE)});
  // The Pareto panel narrowed with the variant too: its modes must still be listed.
  result.modesInScope = ${JSON.stringify(MODES_IN_SCOPE)}.filter((mode) =>
    document.body.innerText.includes(mode)
  );

  const firstPoint = points()[0];
  if (!firstPoint) {
    result.error = 'the trend lost every point after the variant click';
    FFM.unmount();
    return result;
  }
  result.pointLabel = firstPoint.getAttribute('aria-label');
  // SVG <g> has no .click(), so the click has to be dispatched and allowed to bubble.
  firstPoint.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await sleep(300);

  const closeButton = document.querySelector('button[aria-label="Close the rows behind this trend point"]');
  const detail = closeButton ? closeButton.closest('div.rounded-lg') : null;
  const detailTable = detail ? detail.querySelector('table') : null;
  result.detailOpen = Boolean(detailTable);
  result.detailRows = detailTable ? detailTable.querySelectorAll('tbody tr').length : 0;
  result.detailHeaders = detailTable ? [...detailTable.querySelectorAll('th')].map((th) => th.textContent.trim()) : [];
  result.pointExpanded = points()[0] ? points()[0].getAttribute('aria-expanded') : null;

  if (closeButton) {
    closeButton.click();
    await sleep(250);
    result.detailClosed = !document.querySelector('button[aria-label="Close the rows behind this trend point"]');
  }

  result.console = FFM.errors.slice(0, 2);
  FFM.unmount();
  return result;
})()`;

const MATRIX_PROBE = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  window.__submitted = null;
  window.__closed = false;

  const parts = ['pillow', 'cover', 'impeller', 'fpc', 'screw', 'foams', 'tape', 'pullTab', 'other'];
  const labels = parts.map((key) => FFM.tr('matrix.part.' + key));

  FFM.mount('BuildMatrixRowModal', {
    project: { id: 'P1', model: 'X4151', phase: 'EVT', side: 'RHS & LHS', mihDate: '2027-01-15' },
    onClose: () => { window.__closed = true; },
    onSubmit: (form) => { window.__submitted = form; }
  });
  await sleep(350);

  const panel = document.querySelector('[aria-modal="true"]');
  if (!panel) return { error: 'the build-matrix dialog did not render', console: FFM.errors.slice(0, 2) };

  const fields = labels.map((label) => panel.querySelector('input[aria-label="' + label + '"]'));
  const result = {
    fieldsFound: fields.filter(Boolean).length,
    missingFields: labels.filter((label, index) => !fields[index])
  };

  // The nine fields sit in a 5-column grid; on a narrow panel its min-content width
  // used to push the last columns out of the dialog with nothing to scroll.
  const heading = [...panel.querySelectorAll('div')].find(
    (element) => element.children.length === 0 && element.textContent.trim() === FFM.tr('matrix.detailsOfParts')
  );
  const grid = heading ? heading.nextElementSibling : null;
  result.partsGridOverflow = grid ? grid.scrollWidth - grid.clientWidth : null;

  const pillow = fields[0];
  if (!pillow) return { ...result, error: 'the Pillow field was not rendered', console: FFM.errors.slice(0, 2) };

  pillow.scrollIntoView({ block: 'center' });
  await sleep(80);
  const box = pillow.getBoundingClientRect();
  const panelBox = panel.getBoundingClientRect();
  result.fieldVisible = box.width > 0 && box.height > 0 && box.top >= panelBox.top - 1 && box.bottom <= panelBox.bottom + 1;

  // A controlled input that does not write back through onChange resets here.
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  pillow.click();
  setter.call(pillow, 'Anjie Pillow');
  pillow.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(250);
  result.typedValue = pillow.value;
  result.dialogStillOpen = Boolean(document.querySelector('[aria-modal="true"]'));
  result.closedEarly = window.__closed;

  const submit = [...panel.querySelectorAll('button[type="submit"]')][0];
  if (!submit) return { ...result, error: 'the submit button was not rendered', console: FFM.errors.slice(0, 2) };
  submit.click();
  await sleep(250);

  const submitted = window.__submitted;
  result.submitted = Boolean(submitted);
  result.submittedPillow = submitted && submitted.parts ? submitted.parts.pillow : null;
  result.submittedPartValues =
    submitted && submitted.parts
      ? Object.values(submitted.parts).filter((value) => String(value).trim() !== '').length
      : 0;
  result.submittedConfig = submitted ? submitted.config : null;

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
  console.error(`FAIL rendered deep-dive interaction: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered deep-dive interaction: no Chrome or Edge found on this machine');
  } else {
    const harness = await buildHarness(['KpiDeepDiveSection', 'BuildMatrixRowModal']);
    const server = createServer((request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(harness);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      await browser.navigate(`http://127.0.0.1:${server.address().port}/`);
      const exposed = await browser.evaluate('window.__FFM ? window.__FFM.names.join(",") : ""');
      if (exposed !== 'KpiDeepDiveSection,BuildMatrixRowModal') {
        throw new Error(`the harness exposed [${exposed}], not both components`);
      }

      const kpi = await browser.evaluate(KPI_PROBE);
      if (kpi?.error) throw new Error(kpi.error);
      if (kpi?.console?.length) throw new Error(`console errors: ${kpi.console.join(' | ')}`);

      test('the deep dive renders one trend point per run and one row per variant', () => {
        assert.equal(kpi.initialPoints, RECORDS.length, `the unfiltered trend showed ${kpi.initialPoints} points for ${RECORDS.length} runs`);
        assert.equal(
          kpi.initialVariants.length,
          VARIANT_KEYS.length,
          `the variant list showed ${kpi.initialVariants.length} rows for ${VARIANT_KEYS.length} variants`
        );
        assert.match(
          kpi.initialScope || '',
          new RegExp(`${RECORDS.length} runs`),
          `the scope line read: ${kpi.initialScope}`
        );
      });

      test('clicking a variant row scopes the trend to that variant', () => {
        assert.equal(kpi.activeVariant, 'true', 'the variant row did not report aria-pressed=true after the click');
        assert.equal(
          kpi.pointsAfterVariant,
          RUNS_IN_SCOPE,
          `the scoped trend showed ${kpi.pointsAfterVariant} points, not the ${RUNS_IN_SCOPE} runs behind ${VARIANT_SCOPE}`
        );
        assert.match(
          kpi.scopeAfterVariant || '',
          new RegExp(`${RUNS_IN_SCOPE} runs`),
          `the scope line read: ${kpi.scopeAfterVariant}`
        );
        assert.ok((kpi.scopeAfterVariant || '').includes(VARIANT_SCOPE.split(' · ')[0]), 'the scope line did not name the chosen variant');
        assert.ok(kpi.variantScopedHeadline, 'the variant was not shown anywhere after the click');
      });

      test('the Pareto panel keeps the scoped modes, not a single one', () => {
        assert.ok(MODES_IN_SCOPE.length >= 2, 'the fixture gave the scoped variant fewer than two modes');
        assert.equal(
          kpi.modesInScope.length,
          MODES_IN_SCOPE.length,
          `the Pareto panel listed ${kpi.modesInScope.length} of ${MODES_IN_SCOPE.length} scoped modes`
        );
      });

      test('a trend point is still clickable after the variant click', () => {
        assert.ok(kpi.pointLabel, 'the first point carried no aria-label');
        assert.equal(kpi.pointExpanded, 'true', `the clicked point reported aria-expanded=${kpi.pointExpanded}`);
        assert.ok(kpi.detailOpen, 'clicking the point opened no rows-behind panel');
        assert.equal(kpi.detailRows, 1, `the run-grain panel listed ${kpi.detailRows} rows for one run`);
        assert.ok(kpi.detailHeaders.includes('Date'), `the panel headers were: ${kpi.detailHeaders.join(', ')}`);
      });

      test('the rows-behind panel closes again', () => {
        assert.ok(kpi.detailClosed, 'the panel stayed open after its close button was clicked');
      });

      const matrix = await browser.evaluate(MATRIX_PROBE);
      if (matrix?.error) throw new Error(matrix.error);
      if (matrix?.console?.length) throw new Error(`console errors: ${matrix.console.join(' | ')}`);

      test('the parts dialog renders all nine part fields inside the panel', () => {
        assert.equal(matrix.fieldsFound, 9, `only ${matrix.fieldsFound} of 9 part fields rendered (missing: ${matrix.missingFields.join(', ')})`);
        assert.ok(matrix.fieldVisible, 'the Pillow field was clipped out of the dialog');
        assert.ok(
          matrix.partsGridOverflow !== null && matrix.partsGridOverflow <= 0,
          `the parts grid overflows its column by ${matrix.partsGridOverflow}px`
        );
      });

      test('typing into a part field does not reset it or close the dialog', () => {
        assert.equal(matrix.typedValue, 'Anjie Pillow', `the field read "${matrix.typedValue}" after typing`);
        assert.ok(matrix.dialogStillOpen, 'the dialog closed while typing');
        assert.equal(matrix.closedEarly, false, 'onClose fired while typing');
      });

      test('the typed part reaches the submitted row', () => {
        assert.ok(matrix.submitted, 'submitting the dialog produced no payload');
        assert.equal(matrix.submittedPillow, 'Anjie Pillow', `the payload carried parts.pillow = ${JSON.stringify(matrix.submittedPillow)}`);
        assert.equal(
          matrix.submittedPartValues,
          1,
          `the payload carried ${matrix.submittedPartValues} filled part values, not just the typed one`
        );
        assert.ok(matrix.submittedConfig, 'the payload carried no config');
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered deep-dive interaction: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
