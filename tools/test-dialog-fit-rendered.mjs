/**
 * Rendered counterpart to test-master-spec-modal-fit.mjs.
 *
 * That test reads the source and checks class lists. It cannot see what the
 * browser does with them — whether the panel really stops at the viewport, the
 * body really scrolls, and the action row really stays on screen. This one opens
 * every aria-modal dialog from the compiled sources in a real headless Chromium at
 * 1280x360 (the GAS sidebar is usually shorter than 600px), forces the body to
 * overflow, and measures the result.
 *
 * Dialog components are mounted directly from the harness bundle rather than
 * clicked into from the app, so all of them are reachable and none can be skipped
 * because a nav path changed. Each component gets the props its signature
 * destructures, filled with blanket values — empty lists, empty strings, no-op
 * callbacks — because the question here is geometry, not content: the panel, its
 * scrolling body and its footer exist whichever way the lists come back.
 *
 * Skipped, loudly, when no Chromium is installed.
 */
import { createServer } from 'node:http';

import { buildHarness, dialogInventory } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1280, height: 360 };
const APP_VIEWPORT = { width: 390, height: 360 };
const FILLER_HEIGHT = 900;

/** Props the blanket values get wrong, per dialog. */
const OVERRIDES = {
  ProgramSetupModal: { open: true, formKey: 0 },
  CostSheetSyncModal: { state: { status: 'idle', message: '', rows: [], preview: null } },
  ApproverSignOffModal: { selectedLineKeys: [], allLineVariants: [] },
  StateHistoryPanel: { revisions: [], data: null, selectedMeta: null },
  ImportMergePreviewModal: { kind: 'masterSpecs', samples: [], removedSamples: [], rejected: [] },
  // Dialogs that read through a required object; a blank one throws before paint.
  CpkDistributionCompareModal: {
    spec: { id: 'spec', name: 'CTQ', code: 'CTQ-1', unit: 'mm', lsl: 0, usl: 10, effectiveFrom: '' },
    groups: [
      {
        key: 'ALL',
        label: 'All readings',
        record: { date: '2025-01-01', samples: [4.9, 5, 5.1], limitsLsl: 0, limitsUsl: 10 },
        samples: [4.9, 5, 5.1],
        limits: { lsl: 0, usl: 10 }
      }
    ]
  },
  ProcessCapabilityChartModal: {
    spec: { id: 'spec', name: 'CTQ', code: 'CTQ-1', unit: 'mm', lsl: 0, usl: 10, effectiveFrom: '' },
    record: { date: '2025-01-01', samples: [4.9, 5, 5.1] }
  },
  TaskDetailDrawer: {
    task: { id: 'T1', title: 'Task', status: '', category: '', notes: [], updates: [], dueDate: '', owner: '', recipient: '' },
    project: { id: 'P1', model: 'X4151', phase: 'EVT', familyGroup: 'MB14"' },
    gate: { code: 'EVT', label: 'EVT', status: '' }
  },
  DeleteProductionRecordModal: {
    record: {
      id: 'R1', date: '2025-01-01', model: 'X4151', line: 'L1', shift: '',
      input: 0, fallout: 0, salvage: 0, plannedTimeHr: 0, downtimeMin: 0,
      defectItems: [], downtimeEvents: []
    }
  },
  EditScheduleModal: {
    target: { model: 'X4151', phase: 'EVT', label: 'X4151 RHS', rowKeys: ['RHS'], project: { model: 'X4151', phase: 'EVT' }, schedule: {} }
  },
  SpecCorrectionModal: { affected: [] },
  TeamWorkloadDrawer: {
    workload: { openTasks: [], signOffs: [], externalPrograms: [] },
    focus: 'tasks',
    member: { id: 'M1', name: 'Member', email: '', role: '', projects: [] }
  },
  DeleteTeamMemberModal: {
    member: { id: 'M1', name: 'Member', email: '', role: '', projects: [] },
    reports: [],
    workload: { openTasks: [], signOffs: [] }
  },
  // The product registry holds two dialogs opened from its own list, so it needs
  // a row to click rather than a prop.
  ProductMasterView: {
    products: [
      { id: 'p1', model: 'X4151', familyGroup: 'MB14"', name: 'X4151', side: 'RHS', active: true, notes: '', usage: [] }
    ],
    usageByModel: { X4151: 0 },
    members: [],
    canEdit: true
  }
};

function propsFor(dialog) {
  const props = {};
  for (const key of dialog.params) {
    if (key.startsWith('on')) props[key] = null; // replaced below; keeps keys enumerable
    else if (key.endsWith('s')) props[key] = [];
    else props[key] = '';
  }
  for (const key of Object.keys(props)) {
    if (key.startsWith('on')) props[key] = () => {};
  }
  return { ...props, ...(OVERRIDES[dialog.name] || {}) };
}

const PROBE = (name, props, variant) => `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;

  try {
    FFM.mount(${JSON.stringify(name)}, ${JSON.stringify(props)});
  } catch (error) {
    return { error: 'mount threw: ' + String((error && error.message) || error) };
  }
  await sleep(200);

  if (${variant} !== null) {
    const wanted = ${variant} === 0 ? 'Edit' : 'Delete';
    const control = [...document.querySelectorAll('button[title]')].find((button) =>
      (button.getAttribute('title') || '').startsWith(wanted));
    if (!control) return { error: 'no ' + wanted + ' control in the product list' };
    control.click();
    await sleep(250);
  }

  if (${JSON.stringify(name)} === 'App') {
    const toggle = [...document.querySelectorAll('button')].find((button) =>
      /toggle navigation/i.test(button.getAttribute('aria-label') || ''));
    if (!toggle) return { error: 'the shell drawer toggle was not rendered' };
    toggle.click();
    await sleep(250);
  }

  const panel = document.querySelector('[aria-modal="true"]');
  if (!panel) return { error: 'no aria-modal element appeared', console: FFM.errors.slice(0, 2) };

  const candidates = [...panel.querySelectorAll('*')].filter((element) => {
    const style = getComputedStyle(element);
    return style.overflowY === 'auto' || style.overflowY === 'scroll';
  });
  const scroller = candidates.find((element) => element.scrollHeight > element.clientHeight + 1) || candidates[0] || null;
  if (!scroller) {
    return { error: 'nothing in the dialog scrolls (no overflow-y auto/scroll element)', console: FFM.errors.slice(0, 2) };
  }

  if (scroller.scrollHeight <= scroller.clientHeight + 1) {
    const filler = document.createElement('div');
    filler.style.height = '${FILLER_HEIGHT}px';
    filler.setAttribute('data-fit-filler', '');
    scroller.appendChild(filler);
    await sleep(80);
  }
  scroller.scrollTop = scroller.scrollHeight;
  await sleep(60);

  const blocks = [...panel.children].filter((element) => !['SCRIPT', 'STYLE', 'TEMPLATE'].includes(element.tagName));
  const footer = blocks.length > 1 ? blocks[blocks.length - 1] : null;
  const panelBox = panel.getBoundingClientRect();
  const footerBox = footer ? footer.getBoundingClientRect() : null;

  const result = {
    viewport: window.innerHeight,
    panel: { top: panelBox.top, bottom: panelBox.bottom, height: panelBox.height },
    scroller: {
      tag: scroller.tagName.toLowerCase(),
      scrollTop: scroller.scrollTop,
      scrollHeight: scroller.scrollHeight,
      clientHeight: scroller.clientHeight
    },
    footer: footerBox
      ? { tag: footer.tagName.toLowerCase(), top: footerBox.top, bottom: footerBox.bottom, height: footerBox.height }
      : null,
    console: FFM.errors.slice(0, 2)
  };
  FFM.unmount();
  return result;
})()`;

function problemsWith(measured) {
  if (!measured || measured.error) return [measured?.error || 'no measurement was returned'];
  const { panel, scroller, footer, viewport } = measured;
  const problems = [];
  if (!(panel.height > 0)) problems.push('the dialog panel has no height');
  if (panel.top < -1) problems.push(`the panel starts ${Math.round(-panel.top)}px above the viewport`);
  if (panel.height > viewport + 1) {
    problems.push(`the panel is ${Math.round(panel.height)}px tall in a ${viewport}px viewport`);
  }
  if (!(scroller.scrollHeight > scroller.clientHeight + 1)) {
    problems.push('the body did not overflow even with tall content, so nothing is scrolling');
  }
  if (!(scroller.scrollTop > 0)) problems.push('the body refused to scroll');
  if (footer && footer.height > 0 && footer.bottom > viewport + 1) {
    problems.push(`the action row ends ${Math.round(footer.bottom - viewport)}px below the viewport`);
  }
  return problems;
}

const inventory = dialogInventory();
const harness = await buildHarness(inventory.map((dialog) => dialog.name));
const server = createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(harness);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

const browser = await startBrowser(VIEWPORT).catch((error) => {
  console.error(`FAIL rendered dialog fit: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered dialog fit: no Chrome or Edge found on this machine');
  } else {
    await browser.navigate(url);
    const mounted = await browser.evaluate('window.__FFM ? window.__FFM.names.length : -1');
    if (mounted !== inventory.length) {
      throw new Error(`the harness exposed ${mounted} dialogs but ${inventory.length} were found in the source`);
    }

    // The product registry owns two dialogs, opened from its list rather than by a
    // prop, so it contributes two cases instead of one.
    const cases = inventory.flatMap((dialog) =>
      dialog.name === 'ProductMasterView'
        ? [
            { ...dialog, variant: 0, label: 'ProductMasterView (edit)' },
            { ...dialog, variant: 1, label: 'ProductMasterView (delete)' }
          ]
        : [{ ...dialog, variant: null, label: dialog.name }]
    );

    const failures = [];
    for (const dialog of cases) {
      const isApp = dialog.name === 'App';
      if (isApp) await browser.setViewport(APP_VIEWPORT.width, APP_VIEWPORT.height);
      let measured;
      try {
        measured = await browser.evaluate(PROBE(dialog.name, propsFor(dialog), dialog.variant));
      } catch (error) {
        measured = { error: error.message.split('\n')[0] };
      }
      if (isApp) await browser.setViewport(VIEWPORT.width, VIEWPORT.height);

      const problems = problemsWith(measured);
      if (problems.length === 0) {
        const { panel, scroller, footer, viewport } = measured;
        console.log(
          `PASS ${dialog.label} panel ${Math.round(panel.height)}px in ${viewport}px, ` +
            `body scrolled ${Math.round(scroller.scrollTop)}px, action row ends at ${Math.round(footer?.bottom ?? panel.bottom)}px`
        );
      } else {
        const extra = measured?.console?.length ? ` [console: ${measured.console.join(' | ')}]` : '';
        failures.push(`${dialog.file}:${dialog.line} ${dialog.label}: ${problems.join('; ')}${extra}`);
      }
    }

    if (failures.length > 0) {
      for (const failure of failures) console.error(`FAIL ${failure}`);
      throw new Error(`${failures.length} of ${cases.length} dialogs do not fit`);
    }
  }
} catch (error) {
  console.error(`FAIL rendered dialog fit: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
  server.close();
}
