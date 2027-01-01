/**
 * Opt-in check for the live web app after a release.
 *
 * Checks the Build Timeline at 390, 768, 1024, 1280, 1440 and 1920 px:
 *
 *  - the meta columns collapse to the 132 px Dates cell below xl and return to
 *    the 240 px columns at xl;
 *  - the chart starts at 412 px below xl and 520 px at xl;
 *  - the outline is pinned at 768 px and wider and unpinned at 390 px;
 *  - Today is visible and on screen when it is in range, or the Today button is
 *    disabled and the board opens on a plan end when Today is outside the plan;
 *  - the Today button lands on Today at the current width.
 *
 * The script is not named test-*.mjs, so `npm test` does not run it. The live
 * URL comes from docs/deployment.md. The live app needs a Google sign-in, so
 * sign in once with a dedicated browser profile and reuse it:
 *
 *   npm run check:live-gantt -- --login     # sign in once, then close the browser
 *   npm run check:live-gantt
 *
 * `--profile <dir>` selects another browser profile. `--url <url>` overrides the
 * URL for a local preview or another deployment.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { findBrowser, startBrowser } from './lib/headless.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEPLOYMENT_DOC = join(ROOT, 'docs', 'deployment.md');
const DEFAULT_PROFILE = join(tmpdir(), 'ffm-live-gantt-profile');

const TODAY_TITLE = 'Scroll the timeline so today is in view';

const TODAY_HELPERS = String.raw`
  const findTodayButton = () =>
    [...document.querySelectorAll('button')].find(
      (button) => button.getAttribute('title') === '${TODAY_TITLE}'
    ) || [...document.querySelectorAll('button')].find(
      (button) => (button.textContent || '').trim() === 'Today'
    );
  const findTodayBadge = () =>
    [...document.querySelectorAll('span')].find(
      (span) => /bg-rose-500/.test(span.className) && /today/i.test(span.textContent.trim())
    );
  const isTodayVisible = () => {
    const badgeEl = findTodayBadge();
    if (!badgeEl) return false;
    const rect = badgeEl.getBoundingClientRect();
    const sr = sc.getBoundingClientRect();
    return (
      rect.left >= sr.left + (window.innerWidth >= 640 ? 280 - 1 : 0) &&
      rect.right <= sr.right + 1
    );
  };
`;

function usage() {
  return [
    'Usage: node tools/live-gantt-check.mjs [options]',
    '',
    'Checks Gantt column widths and Today behaviour on the live web app.',
    'The URL comes from docs/deployment.md unless --url is given.',
    '',
    'Options:',
    '  --login            Open a browser to sign in once, then close it',
    '  --profile <dir>    Browser profile folder (default: ' + DEFAULT_PROFILE + ')',
    '  --url <url>        Override the live web app URL',
    '  --help             Show this help',
    '',
    'This script is opt-in: npm test does not run it.'
  ].join('\n');
}

function fail(message) {
  throw new Error(message);
}

function parseArgs(argv) {
  const options = {
    help: false,
    login: false,
    profile: process.env.FFM_LIVE_PROFILE || DEFAULT_PROFILE,
    url: process.env.FFM_LIVE_URL || ''
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--login') options.login = true;
    else if (arg === '--url' || arg === '--profile') {
      const value = argv[(i += 1)];
      if (!value) fail(`${arg} needs a value`);
      options[arg.slice(2)] = value;
    } else if (arg.startsWith('--url=')) options.url = arg.slice('--url='.length);
    else if (arg.startsWith('--profile=')) options.profile = arg.slice('--profile='.length);
    else fail(`unknown option: ${arg}\n\n${usage()}`);
  }
  return options;
}

function liveUrlFromDoc() {
  const doc = readFileSync(DEPLOYMENT_DOC, 'utf8').replace(/\r\n/g, '\n');
  const match = doc.match(/^\|\s*Web app URL\s*\|\s*`([^`]+)`/m);
  if (!match) fail('docs/deployment.md has no Web app URL row');
  return match[1].trim();
}

function signInHelp(profileDir) {
  return [
    'Sign in once with the check browser profile:',
    `  npm run check:live-gantt -- --login --profile "${profileDir}"`,
    'Sign in with your @minebea.co.th account, close the browser window, then run the check again.',
    'The check does not type your password or copy your normal browser profile.'
  ].join('\n');
}

async function runLogin(profileDir, url) {
  const executable = findBrowser();
  if (!executable) fail('no Chrome or Edge found on this machine; install Chrome or Edge, or set FFM_CHROME');
  mkdirSync(profileDir, { recursive: true });
  console.log(`Opening ${url}`);
  console.log(`Browser profile: ${profileDir}`);
  console.log('Sign in as your @minebea.co.th account. Close the browser window when the app loads.');
  const child = spawn(
    executable,
    [
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      url
    ],
    { stdio: 'ignore' }
  );
  await new Promise((resolvePromise, rejectPromise) => {
    child.on('error', rejectPromise);
    child.on('exit', () => {
      console.log('Browser closed. Run the check again to test the live web app.');
      resolvePromise();
    });
  });
}

const FIND_SCROLLER = String.raw`
  const chart = document.querySelector('[data-gantt-chart]');
  let sc = chart && chart.parentElement;
  while (sc && !(sc.scrollWidth > sc.clientWidth && sc.className.includes('overflow-auto'))) {
    sc = sc.parentElement;
  }
`;

const READY_OPEN = String.raw`(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const waitFor = async (check, tries, delay) => {
    for (let i = 0; i < tries; i += 1) {
      if (check()) return true;
      await sleep(delay);
    }
    return false;
  };
  const snapshot = () => ({
    href: location.href,
    title: document.title,
    text: String((document.body && document.body.innerText) || '').slice(0, 800)
  });
  if (/accounts\.google\.com|ServiceLogin/i.test(location.href)) {
    return { error: 'Not signed in to the live web app', ...snapshot() };
  }
  const bodyText = String((document.body && document.body.innerText) || '');
  if (/Sign-in required/i.test(bodyText)) {
    return { error: 'the live app says Sign-in required', ...snapshot() };
  }
  if (/Startup Error/i.test(bodyText)) {
    return { error: 'the live app showed a startup error', ...snapshot() };
  }
  const hasApp = await waitFor(
    () => Boolean(document.querySelector('[data-nav-group="run"] button')),
    450,
    200
  );
  if (!hasApp) return { error: 'the app did not finish loading', ...snapshot() };
  const nav = [...document.querySelectorAll('[data-nav-group="run"] button')].find(
    (button) => /Build Plan/i.test(button.textContent || '')
  );
  if (!nav) return { error: 'the Build Plan & Status nav button was not found', ...snapshot() };
  nav.click();
  let tab = null;
  const hasTab = await waitFor(() => {
    tab = [...document.querySelectorAll('[role="tab"]')].find(
      (button) => /Build Timeline/i.test(button.textContent || '')
    );
    return Boolean(tab);
  }, 80, 100);
  if (!hasTab) return { error: 'the Build Timeline tab was not found', ...snapshot() };
  tab.click();
  const hasChart = await waitFor(
    () => Boolean(document.querySelector('[data-gantt-chart]')),
    300,
    200
  );
  if (!hasChart) return { error: 'the Build Timeline rendered no chart rows', ...snapshot() };
  ${FIND_SCROLLER}
  if (!sc) return { error: 'the timeline scroller was not rendered', ...snapshot() };
  await sleep(900);
  return true;
})()`;

const SCROLL_LEFT = String.raw`(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  ${FIND_SCROLLER}
  if (!sc) return null;
  sc.scrollLeft = 0;
  await sleep(200);
  return Math.round(sc.scrollLeft);
})()`;

const WAIT_FULL = String.raw`(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  ${FIND_SCROLLER}
  if (!sc) return false;
  for (let i = 0; i < 30; i += 1) {
    const headerMeta = [...sc.querySelectorAll('div')].find(
      (el) => el.className.includes('w-[132px] xl:w-[240px]') && el.className.includes('py-2.5')
    );
    if (headerMeta && Math.round(headerMeta.getBoundingClientRect().width) === 240) return true;
    await sleep(100);
  }
  return false;
})()`;

const MEASURE = String.raw`(() => {
  ${FIND_SCROLLER}
  if (!sc) return { error: 'the timeline scroller was not rendered' };
  ${TODAY_HELPERS}
  const text = (el) => (el ? el.innerText.replace(/\s+/g, ' ').trim() : null);
  const scRect = sc.getBoundingClientRect();
  const todayButton = findTodayButton();
  const badge = findTodayBadge();
  const badgeRect = badge ? badge.getBoundingClientRect() : null;
  const markerRect = badge ? badge.parentElement.getBoundingClientRect() : null;
  const headerRow = sc.querySelector('.flex.border-b');
  const outlineCells = [...sc.querySelectorAll('div')].filter(
    (el) =>
      el.className.includes('w-[280px]') &&
      el.classList.contains('sticky') &&
      el.classList.contains('left-0')
  );
  const outlineHead = outlineCells.find((el) => el.className.includes('py-2.5'));
  const outlineRow = outlineCells.find((el) => el.className.includes('h-9'));
  const headerMeta = [...sc.querySelectorAll('div')].find(
    (el) => el.className.includes('w-[132px] xl:w-[240px]') && el.className.includes('py-2.5')
  );
  const child = (parent, cls) =>
    parent ? [...parent.children].find((el) => el.classList.contains(cls)) : null;
  const compactHead = child(headerMeta, 'xl:hidden');
  const fullHead = child(headerMeta, 'xl:block');
  const rowMeta = [...sc.querySelectorAll('div')]
    .filter(
      (el) =>
        el.className.includes('w-[132px] xl:w-[240px]') &&
        el.className.includes('h-9') &&
        child(el, 'xl:hidden') &&
        child(el, 'xl:block')
    )
    .map((cell) => {
      const compact = child(cell, 'xl:hidden');
      const full = child(cell, 'xl:block');
      const compactSpan = compact.querySelector('span');
      const rect = cell.getBoundingClientRect();
      return {
        width: Math.round(rect.width),
        inScroller: rect.left >= scRect.left - 1 && rect.right <= scRect.right + 1,
        compactText: text(compact),
        compactDisplay: getComputedStyle(compact).display,
        compactFits: compactSpan.scrollWidth <= compactSpan.clientWidth + 1,
        fullDisplay: getComputedStyle(full).display
      };
    });
  const headRect = headerMeta ? headerMeta.getBoundingClientRect() : null;
  const chartLeft = headRect ? Math.round(headRect.right - scRect.left + sc.scrollLeft) : null;
  const todayColumn = sc.querySelector('[class*="bg-rose-500/10"]');
  const todayOffset = todayColumn ? parseFloat(todayColumn.style.left) : null;
  return {
    vw: window.innerWidth,
    chartLeft,
    scrollLeft: Math.round(sc.scrollLeft),
    maxLeft: Math.max(0, Math.round(sc.scrollWidth - sc.clientWidth)),
    scrollTop: Math.round(sc.scrollTop),
    scrollerLeft: Math.round(scRect.left),
    todayButtonFound: Boolean(todayButton),
    todayButtonDisabled: Boolean(todayButton && todayButton.disabled),
    todayBadgePresent: Boolean(badge),
    todayColumns: sc.querySelectorAll('[class*="bg-rose-500/10"]').length,
    todayOffset: Number.isFinite(todayOffset) ? todayOffset : null,
    todayVisible: isTodayVisible(),
    todayMargin: markerRect ? Math.round(markerRect.left - scRect.left) : null,
    outline: {
      headPosition: outlineHead ? getComputedStyle(outlineHead).position : null,
      rowPosition: outlineRow ? getComputedStyle(outlineRow).position : null,
      rowLeft: outlineRow ? Math.round(outlineRow.getBoundingClientRect().left) : null
    },
    headerText: text(headerRow),
    meta: headerMeta
      ? {
          width: Math.round(headRect.width),
          inScroller: headRect.left >= scRect.left - 1 && headRect.right <= scRect.right + 1,
          compactDisplay: compactHead ? getComputedStyle(compactHead).display : null,
          compactText: text(compactHead),
          fullDisplay: fullHead ? getComputedStyle(fullHead).display : null
        }
      : null,
    rowMeta
  };
})()`;

const JUMP_TODAY = String.raw`(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  ${FIND_SCROLLER}
  if (!sc) return null;
  ${TODAY_HELPERS}
  const button = findTodayButton();
  if (!button || button.disabled) return null;
  button.click();
  await sleep(400);
  return {
    scrollLeft: Math.round(sc.scrollLeft),
    todayVisible: isTodayVisible()
  };
})()`;

function expectedTodayScroll(m, offset) {
  const compact = m.vw < 640;
  const sticky = compact ? 0 : 280;
  const pad = compact ? 16 : 24;
  return Math.max(0, Math.min(m.maxLeft, m.chartLeft + offset - sticky - pad));
}

function assertOutline(m, pinned, width) {
  const expected = pinned ? 'sticky' : 'static';
  assert.equal(m.outline.headPosition, expected, `the outline header is not ${expected} at ${width} px`);
  assert.equal(m.outline.rowPosition, expected, `the outline row cell is not ${expected} at ${width} px`);
}

function assertCompact(m, width) {
  assert.equal(m.vw, width, `the viewport is ${m.vw} px, expected ${width} px`);
  assert.ok(m.meta, `the header meta cell was not rendered at ${width} px`);
  assert.equal(m.meta.width, 132, `the ${width} px meta cell is not 132 px`);
  assert.equal(m.meta.compactDisplay, 'block', `the Dates header label is not shown at ${width} px`);
  assert.equal(m.meta.compactText, 'Dates', `the compact header label is not Dates at ${width} px`);
  assert.equal(m.meta.fullDisplay, 'none', `the full meta grid is still shown at ${width} px`);
  assert.ok((m.headerText || '').includes('Dates'), `the header does not show Dates at ${width} px`);
  assert.ok(!(m.headerText || '').includes('Duration'), `the ${width} px header still shows Duration`);
  if (width >= 640) assert.ok(m.meta.inScroller, `the Dates header is not inside the scroller at ${width} px`);
  assert.equal(m.chartLeft, 412, `the ${width} px chart does not start at 412 px`);
  assertOutline(m, width >= 640, width);
  assert.ok(m.rowMeta.length > 0, `no task meta cells were rendered at ${width} px`);
  for (const row of m.rowMeta) {
    assert.equal(row.width, 132, `a task meta cell is not 132 px wide at ${width} px`);
    assert.equal(row.compactDisplay, 'flex', `the compact Dates cell is not shown in a row at ${width} px`);
    assert.equal(row.fullDisplay, 'none', `the full meta grid is still shown in a row at ${width} px`);
    if (width >= 640) assert.ok(row.inScroller, `a Dates row cell is outside the scroller at ${width} px`);
    assert.ok(row.compactFits, `row Dates text is clipped at ${width} px`);
    assert.ok(
      /[A-Z][a-z]{2} \d+ – [A-Z][a-z]{2} \d+/.test(row.compactText || ''),
      `row Dates text missing at ${width} px: ${row.compactText}`
    );
  }
}

function assertFull(m, width) {
  assert.equal(m.vw, width, `the viewport is ${m.vw} px, expected ${width} px`);
  assert.ok(m.meta, `the header meta cell was not rendered at ${width} px`);
  assert.equal(m.meta.width, 240, `the ${width} px meta cell is not 240 px`);
  assert.equal(m.meta.compactDisplay, 'none', `the Dates header label is still shown at ${width} px`);
  assert.equal(m.meta.fullDisplay, 'block', `the full meta grid is not shown at ${width} px`);
  assert.ok(m.meta.inScroller, `the full meta header is not inside the scroller at ${width} px`);
  assert.equal(m.chartLeft, 520, `the ${width} px chart does not start at 520 px`);
  assertOutline(m, true, width);
  for (const label of ['Duration', 'Start', 'Finish', 'Float', '%']) {
    assert.ok((m.headerText || '').includes(label), `the ${width} px header is missing ${label}`);
  }
  assert.ok(!(m.headerText || '').includes('Dates'), `the ${width} px header still shows Dates`);
  assert.ok(m.rowMeta.length > 0, `no task meta cells were rendered at ${width} px`);
  for (const row of m.rowMeta) {
    assert.equal(row.width, 240, `a task meta cell is not 240 px wide at ${width} px`);
    assert.equal(row.fullDisplay, 'block', `the full meta grid is not shown in a row at ${width} px`);
    assert.equal(row.compactDisplay, 'none', `the compact Dates cell is still shown in a row at ${width} px`);
  }
}

function assertToday(m, width, firstOpen) {
  assert.equal(m.todayButtonFound, true, `the Today button was not rendered at ${width} px`);
  assert.ok(Number.isFinite(m.chartLeft), `the chart start was not measured at ${width} px`);
  assert.ok(Number.isFinite(m.maxLeft), `the maximum scroll position was not measured at ${width} px`);
  if (firstOpen) assert.equal(m.scrollTop, 0, `the board scrolled vertically on first open at ${width} px`);
  if (m.todayButtonDisabled) {
    assert.equal(m.todayBadgePresent, false, `the Today badge is shown while the Today button is disabled at ${width} px`);
    assert.equal(m.todayColumns, 0, `the Today column highlight is shown while the Today button is disabled at ${width} px`);
    assert.equal(m.todayVisible, false, `the Today marker is visible while the Today button is disabled at ${width} px`);
    if (firstOpen) {
      const start = expectedTodayScroll(m, 0);
      const end = m.maxLeft;
      const landed = Math.abs(m.scrollLeft - start) <= 1 || Math.abs(m.scrollLeft - end) <= 1;
      assert.ok(
        landed,
        `Today is outside the plan, so the board should open at ${start} px or ${end} px, not ${m.scrollLeft} px at ${width} px`
      );
    }
    return;
  }
  assert.equal(m.todayBadgePresent, true, `the Today badge is missing at ${width} px`);
  assert.ok(m.todayColumns > 0, `the Today column highlight is missing at ${width} px`);
  assert.ok(Number.isFinite(m.todayOffset), `the Today column offset was not measured at ${width} px`);
  const expected = expectedTodayScroll(m, m.todayOffset);
  if (firstOpen) {
    assert.equal(m.todayVisible, true, `the Today marker is not visible at ${width} px`);
    assert.ok(
      Math.abs(m.scrollLeft - expected) <= 1,
      `the board opened at ${m.scrollLeft} px, expected Today at ${expected} px at ${width} px`
    );
    if (width === 390) {
      if (expected < m.maxLeft - 1) {
        assert.equal(m.todayMargin, 16, `Today is not 16 px from the left edge at 390 px`);
      } else {
        assert.ok(m.todayMargin >= 16, `Today is closer than 16 px to the left edge at 390 px`);
      }
    }
  }
  assert.ok(m.afterTodayClick, `the Today button click did not run at ${width} px`);
  assert.ok(
    Math.abs(m.afterTodayClick.scrollLeft - expected) <= 1,
    `the Today button landed at ${m.afterTodayClick.scrollLeft} px, expected ${expected} px at ${width} px`
  );
  assert.equal(
    m.afterTodayClick.todayVisible,
    true,
    `the Today marker is not visible after the Today button click at ${width} px`
  );
}

async function assertEntry(browser, url, profileDir) {
  const info = await browser.evaluate(String.raw`({
    href: location.href,
    title: document.title,
    text: String((document.body && document.body.innerText) || '').slice(0, 1200)
  })`);
  const isLive = new URL(url).hostname === 'script.google.com';
  if (/accounts\.google\.com|ServiceLogin/i.test(info.href) || /Sign in - Google Accounts/i.test(info.title)) {
    fail(`Not signed in to the live web app.\n${signInHelp(profileDir)}`);
  }
  if (isLive && !/^https:\/\/script\.google\.com\//i.test(info.href)) {
    fail(`The live URL opened ${info.href} instead of the Apps Script web app.\n${signInHelp(profileDir)}`);
  }
  if (/Sign-in required/i.test(info.text)) {
    fail(
      'The live app shows Sign-in required. Sign in with an @minebea.co.th account and grant the requested access.\n' +
      signInHelp(profileDir)
    );
  }
  if (/Startup Error/i.test(info.text)) {
    fail(`The live app showed a startup error:\n${info.text}`);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    return;
  }
  const url = options.url || liveUrlFromDoc();
  const profileDir = resolve(options.profile);
  if (options.login) {
    await runLogin(profileDir, url);
    return;
  }

  console.log(`Checking live web app: ${url}`);
  console.log(`Browser profile: ${profileDir}`);
  let browser = null;
  let failures = 0;
  const test = (name, fn) => {
    try {
      fn();
      console.log(`PASS ${name}`);
    } catch (error) {
      failures += 1;
      console.error(`FAIL ${name}: ${error.message}`);
    }
  };

  try {
    browser = await startBrowser({ width: 1024, height: 900, profileDir }).catch((error) => {
      fail(
        `Could not start the browser with profile ${profileDir}: ${error.message}\n` +
        'Close any browser window that uses this profile, then try again.'
      );
    });
    await browser.setColorScheme('light');
    await browser.navigate(url);
    await assertEntry(browser, url, profileDir);
    await browser.evaluate(String.raw`(() => {
      try { localStorage.setItem('ffm-language', 'en'); } catch (error) {}
      return true;
    })()`);

    const measure = async () => {
      const result = await browser.evaluate(MEASURE);
      if (result?.error) fail(result.error);
      return result;
    };
    const scrollToStart = async () => {
      const left = await browser.evaluate(SCROLL_LEFT);
      if (left === null) fail('the timeline scroller was not rendered');
      if (left !== 0) fail(`the timeline did not scroll back to the left edge (scrollLeft ${left})`);
    };
    const jumpToday = async (measurement) => {
      measurement.afterTodayClick = await browser.evaluate(JUMP_TODAY);
      return measurement;
    };
    const freshOpen = async (width, height) => {
      await browser.setViewport(width, height);
      await browser.navigate(url);
      const ready = await browser.evaluate(READY_OPEN);
      if (ready?.error) {
        if (/Not signed in/i.test(ready.error)) fail(`${ready.error}\n${signInHelp(profileDir)}`);
        const detail = [ready.href, ready.title, ready.text].filter(Boolean).join(' | ');
        fail(`${ready.error}${detail ? ` — ${detail}` : ''}`);
      }
      return jumpToday(await measure());
    };

    const opened1024 = await freshOpen(1024, 900);
    test('live Gantt Today state and first open at 1024 px', () => {
      assertToday(opened1024, 1024, true);
    });
    await scrollToStart();
    const compact1024 = await measure();
    test('live Gantt 132 px Dates meta and 412 px chart start at 1024 px', () => {
      assertCompact(compact1024, 1024);
    });

    await browser.setViewport(1280, 900);
    const updated = await browser.evaluate(WAIT_FULL);
    const full1280 = await jumpToday(await measure());
    test('live Gantt 240 px meta columns and 520 px chart start at 1280 px', () => {
      assert.ok(updated, 'the layout did not switch to the xl meta columns');
      assertFull(full1280, 1280);
    });
    test('live Gantt Today state and button after resize to 1280 px', () => {
      assertToday(full1280, 1280, false);
    });

    const openedPhone = await freshOpen(390, 844);
    test('live Gantt Today state and first open at 390 px', () => {
      assertToday(openedPhone, 390, true);
      if (openedPhone.scrollLeft > 0) {
        assert.ok(openedPhone.outline.rowLeft < openedPhone.scrollerLeft, 'the outline row stays fixed on screen at 390 px');
      }
    });
    await scrollToStart();
    const compactPhone = await measure();
    test('live Gantt 132 px Dates meta and unpinned outline at 390 px', () => {
      assertCompact(compactPhone, 390);
    });

    const openedTablet = await freshOpen(768, 900);
    test('live Gantt Today state and first open at 768 px', () => {
      assertToday(openedTablet, 768, true);
      assertOutline(openedTablet, true, 768);
    });
    await scrollToStart();
    const compactTablet = await measure();
    test('live Gantt 132 px Dates meta and pinned outline at 768 px', () => {
      assertCompact(compactTablet, 768);
    });

    const openedLaptop = await freshOpen(1440, 900);
    test('live Gantt Today state and first open at 1440 px', () => {
      assertToday(openedLaptop, 1440, true);
      assertOutline(openedLaptop, true, 1440);
    });
    await scrollToStart();
    const fullLaptop = await measure();
    test('live Gantt 240 px meta columns and 520 px chart start at 1440 px', () => {
      assertFull(fullLaptop, 1440);
    });

    const openedDesktop = await freshOpen(1920, 900);
    test('live Gantt Today state and first open at 1920 px', () => {
      assertToday(openedDesktop, 1920, true);
      assertOutline(openedDesktop, true, 1920);
    });
    await scrollToStart();
    const fullDesktop = await measure();
    test('live Gantt 240 px meta columns and 520 px chart start at 1920 px', () => {
      assertFull(fullDesktop, 1920);
    });
  } finally {
    if (browser) browser.close();
  }

  if (failures > 0) {
    console.error(`FAIL live Gantt check: ${failures} check(s) failed`);
    process.exitCode = 1;
    return;
  }
  console.log('Live Gantt check passed.');
}

main().catch((error) => {
  console.error(`FAIL live Gantt check: ${error.message}`);
  process.exitCode = 1;
});
