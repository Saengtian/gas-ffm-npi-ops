/**
 * Live-deployed counterpart to the LocalPreview checks.
 *
 * The deployed Apps Script app renders inside a cross-origin
 * *.googleusercontent.com iframe, so ordinary page scripts cannot reach its
 * DOM. The shared headless driver exposes each frame's execution context, so
 * this harness runs the scope-bar and dialog checks inside the app itself.
 *
 * Opt in with FFM_LIVE=1. The deployed URL needs a signed-in minebea.co.th
 * session; create it once with tools/live-signin.mjs, which persists a dedicated
 * Chrome profile at FFM_CHROME_PROFILE (or ~/.ffm-live-chrome-profile).
 *
 * Run: FFM_LIVE=1 node tools/test-live-deployed.mjs
 */
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { startBrowser } from './lib/headless.mjs';

const DEPLOYED_URL =
  'https://script.google.com/a/macros/minebea.co.th/s/AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA/exec';

const PROFILE = process.env.FFM_CHROME_PROFILE || join(homedir(), '.ffm-live-chrome-profile');
const MOBILE = { width: 390, height: 844 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pass = (name, detail = '') => console.log(`PASS ${name}${detail ? ' ' + detail : ''}`);
const skip = (name, reason) => console.log(`SKIP ${name}: ${reason}`);
const fail = (name, reason) => {
  console.error(`FAIL ${name}: ${reason}`);
  process.exitCode = 1;
};

if (!process.env.FFM_LIVE) {
  skip('live deployed checks', 'opt in with FFM_LIVE=1');
  process.exit(0);
}
if (!existsSync(PROFILE)) {
  skip('live deployed checks', `no persisted profile at ${PROFILE}. Run: node tools/live-signin.mjs`);
  process.exit(0);
}

const browser = await startBrowser({ ...MOBILE, profile: PROFILE, profileName: 'Default' });
if (!browser) {
  skip('live deployed checks', 'no Chrome or Edge found');
  process.exit(0);
}

try {
  await browser.navigate(DEPLOYED_URL);

  const url = await browser.evaluate('location.href');
  if (/accounts\.google\.com|ServiceLogin|AccountChooser/.test(url)) {
    skip('live deployed checks', 'not authenticated. Sign in with: node tools/live-signin.mjs');
  } else {
    const app = await findApp();
    if (!app) {
      skip('live deployed checks', 'app iframe not found');
    } else {
      await checkScopeBar(app);
      await checkDialogs(app);
    }
  }
} catch (error) {
  fail('live deployed checks', error.message);
} finally {
  browser.close();
}

if (!process.exitCode) process.exit(0);

/** The context whose document contains the app's scope bar. */
async function findApp() {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    for (const context of browser.contexts()) {
      try {
        if (await browser.evaluateInContext("!!document.querySelector('#global-scope-controls')", context)) {
          return context;
        }
      } catch (e) {
        /* context went away mid-probe */
      }
    }
    await sleep(500);
  }
  return null;
}

function read(app, expression) {
  return browser.evaluateInContext(expression, app);
}

async function checkScopeBar(app) {
  const collapsed = await read(app, "getComputedStyle(document.querySelector('#global-scope-controls')).display === 'none'");
  if (!collapsed) {
    fail('scope bar collapses on mobile', 'filters are visible before the toggle');
    return;
  }
  pass('scope bar collapses on mobile');

  const clicked = await read(
    app,
    `(() => { const b = document.querySelector('button[aria-controls="global-scope-controls"]'); if (!b) return false; b.click(); return true; })()`
  );
  if (!clicked) {
    fail('scope toggle present', 'no toggle button');
    return;
  }
  await sleep(200);

  const expanded = await read(app, `document.querySelector('button[aria-controls="global-scope-controls"]').getAttribute('aria-expanded') === 'true'`);
  if (!expanded) {
    fail('scope toggle expands', 'aria-expanded did not become true');
    return;
  }
  pass('scope toggle expands');

  const filters = await read(app, `document.querySelectorAll('#global-scope-controls button[aria-pressed]').length`);
  if (filters > 0) pass('scope filters render', `${filters} pressed toggles`);
  else fail('scope filters render', 'no aria-pressed filters found');
}

async function checkDialogs(app) {
  const dialogs = await read(
    app,
    `[...document.querySelectorAll('[aria-modal="true"]')].map((d) => { const r = d.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; })`
  );
  if (!dialogs || dialogs.length === 0) {
    pass('no dialog open at rest');
    return;
  }
  const overflow = dialogs.filter(
    (d) => d.left < 0 || d.top < 0 || d.right > MOBILE.width || d.bottom > MOBILE.height
  );
  if (overflow.length > 0) fail('dialogs fit the viewport', `${overflow.length} of ${dialogs.length} exceed ${MOBILE.width}x${MOBILE.height}`);
  else pass('dialogs fit the viewport', `${dialogs.length} open`);
}
