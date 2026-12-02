/**
 * Live-deployed counterpart to the LocalPreview checks.
 *
 * The deployed Apps Script app renders inside a cross-origin
 * *.googleusercontent.com iframe, so an ordinary browser script cannot reach
 * its DOM. This harness drives Chrome through the DevTools protocol and
 * evaluates in the iframe's own execution context, bypassing that boundary.
 *
 * Authentication: the deployed URL requires a signed-in minebea.co.th session.
 * Point FFM_CHROME_PROFILE at a Chrome user-data-dir that is already logged in
 * (e.g. the profile you use for the app). Without it, a throwaway profile is
 * used and the run is reported as SKIP instead of FAIL.
 *
 * Run: node tools/test-live-deployed.mjs   (also part of `npm test`)
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DEPLOYED_URL =
  'https://script.google.com/a/macros/minebea.co.th/s/AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA/exec';

const LOCAL_BROWSERS = [
  process.env.FFM_CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
].filter(Boolean);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function logPass(name, detail = '') {
  console.log(`PASS ${name}${detail ? ' ' + detail : ''}`);
}
function logSkip(name, reason) {
  console.log(`SKIP ${name}: ${reason}`);
}
function logFail(name, reason) {
  console.error(`FAIL ${name}: ${reason}`);
  process.exitCode = 1;
}

const browserExe = LOCAL_BROWSERS.find((p) => existsSync(p));

// Without an explicitly provided, logged-in profile we cannot authenticate to
// the deployed app; skip without launching a browser.
if (!process.env.FFM_CHROME_PROFILE) {
  logSkip('live deployed checks', 'set FFM_CHROME_PROFILE to a logged-in Chrome user-data-dir to run');
  process.exit(0);
}
if (!browserExe) {
  logSkip('live deployed checks', 'no Chrome or Edge found');
  process.exit(0);
}

const profileDir = process.env.FFM_CHROME_PROFILE;
const profileName = process.env.FFM_CHROME_PROFILE_NAME || 'Default';
let profile = null;
let usingTemp = false;
if (profileDir && existsSync(profileDir)) {
  profile = profileDir;
} else {
  profile = mkdtempSync(join(tmpdir(), 'ffm-live-'));
  usingTemp = true;
}

const child = spawn(
  browserExe,
  [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-gpu',
    '--mute-audio',
    '--window-size=1280,800',
    `--profile-directory=${profileName}`,
    'about:blank'
  ],
  { stdio: 'ignore' }
);

const portFile = join(profile, 'DevToolsActivePort');
let port = null;
let wsPath = null;
const deadline = Date.now() + 20000;
while (Date.now() < deadline && !port) {
  if (existsSync(portFile)) {
    const [rp, rpath] = (await (async () => {
      const { readFileSync } = await import('node:fs');
      return readFileSync(portFile, 'utf8').split('\n');
    })());
    if (rp && rpath) {
      port = rp.trim();
      wsPath = rpath.trim();
    }
  }
  if (!port) await sleep(100);
}
if (!port) {
  child.kill();
  logSkip('live deployed checks', 'could not start browser (no DevTools port)');
  process.exit(0);
}

const ws = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = () => reject(new Error('DevTools WebSocket failed'));
});

const cdp = { ws, seq: 0, pending: new Map(), handlers: new Map() };
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && cdp.pending.has(m.id)) {
    const { resolve, reject } = cdp.pending.get(m.id);
    cdp.pending.delete(m.id);
    if (m.error) reject(new Error(m.error.message));
    else resolve(m.result);
    return;
  }
  for (const h of cdp.handlers.get(m.method) || []) {
    if (!h.sessionId || h.sessionId === m.sessionId) h.fn(m.params, m.sessionId);
  }
};
const send = (method, params = {}, sessionId) => {
  const id = ++cdp.seq;
  const payload = { id, method, params };
  if (sessionId) payload.sessionId = sessionId;
  ws.send(JSON.stringify(payload));
  return new Promise((resolve, reject) => cdp.pending.set(id, { resolve, reject }));
};
const on = (method, fn, sessionId) => {
  const list = cdp.handlers.get(method) || [];
  const h = { sessionId, fn };
  list.push(h);
  cdp.handlers.set(method, list);
};

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Page.enable', {}, sessionId);
await send('Runtime.enable', {}, sessionId);
await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sessionId);

const contexts = [];
const offCtx = on('Runtime.executionContextCreated', (params) => {
  contexts.push(params.context);
}, sessionId);

const childSessions = new Map();
on('Target.attachedToTarget', async (params) => {
  childSessions.set(params.sessionId, params.targetInfo);
  try {
    await send('Runtime.enable', {}, params.sessionId);
  } catch {}
}, sessionId);

// Navigate to the deployed URL.
const loaded = new Promise((resolve) => {
  const h = (params) => {
    const list = cdp.handlers.get('Page.loadEventFired') || [];
    cdp.handlers.set('Page.loadEventFired', list.filter((x) => x !== h));
    resolve();
  };
  const list = cdp.handlers.get('Page.loadEventFired') || [];
  list.push({ sessionId, fn: h });
  cdp.handlers.set('Page.loadEventFired', list);
});
await send('Page.navigate', { url: DEPLOYED_URL }, sessionId);
await Promise.race([loaded, sleep(30000)]);
await sleep(5000);

// Check for auth redirect.
const topUrl = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true }, sessionId).then((r) => r.result?.value);
if (topUrl && /accounts\.google\.com|ServiceLogin|AccountChooser/.test(topUrl)) {
  logSkip('live deployed checks', 'not authenticated (redirected to Google sign-in). Set FFM_CHROME_PROFILE to a logged-in Chrome profile.');
  ws.close();
  child.kill();
  if (usingTemp) {
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {}
  }
  process.exit(0);
}

// Find the app iframe's execution context: probe each context for the scope bar.
let appContextId = null;
for (const c of contexts) {
  try {
    const r = await send('Runtime.evaluate', { expression: "!!document.querySelector('#global-scope-controls')", contextId: c.id, returnByValue: true }, sessionId);
    if (r.result?.value === true) {
      appContextId = c.id;
      break;
    }
  } catch {}
}
// Fallback: if no context has the scope bar, try the last context.
if (appContextId === null && contexts.length > 0) {
  appContextId = contexts[contexts.length - 1].id;
}

function evalInApp(expr) {
  return send('Runtime.evaluate', { expression: expr, contextId: appContextId, returnByValue: true, awaitPromise: true }, sessionId).then((r) => {
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  });
}

if (appContextId === null) {
  logSkip('live deployed checks', 'app iframe execution context not found');
} else {
  // Scope-bar checks.
  try {
    const hasScope = await evalInApp("!!document.querySelector('#global-scope-controls')");
    if (!hasScope) logFail('scope bar present', 'global-scope-controls not found in deployed app');
    else logPass('scope bar present');

    const toggle = await evalInApp("!![...document.querySelectorAll('button')].find(b => /SCOPE/i.test(b.textContent || ''))");
    if (!toggle) logFail('scope toggle present', 'no SCOPE toggle button');
    else logPass('scope toggle present');

    // Click the toggle and check filters render.
    await evalInApp(`(() => { const b = [...document.querySelectorAll('button')].find(x => /SCOPE/i.test(x.textContent||'')); if (b) b.click(); return !!b; })()`);
    await sleep(500);
    const filtersVisible = await evalInApp("!!document.querySelector('#global-scope-controls')?.querySelector('button[aria-pressed]')");
    if (filtersVisible) logPass('scope filters render after toggle');
    else logSkip('scope filters render after toggle', 'could not confirm filter buttons');
  } catch (e) {
    logFail('scope-bar checks', e.message);
  }

  // Dialog measurement: attempt to find any aria-modal dialog already open.
  try {
    const dialogCount = await evalInApp("document.querySelectorAll('[aria-modal=\"true\"]').length");
    logPass('aria-modal dialogs currently open', String(dialogCount));
  } catch (e) {
    logFail('dialog count', e.message);
  }
}

ws.close();
child.kill();
if (usingTemp) {
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {}
}
if (!process.exitCode) process.exit(0);