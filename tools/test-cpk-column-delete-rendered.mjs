/**
 * The Cpk matrix no longer hides a column: deleting one is permanent, so the UI
 * must say what will go and ask first.
 *
 * Only a rendered page proves the two header rows, the confirmation copy, and
 * that Cancel leaves the readings alone while Confirm removes the column.
 *
 * Skipped, loudly, when no Chromium is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { buildHarness } from './lib/dialog-harness.mjs';
import { startBrowser } from './lib/headless.mjs';

const VIEWPORT = { width: 1440, height: 1000 };

// Enough runs per variant for the demo workspace to build a matrix with several
// Config × Side columns under a Model × Stage heading.
const DEMO = '{ runsPerVariant: 4, readingsPerSpec: 3, seed: 11 }';

/** Opens Record -> Cpk and leaves the matrix rendered. */
const BOOT = `
  window.__FFM_DEMO__ = ${DEMO};
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FFM = window.__FFM;
  FFM.errors.length = 0;
  FFM.mount('App', {});
  await sleep(900);
  const tr = FFM.tr;
  const group = [...document.querySelectorAll('nav button[aria-expanded]')].find(
    (button) => button.textContent.indexOf(tr('nav.record')) >= 0
  );
  if (!group) return { error: 'the Record nav group was not rendered' };
  group.click();
  await sleep(250);
  const item = [...document.querySelectorAll('nav button')].find(
    (button) => button.textContent.trim() === tr('nav.cpk')
  );
  if (!item) return { error: 'the Cpk nav item was not rendered' };
  item.click();
  await sleep(800);
`;

const RUN_PROBE = `(async () => {
  ${BOOT}

  const deletePrefix = tr('cpk.deleteColumn') + ': ';
  const clean = (element) => element.textContent.replace(/\\s+/g, ' ').trim();
  const dialogNow = () => document.querySelector('[role="dialog"][aria-modal="true"]');
  const findTable = () =>
    [...document.querySelectorAll('table')].find((table) =>
      table.querySelector('thead button[aria-label^="' + deletePrefix + '"]')
    );

  const read = () => {
    const table = findTable();
    if (!table) return { error: 'no Cpk matrix with delete controls was rendered' };
    const headRows = [...table.querySelectorAll('thead tr')];
    const columns = [...headRows[1].children].map((cell) => {
      const button = cell.querySelector('button[aria-label^="' + deletePrefix + '"]');
      return {
        aria: button ? button.getAttribute('aria-label') : null,
        context: cell.getAttribute('title')
      };
    });
    const rows = [...table.querySelectorAll('tbody tr')].filter(
      (row) => row.children.length === columns.length + 1
    );
    return {
      headerRows: headRows.length,
      specNames: rows.map((row) => row.children[0].innerText.split('\\n')[0].trim()),
      cornerRowSpan: Number(headRows[0].children[0].getAttribute('rowspan') || 1),
      groups: [...headRows[0].children].slice(1).map((cell) => ({
        text: clean(cell),
        colSpan: Number(cell.getAttribute('colspan') || 1)
      })),
      columns,
      values: (index) => rows.map((row) => row.children[index + 1].innerText.trim())
    };
  };

  const readModal = () => {
    const dialog = dialogNow();
    if (!dialog) return null;
    const count = dialog.innerText.match(/(\\d+) reading\\(s\\) in this column/);
    const specPrefix = tr('cpk.deleteColumnSpecs', { specs: '\u00a7' }).split('\u00a7')[0];
    const specLine = dialog.innerText
      .split('\\n')
      .find((line) => line.indexOf(specPrefix) === 0);
    return {
      title: dialog.querySelector('#dialog-delete-cpk-column-title')
        ? clean(dialog.querySelector('#dialog-delete-cpk-column-title'))
        : '',
      count: count ? Number(count[1]) : null,
      specLine: specLine ? specLine.slice(specPrefix.length).trim() : null,
      body: dialog.innerText,
      hasDownload: [...dialog.querySelectorAll('button')].some(
        (button) => button.textContent.trim() === tr('cpk.deleteColumnDownload')
      )
    };
  };

  const openDelete = async (index) => {
    const table = findTable();
    const button = table
      ? table.querySelectorAll('thead tr')[1].children[index].querySelector(
          'button[aria-label^="' + deletePrefix + '"]'
        )
      : null;
    if (!button) return { error: 'the target column has no delete button' };
    button.click();
    await sleep(250);
    return { error: null };
  };

  const initial = read();
  if (initial.error) return initial;
  const targetIndex = initial.columns.findIndex((column, index) =>
    initial.values(index).some((value) => value && value !== '—')
  );
  if (targetIndex < 0) return { error: 'no Cpk column with a reading was rendered' };
  const target = initial.columns[targetIndex];
  const before = initial.values(targetIndex);
  const shownSpecs = before.filter((value) => value && value !== '\u2014').length;

  const opened = await openDelete(targetIndex);
  if (opened.error) return opened;
  const modal = readModal();
  if (!modal) return { error: 'the delete confirmation did not open' };

  const cancel = [...dialogNow().querySelectorAll('button')].find(
    (button) => button.textContent.trim() === tr('ui.cancel')
  );
  if (!cancel) return { error: 'the delete confirmation has no Cancel button' };
  cancel.click();
  await sleep(250);

  const afterCancel = read();
  if (afterCancel.error) return afterCancel;
  const cancelClosed = !dialogNow();
  const cancelValues = afterCancel.values(targetIndex);
  const cancelHasTarget = afterCancel.columns.some((column) => column.aria === target.aria);

  const reopened = await openDelete(targetIndex);
  if (reopened.error) return reopened;
  if (!dialogNow()) return { error: 'the delete confirmation did not reopen' };
  const confirm = [...dialogNow().querySelectorAll('button')].find(
    (button) => button.textContent.trim() === tr('cpk.deleteColumnConfirm')
  );
  if (!confirm) return { error: 'the delete confirmation has no Delete button' };
  confirm.click();
  await sleep(400);

  const afterConfirm = read();
  if (afterConfirm.error) return afterConfirm;
  // The toast reports what the handler actually removed, so it has to agree with
  // the number the confirmation promised before Delete was pressed.
  const toastMatch = document.body.innerText.match(/Deleted Cpk column[^\\n]*?(\\d+) reading\\(s\\)/);
  const toastCount = toastMatch ? Number(toastMatch[1]) : null;
  const emptyBadge = document.body.innerText.match(/(\\d+) CTQs? (?:has|have) no readings/);
  const active = document.activeElement;
  const live = document.querySelector('[role="status"][aria-live="polite"]');
  // The section's share line, not the workspace headline: the Cpk view prints
  // "Cpk ≥ 1.33:" with a percentage and a green/valid total.
  const NEWLINE = String.fromCharCode(10);
  const TAB = String.fromCharCode(9);
  const flat = (value) =>
    String(value)
      .split(NEWLINE)
      .join(' ')
      .split(TAB)
      .join(' ')
      .split(' ')
      .filter(Boolean)
      .join(' ');
  const sharePrefix = flat(
    tr('cpk.sectionShare', { pct: '@@', pass: '@@', total: '@@' }).split('@@')[0]
  );
  const share = [...document.querySelectorAll('span')].find(
    (node) => flat(node.textContent).indexOf(sharePrefix) === 0
  );
  const shareText = share ? flat(share.textContent) : null;
  // The outcome has to be the translated string, not the English template it
  // replaced. Build the same key with a placeholder context and compare its two
  // halves around it, so the assertion holds in every language.
  const toastTemplate = modal
    ? tr('cpk.deleteColumnToast', { context: '@@', count: modal.count })
    : '';
  const toastParts = toastTemplate ? toastTemplate.split('@@') : null;
  const shareRest = shareText ? shareText.slice(sharePrefix.length) : '';
  const sharePieces = shareRest ? shareRest.split('% (') : [];
  const shareCounts = sharePieces.length === 2 ? sharePieces[1].split(')')[0].split('/') : [];
  const shareNumbers =
    sharePieces.length === 2 && shareCounts.length === 2 && sharePieces[0].trim() && shareCounts[1]
      ? [sharePieces[0].trim(), shareCounts[0], shareCounts[1]]
      : null;
  const expectedShare = shareNumbers
    ? tr('cpk.sectionShare', { pct: shareNumbers[0], pass: shareNumbers[1], total: shareNumbers[2] })
    : null;

  return {
    initial: {
      headerRows: initial.headerRows,
      cornerRowSpan: initial.cornerRowSpan,
      groups: initial.groups,
      columns: initial.columns
    },
    target: { aria: target.aria, values: before, shownSpecs, roster: initial.specNames },
    expectedTitle: tr('cpk.deleteColumnTitle'),
    modal,
    cancelClosed,
    cancelValues,
    cancelHasTarget,
    confirmClosed: !dialogNow(),
    afterConfirmColumns: afterConfirm.columns,
    afterConfirmSpecs: afterConfirm.specNames,
    emptyBadge: emptyBadge ? emptyBadge[0] : null,
    emptyBadgeCount: emptyBadge ? Number(emptyBadge[1]) : null,
    shareText,
    expectedShare,
    toastPrefix: toastParts ? toastParts[0] : null,
    toastSuffix: toastParts ? toastParts[1] : null,
    focusAfterConfirm: active
      ? {
          tag: active.tagName,
          id: active.id || null,
          aria: active.getAttribute('aria-label'),
          text: active.innerText.replace(/\\s+/g, ' ').trim()
        }
      : null,
    liveRegionText: live ? live.innerText.replace(/\\s+/g, ' ').trim() : null,
    toastCount,
    errors: window.__FFM.errors.slice(0, 3)
  };
})()`;

const COPY_WORDING = {
  en: {
    heading: 'Model × Stage / Config × Side',
    hint: 'Split into one section per product family; within a family, one row per CTQ by station and one column per config × side under each model × stage. Click a variable to compare its distribution, or a Cpk value for that single reading.'
  },
  th: {
    heading: 'รุ่น × ขั้นตอน / คอนฟิก × ด้าน',
    hint: 'แบ่งเป็นหนึ่งส่วนต่อตระกูลสินค้า ภายในแต่ละตระกูลมีหนึ่งแถวต่อ CTQ ตามสถานี และหนึ่งคอลัมน์ต่อคอนฟิก · ด้าน ภายใต้รุ่น · ขั้นตอน คลิกที่ตัวแปรเพื่อเปรียบเทียบการแจกแจง หรือคลิกค่า Cpk เพื่อดูค่าที่วัดเดี่ยวนั้น'
  },
  ja: {
    heading: 'モデル × 工程 / 構成 × 側面',
    hint: '製品ファミリごとにセクションを分け、ファミリ内では工程ごとの CTQ を 1 行、モデル · 工程ごとの構成 · 側面を 1 列にしています。変数をクリックすると分布を比較でき、Cpk 値をクリックするとその 1 件の測定値を確認できます。'
  }
};

const RUN_COPY_PROBE = `(async () => {
  ${BOOT}
  const clean = (element) => element.textContent.replace(/\\s+/g, ' ').trim();
  return {
    copy: [...document.querySelectorAll('main h2')].map((heading) => ({
      heading: clean(heading),
      hint: heading.nextElementSibling ? clean(heading.nextElementSibling) : ''
    }))
  };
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
  console.error(`FAIL rendered Cpk column delete: ${error.message}`);
  process.exitCode = 1;
  return null;
});

try {
  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered Cpk column delete: no Chrome or Edge found on this machine');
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
      const run = await browser.evaluate(RUN_PROBE);
      if (run?.error) throw new Error(run.error);
      if (run.errors?.length) throw new Error(`console errors: ${run.errors.join(' | ')}`);

      test('the matrix header is two rows: Model × Stage over Config × Side', () => {
        const { initial } = run;
        assert.equal(initial.headerRows, 2, `the matrix rendered ${initial.headerRows} header rows instead of 2`);
        assert.equal(initial.cornerRowSpan, 2, 'the CTQ header does not span both header rows');
        assert.ok(initial.groups.length > 0, 'no Model × Stage group heading was rendered');
        assert.ok(initial.groups.every((group) => group.text), 'a Model × Stage group heading is empty');
        assert.equal(
          initial.groups.reduce((sum, group) => sum + group.colSpan, 0),
          initial.columns.length,
          'the Model × Stage spans do not add up to the Config × Side columns'
        );

      });

      test('the delete control opens a confirmation naming the readings', () => {
        assert.equal(run.modal.title, run.expectedTitle, `the modal title read "${run.modal.title}"`);
        assert.ok(run.modal.count > 0, `the modal does not name a positive reading count: ${run.modal.count}`);
      });

      test('Cancel closes the confirmation and leaves the readings intact', () => {
        assert.equal(run.cancelClosed, true, 'the confirmation stayed open after Cancel');
        assert.equal(run.cancelHasTarget, true, 'Cancel removed the target column');
        assert.deepEqual(run.cancelValues, run.target.values, 'Cancel changed the target column readings');
      });

      test('Confirm removes the column', () => {
        assert.equal(run.confirmClosed, true, 'the confirmation stayed open after Delete');
        assert.equal(
          run.afterConfirmColumns.length,
          run.initial.columns.length - 1,
          'Delete did not remove one column'
        );
        assert.ok(
          !run.afterConfirmColumns.some((column) => column.aria === run.target.aria),
          'the deleted column still has a header'
        );
      });

      test('the delete counts every reading in the column, not one per spec', () => {
        assert.ok(run.target.shownSpecs > 0, 'the target column rendered no spec with a reading');
        assert.ok(
          run.modal.count > run.target.shownSpecs,
          `the confirmation counted ${run.modal.count} reading(s) for ${run.target.shownSpecs} spec(s): ` +
            'it counts one latest reading per spec instead of every record the delete removes'
        );
        assert.equal(
          run.toastCount,
          run.modal.count,
          `the delete reported ${run.toastCount} removed reading(s) after the confirmation promised ${run.modal.count}`
        );
      });

      test('the confirmation names exactly the specs its column holds', () => {
        const held = run.target.roster.filter(
          (name, index) => name && run.target.values[index] && run.target.values[index] !== '\u2014'
        );
        assert.ok(held.length > 0, 'the target column rendered no spec with a reading');
        assert.ok(run.modal.specLine !== null, 'the confirmation has no Master Specs line');
        assert.deepEqual(
          run.modal.specLine.split(', ').sort(),
          held.slice().sort(),
          `the confirmation names ${JSON.stringify(run.modal.specLine)} for a column holding ${JSON.stringify(held)}`
        );
      });

      test('the confirmation shows the measured dates and a CSV download', () => {
        const dates = run.modal.body.match(/\d{4}-\d{2}-\d{2}/g) || [];
        assert.ok(dates.length > 0, 'the confirmation shows no measured date');
        if (dates.length > 1) {
          assert.ok(
            dates[0] <= dates[1],
            `the confirmation spans backwards: ${JSON.stringify(dates)}`
          );
        }
        assert.equal(run.modal.hasDownload, true, 'the confirmation has no CSV download for the readings');
      });

      test('a CTQ whose last reading was deleted stays listed and is counted', () => {
        const emptied = run.target.values
          .map((value, index) => (value && value !== '\u2014' ? run.target.roster[index] : null))
          .filter(Boolean);
        assert.ok(emptied.length > 0, 'the target column rendered no spec');
        const stillListed = emptied.filter((name) => run.afterConfirmSpecs.includes(name));
        assert.deepEqual(
          stillListed,
          emptied,
          'a CTQ whose last reading was deleted disappeared from the matrix'
        );
        assert.ok(
          run.emptyBadge,
          'the section does not say how many CTQ have no readings after the delete'
        );
      });

      test('the section share names the CTQs it cannot measure', () => {
        assert.ok(run.shareText, 'the section rendered no translated share line');
        assert.ok(
          run.expectedShare && run.shareText.startsWith(run.expectedShare),
          `the share is not the translated cpk.sectionShare: ${JSON.stringify(run.shareText)}`
        );
        assert.ok(run.emptyBadgeCount > 0, 'the delete left no CTQ without readings to account for');
        assert.ok(
          run.shareText.indexOf(`${run.emptyBadgeCount} of `) >= 0,
          `the share does not name the ${run.emptyBadgeCount} CTQ(s) it cannot measure: ` +
            JSON.stringify(run.shareText)
        );
        assert.match(
          run.shareText,
          /CTQs? without readings/,
          `the share does not say what the missing CTQ count means: ${JSON.stringify(run.shareText)}`
        );
      });

      test('the delete reports itself in a live region, through tr()', () => {
        assert.ok(run.liveRegionText !== null, 'no aria-live status region was rendered');
        assert.ok(run.toastPrefix && run.toastSuffix, 'the probe could not build cpk.deleteColumnToast');
        assert.ok(
          run.liveRegionText.startsWith(run.toastPrefix),
          `the announced message does not open with cpk.deleteColumnToast: ${JSON.stringify(run.liveRegionText)}`
        );
        assert.ok(
          run.liveRegionText.endsWith(run.toastSuffix),
          `the announced message does not close with tr('cpk.deleteColumnToast') ('${run.toastSuffix}'): ${JSON.stringify(run.liveRegionText)}`
        );
      });

      test('focus moves to a surviving column header, not the removed button', () => {
        const focus = run.focusAfterConfirm;
        assert.ok(focus, 'nothing held focus after the delete');
        assert.notEqual(focus.tag, 'BODY', 'focus fell back to the document body after the delete');
        assert.equal(focus.tag, 'TH', `focus landed on ${focus.tag} instead of a column header`);
        assert.ok(
          focus.id && focus.id.startsWith('cpk-col-'),
          `the focus target has no column id: ${focus.id}`
        );
      });

      const copy = {};
      for (const code of Object.keys(COPY_WORDING)) {
        await browser.evaluate(`localStorage.setItem('ffm-language', '${code}')`);
        await browser.navigate(url);
        const rendered = await browser.evaluate(RUN_COPY_PROBE);
        if (rendered?.error) throw new Error(`${code} copy: ${rendered.error}`);
        copy[code] = rendered.copy;
      }

      test('cpk.matrixHeading is localized in English, Thai and Japanese', () => {
        for (const [code, expected] of Object.entries(COPY_WORDING)) {
          assert.ok(
            copy[code].some((entry) => entry.heading === expected.heading),
            `${code} matrix heading read ${JSON.stringify(copy[code].map((entry) => entry.heading))}`
          );
        }
      });

      test('cpk.matrixHint matches the two-row heading in every language', () => {
        for (const [code, expected] of Object.entries(COPY_WORDING)) {
          const entry = copy[code].find((candidate) => candidate.heading === expected.heading);
          assert.ok(entry, `${code} matrix heading was not found`);
          assert.equal(entry.hint, expected.hint, `${code} matrix hint read ${JSON.stringify(entry.hint)}`);
        }
      });
    } finally {
      server.close();
    }
  }
} catch (error) {
  console.error(`FAIL rendered Cpk column delete: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
}
