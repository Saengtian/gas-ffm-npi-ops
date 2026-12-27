/**
 * Guard for the shared KPI view link and app identity work:
 *
 *  - "Copy view link" puts the active scope bar filters in the link, and an
 *    empty scope leaves them out.
 *  - Opening a link in a fresh browser restores those filters and the deep dive.
 *  - Unknown scope values in a link fall back to ALL / no Period.
 *  - A deep-dive jump on Production Records clears the page search and station
 *    filter, so the opened rows are not hidden by an old local filter.
 *  - The sidebar logo and the Index.html favicon are present and valid.
 *
 * Runs the built LocalPreview.html over loopback, so each browser starts with
 * an empty profile and the real app shell. Skipped, loudly, when no Chromium
 * is installed.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { startBrowser } from './lib/headless.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PREVIEW_HTML = readFileSync(join(ROOT, 'LocalPreview.html'), 'utf8');
const INDEX_HTML = readFileSync(join(ROOT, 'Index.html'), 'utf8');
const VIEWPORT = { width: 1680, height: 1000 };
const SCOPE_KEYS = ['portfolio', 'family', 'model', 'phase', 'side', 'process', 'from', 'to'];

const HELPERS = String.raw`
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const waitForApp = async () => {
    for (let i = 0; i < 80; i += 1) {
      if (document.querySelector('aside') && document.querySelector('header button[aria-controls="global-scope-controls"]')) return;
      await sleep(150);
    }
    throw new Error('the app did not render');
  };
  const openScope = async () => {
    const toggle = [...document.querySelectorAll('header button[aria-controls="global-scope-controls"]')].find(
      (button) => button.getBoundingClientRect().width > 0
    );
    if (toggle && toggle.getAttribute('aria-expanded') === 'false') {
      toggle.click();
      await sleep(450);
    }
    for (let i = 0; i < 5; i += 1) {
      if (document.querySelector('select[aria-label="Model filter"]') && document.querySelector('input[aria-label="Period from"]')) return;
      const more = [...document.querySelectorAll('header button')].find((button) => /^more/i.test(button.textContent.trim()));
      if (!more || more.getAttribute('aria-expanded') === 'true') break;
      more.click();
      await sleep(400);
    }
  };
  const selectOf = (label) => document.querySelector('select[aria-label="' + label + '"]');
  const setNative = (el, value) => {
    const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const firstOption = (label) => {
    const el = selectOf(label);
    if (!el) return '';
    return [...el.options].map((option) => option.value).find((value) => value && value !== 'ALL') || '';
  };
  const setSelect = async (label, value) => {
    await openScope();
    setNative(selectOf(label), value);
    await sleep(550);
  };
  const setDate = async (label, value) => {
    await openScope();
    setNative(document.querySelector('input[aria-label="' + label + '"]'), value);
    await sleep(450);
  };
  const readScope = () => ({
    portfolio:
      [...document.querySelectorAll('header button[aria-pressed="true"]')]
        .map((button) => button.textContent.trim())
        .find((text) => ['ALL', 'NPI', 'MP'].includes(text)) || null,
    family: selectOf('Family filter')?.value ?? null,
    model: selectOf('Model filter')?.value ?? null,
    phase: selectOf('Phase filter')?.value ?? null,
    side: selectOf('Side filter')?.value ?? null,
    process: selectOf('Process filter')?.value ?? null,
    from: document.querySelector('input[aria-label="Period from"]')?.value ?? null,
    to: document.querySelector('input[aria-label="Period to"]')?.value ?? null
  });
`;

const COPY_PROBE = `(async () => {
${HELPERS}
  await waitForApp();
  await sleep(600);

  const logo = document.querySelector('aside img');
  const logoInfo = logo
    ? {
        src: logo.getAttribute('src').slice(0, 24),
        complete: logo.complete,
        naturalWidth: logo.naturalWidth,
        naturalHeight: logo.naturalHeight,
        alt: logo.getAttribute('alt') || '',
        width: Math.round(logo.getBoundingClientRect().width),
        height: Math.round(logo.getBoundingClientRect().height)
      }
    : null;
  const icon = document.querySelector('link[rel="icon"]');
  const iconInfo = icon ? { href: icon.getAttribute('href').slice(0, 24), type: icon.getAttribute('type') } : null;

  if (!document.getElementById('overview-kpi-deep-dive')) {
    return { error: 'the view link did not open the KPIs deep dive', logoInfo, iconInfo };
  }

  await openScope();
  const portfolioButton = [...document.querySelectorAll('header button[aria-pressed]')].find(
    (button) => button.textContent.trim() === 'NPI'
  );
  if (!portfolioButton) return { error: 'no NPI portfolio button in the scope bar', logoInfo, iconInfo };
  portfolioButton.click();
  await sleep(650);

  await openScope();
  const modelOptions = selectOf('Model filter') ? [...selectOf('Model filter').options].map((option) => option.value) : [];
  const model = modelOptions.includes('X4151') ? 'X4151' : firstOption('Model filter');
  await setSelect('Model filter', model);
  const side = firstOption('Side filter');
  await setSelect('Side filter', side);
  const process = firstOption('Process filter');
  if (process) await setSelect('Process filter', process);
  await setDate('Period from', '2026-11-28');
  await setDate('Period to', '2026-12-27');
  await openScope();
  const scope = readScope();

  const copyButton = () =>
    [...document.querySelectorAll('#overview-kpi-deep-dive button')].find((button) =>
      /copy view link|view link copied/i.test(button.getAttribute('aria-label') || '')
    );
  if (!copyButton()) return { error: 'no Copy view link button in the deep dive', logoInfo, iconInfo, scope };
  copyButton().click();
  await sleep(450);
  const copied = location.href;

  const resetButton = [...document.querySelectorAll('header button')].find((button) => button.textContent.trim() === 'Reset');
  if (!resetButton) return { error: 'no Reset button in the scope bar after setting filters', logoInfo, iconInfo, scope, copied };
  resetButton.click();
  await sleep(650);
  await openScope();
  const cleared = readScope();
  copyButton().click();
  await sleep(450);
  const clearedLink = location.href;

  return { logoInfo, iconInfo, scope, copied, cleared, clearedLink };
})()`;

const JUMP_PROBE = `(async () => {
${HELPERS}
  const navButton = [...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Production Records');
  if (!navButton) return { error: 'no Production Records nav button' };
  navButton.click();
  await sleep(1400);

  const searchInput = () =>
    [...document.querySelectorAll('input')].find(
      (input) => input.getAttribute('aria-label') === input.getAttribute('placeholder') && /search|find|filter/i.test(input.getAttribute('placeholder') || '')
    );
  const stationSelect = () =>
    [...document.querySelectorAll('select')].find((select) => /station/i.test(select.getAttribute('aria-label') || ''));
  const rowCount = () => document.querySelectorAll('table tbody tr').length;

  if (!searchInput() || !stationSelect()) return { error: 'the Production search or station filter was not rendered' };
  const openButtons = () => [...document.querySelectorAll('button[aria-label$="rows in Production Records"]')];
  const deepButtonsUnfiltered = openButtons().length;
  if (deepButtonsUnfiltered === 0) return { error: 'the deep dive on Production Records showed no Open rows button' };
  let station = '';
  for (const option of [...stationSelect().options].map((item) => item.value).filter((value) => value !== 'ALL')) {
    setNative(stationSelect(), option);
    await sleep(300);
    if (rowCount() > 0) {
      station = option;
      break;
    }
  }
  if (!station) return { error: 'no station option showed any rows' };
  // A local search with no matches empties the ledger, but the deep dive must
  // keep the scope-filtered rows and its Open rows buttons.
  setNative(searchInput(), 'zzzz-no-match');
  await sleep(500);
  const noMatch = { rows: rowCount(), deepButtons: openButtons().length };
  setNative(searchInput(), 'X4151');
  await sleep(500);
  const before = { search: searchInput().value, station: stationSelect().value, rows: rowCount() };

  const openButton = openButtons()[0];
  if (!openButton) return { error: 'the deep dive on Production Records showed no Open rows button', before, noMatch };
  const openLabel = openButton.getAttribute('aria-label');
  openButton.click();
  await sleep(1300);
  return {
    before,
    noMatch,
    deepButtonsUnfiltered,
    openLabel,
    after: { search: searchInput().value, station: stationSelect().value, rows: rowCount() }
  };
})()`;

async function readScopeOnLink(url) {
  const browser = await startBrowser(VIEWPORT);
  try {
    await browser.navigate(url);
    return await browser.evaluate(`(async () => {
${HELPERS}
      await waitForApp();
      await sleep(900);
      await openScope();
      return {
        scope: readScope(),
        deepDive: !!document.getElementById('overview-kpi-deep-dive'),
        heading: (document.querySelector('header h1') || {}).textContent || ''
      };
    })()`);
  } finally {
    browser.close();
  }
}

function faviconHref(html) {
  const link = html.match(/<link\s+rel="icon"[^>]*>/i);
  if (!link) return '';
  const href = link[0].match(/href="([^"]+)"/i);
  return href ? href[1] : '';
}

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

const indexIcon = faviconHref(INDEX_HTML);
const previewIcon = faviconHref(PREVIEW_HTML);

test('Index.html carries a PNG data-URI favicon', () => {
  assert.ok(indexIcon, 'Index.html has no <link rel="icon">');
  assert.match(indexIcon, /^data:image\/png;base64,/, `favicon href starts with ${indexIcon.slice(0, 24)}`);
  const bytes = Buffer.from(indexIcon.split(',')[1], 'base64');
  assert.deepEqual([...bytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], 'the favicon is not a PNG');
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  assert.ok(width > 0 && height > 0, `the favicon PNG is ${width}x${height}`);
});

test('LocalPreview.html carries the same favicon as Index.html', () => {
  assert.ok(previewIcon, 'LocalPreview.html has no <link rel="icon">');
  assert.equal(previewIcon, indexIcon, 'LocalPreview.html shows a different favicon link than Index.html');
});

const server = createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(PREVIEW_HTML);
});

let browser = null;
try {
  browser = await startBrowser(VIEWPORT).catch((error) => {
    console.error(`FAIL rendered view link scope: ${error.message}`);
    process.exitCode = 1;
    return null;
  });

  if (!browser) {
    if (!process.exitCode) console.log('SKIP rendered view link scope: no Chrome or Edge found on this machine');
  } else {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const BASE = `http://127.0.0.1:${server.address().port}/`;
    let copiedLink = '';
    let savedScope = null;

    try {
      await browser.navigate(`${BASE}?view=overview&kpi=fpy&grain=run&layout=classic`);
      const copied = await browser.evaluate(COPY_PROBE);
      if (copied?.error) throw new Error(copied.error);

      test('the sidebar shows the loaded animated logo', () => {
        assert.ok(copied.logoInfo, 'no image in the sidebar brand area');
        assert.match(copied.logoInfo.src, /^data:image\/webp;base64,/, `logo src starts with ${copied.logoInfo.src}`);
        assert.ok(copied.logoInfo.complete, 'the sidebar logo did not finish loading');
        assert.ok(copied.logoInfo.naturalWidth > 0 && copied.logoInfo.naturalHeight > 0, 'the sidebar logo has no image size');
        assert.ok(copied.logoInfo.width > 0 && copied.logoInfo.height > 0, 'the sidebar logo is not visible');
        assert.match(copied.logoInfo.alt, /FFM NPI Ops/, `logo alt is "${copied.logoInfo.alt}"`);
      });

      test('the preview page loads the PNG favicon link', () => {
        assert.ok(copied.iconInfo, 'the rendered page has no favicon link');
        assert.match(copied.iconInfo.href, /^data:image\/png;base64,/, `icon href starts with ${copied.iconInfo.href}`);
        assert.equal(copied.iconInfo.type, 'image/png', `icon type is ${copied.iconInfo.type}`);
        assert.equal(copied.iconInfo.href, previewIcon.slice(0, 24));
      });

      savedScope = copied.scope;
      copiedLink = copied.copied;

      test('setting scope filters fills the copied view link', () => {
        const params = new URL(copiedLink).searchParams;
        assert.equal(params.get('view'), 'overview');
        assert.equal(params.get('kpi'), 'fpy');
        assert.equal(params.get('grain'), 'run');
        assert.ok(params.get('layout'), 'the link carried no layout');
        assert.equal(savedScope.portfolio, 'NPI');
        assert.equal(params.get('portfolio'), 'NPI', 'the link lost the Portfolio filter');
        for (const key of ['model', 'side', 'process', 'from', 'to']) {
          const value = savedScope[key];
          if (!value || value === 'ALL') {
            assert.equal(params.get(key), null, `the link carried ${key}=${params.get(key)} for a default value`);
          } else {
            assert.equal(params.get(key), value, `the link lost the ${key} filter (got ${params.get(key)})`);
          }
        }
        assert.ok(params.get('model') && params.get('side'), 'the link carried neither Model nor Side');
        assert.equal(params.get('from'), '2026-11-28');
        assert.equal(params.get('to'), '2026-12-27');
      });

      test('clearing the scope removes those filters from the next copied link', () => {
        assert.equal(copied.cleared.portfolio, 'ALL');
        assert.equal(copied.cleared.model, 'ALL');
        const params = new URL(copied.clearedLink).searchParams;
        assert.equal(params.get('kpi'), 'fpy', 'the cleared link lost its KPI tab');
        assert.equal(params.get('grain'), 'run', 'the cleared link lost its grain');
        for (const key of SCOPE_KEYS) {
          assert.equal(params.get(key), null, `the cleared link still carried ${key}=${params.get(key)}`);
        }
      });

      const jump = await browser.evaluate(JUMP_PROBE);
      if (jump?.error) throw new Error(jump.error);

      test('the deep dive ignores the Production search and station filter', () => {
        assert.equal(jump.noMatch.rows, 0, `a no-match search left ${jump.noMatch.rows} ledger rows`);
        assert.equal(
          jump.noMatch.deepButtons,
          jump.deepButtonsUnfiltered,
          `the deep dive changed from ${jump.deepButtonsUnfiltered} to ${jump.noMatch.deepButtons} Open rows buttons under a no-match search`
        );
        assert.ok(jump.openLabel, 'the local filter removed the deep-dive Open rows button');
      });

      test('a deep-dive jump clears the Production search and station filter', () => {
        assert.ok(jump.before.search && jump.before.station !== 'ALL', `the probe did not set the local filters: ${JSON.stringify(jump.before)}`);
        assert.match(jump.openLabel, /rows in Production Records$/, `unexpected jump button label: ${jump.openLabel}`);
        assert.equal(jump.after.search, '', `the search box still read "${jump.after.search}" after the jump`);
        assert.equal(jump.after.station, 'ALL', `the station filter still read "${jump.after.station}" after the jump`);
        assert.ok(jump.after.rows > 0, 'no Production rows showed after the jump');
      });
    } finally {
      if (browser) browser.close();
      browser = null;
    }

    if (copiedLink && savedScope) {
      const restored = await readScopeOnLink(copiedLink);
      test('a fresh browser restores the copied scope filters and deep dive', () => {
        assert.ok(restored.deepDive, 'the copied link did not open the deep dive');
        assert.deepEqual(restored.scope, savedScope, 'the restored scope differs from the copied scope');
      });

      const bogus = await readScopeOnLink(
        `${BASE}?view=overview&kpi=fpy&grain=run&portfolio=XYZ&family=NOPE&model=NOPE&phase=NOPE&side=NOPE&process=NOPE&from=2026-12-31&to=2026-01-01`
      );
      test('unknown scope values in a link fall back to ALL and no Period', () => {
        assert.ok(bogus.deepDive, 'the invalid link did not open the deep dive');
        assert.deepEqual(
          bogus.scope,
          { portfolio: 'ALL', family: 'ALL', model: 'ALL', phase: 'ALL', side: 'ALL', process: 'ALL', from: '', to: '' },
          `invalid values were kept: ${JSON.stringify(bogus.scope)}`
        );
      });
    }
  }
} catch (error) {
  console.error(`FAIL rendered view link scope: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (browser) browser.close();
  server.close();
}
