/**
 * A minimal headless-Chromium driver for the rendered checks.
 *
 * The project has no browser dependency in package.json — jsdom is not here and
 * would not lay anything out anyway — so the only way to measure a dialog is a
 * real browser. This module finds an installed Chrome or Edge, starts it headless
 * with a throwaway profile, speaks the DevTools protocol over the WebSocket in
 * Node 22, and hands back `navigate`, `evaluate`, viewport and colour-scheme
 * controls.
 *
 * Nothing is written inside the project: the profile lives in the system temp
 * folder and is removed on close.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const LOCAL_BROWSERS = [
  process.env.FFM_CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].filter(Boolean);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function findBrowser() {
  return LOCAL_BROWSERS.find((path) => existsSync(path)) || null;
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.handlers = new Map();
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(`${message.error.message}${message.error.data ? `: ${message.error.data}` : ''}`));
        else resolve(message.result);
        return;
      }
      for (const handler of this.handlers.get(message.method) || []) {
        if (!handler.sessionId || handler.sessionId === message.sessionId) handler.fn(message.params);
      }
    };
  }

  send(method, params = {}, sessionId) {
    const id = (this.seq += 1);
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  once(method, fn, sessionId) {
    const handler = { sessionId, fn: () => {} };
    handler.fn = (params) => {
      const list = this.handlers.get(method) || [];
      this.handlers.set(method, list.filter((entry) => entry !== handler));
      fn(params);
    };
    const list = this.handlers.get(method) || [];
    list.push(handler);
    this.handlers.set(method, list);
  }
}

const BROWSER_ATTEMPTS = 3;
const DEVTOOLS_PORT_WAIT_MS = 20000;

/** One launch attempt. The caller retries transient DevTools startup failures. */
async function launchBrowser({ width = 1280, height = 360 }) {
  const executable = findBrowser();
  if (!executable) return null;

  const profile = mkdtempSync(join(tmpdir(), 'ffm-dialog-'));
  const child = spawn(
    executable,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-gpu',
      '--hide-scrollbars',
      '--mute-audio',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      `--window-size=${width},${height}`,
      'about:blank'
    ],
    { stdio: 'ignore' }
  );
  // A stuck browser must not keep the test process alive after a failed start.
  child.unref();

  let socket = null;
  const cleanup = () => {
    try { socket?.close(); } catch (e) { /* already gone */ }
    try { child.kill(); } catch (e) { /* already gone */ }
    try { rmSync(profile, { recursive: true, force: true }); } catch (e) { /* temp folder */ }
  };

  try {
    const portFile = join(profile, 'DevToolsActivePort');
    let port = null;
    let path = null;
    const deadline = Date.now() + DEVTOOLS_PORT_WAIT_MS;
    while (Date.now() < deadline && !port) {
      try {
        if (existsSync(portFile)) {
          const [rawPort, rawPath] = readFileSync(portFile, 'utf8').split('\n');
          if (rawPort && rawPath) {
            port = rawPort.trim();
            path = rawPath.trim();
          }
        }
      } catch (error) {
        // Windows can lock the file while Chrome is still writing it; poll again.
      }
      if (!port) await sleep(100);
    }
    if (!port) {
      throw new Error(`could not start ${executable}: no DevTools port was published`);
    }

    socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = () => reject(new Error('DevTools WebSocket failed to open'));
    });
    const cdp = new Cdp(socket);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);

    return {
      /**
       * Emulates the OS colour-scheme preference (`prefers-color-scheme`). Pass
       * 'dark' or 'light'; anything else (or no argument) clears the override.
       * The app's bootstrap reads this media query when no saved theme exists.
       */
      async setColorScheme(scheme) {
        const value = scheme === 'dark' || scheme === 'light' ? scheme : null;
        await cdp.send(
          'Emulation.setEmulatedMedia',
          { media: '', features: value ? [{ name: 'prefers-color-scheme', value }] : [] },
          sessionId
        );
      },
      async setViewport(nextWidth, nextHeight) {
        await cdp.send(
          'Emulation.setDeviceMetricsOverride',
          { width: nextWidth, height: nextHeight, deviceScaleFactor: 1, mobile: false },
          sessionId
        );
      },
      async navigate(url) {
        const loaded = new Promise((resolve) => cdp.once('Page.loadEventFired', resolve, sessionId));
        await cdp.send('Page.navigate', { url }, sessionId);
        await loaded;
      },
      async evaluate(expression) {
        const result = await cdp.send(
          'Runtime.evaluate',
          { expression, awaitPromise: true, returnByValue: true },
          sessionId
        );
        if (result.exceptionDetails) {
          const description = result.exceptionDetails.exception?.description || result.exceptionDetails.text;
          throw new Error(description);
        }
        return result.result.value;
      },
      close: cleanup
    };
  } catch (error) {
    cleanup();
    throw error;
  }
}

/**
 * Starts a headless browser sized to `width` x `height` (the viewport the fit
 * rules are written for). Fails with a clear message when no browser is
 * installed, so a rendered check can never report a false pass by skipping.
 * A transient DevTools port or WebSocket failure is retried on a fresh profile.
 */
export async function startBrowser(options = {}) {
  if (!findBrowser()) {
    throw new Error(
      'no Chrome or Edge found on this machine; install Chrome or Edge, or set FFM_CHROME, to run rendered tests'
    );
  }
  let lastError = null;
  for (let attempt = 1; attempt <= BROWSER_ATTEMPTS; attempt += 1) {
    try {
      const browser = await launchBrowser(options);
      if (browser) return browser;
      lastError = new Error('browser launch returned no window');
    } catch (error) {
      lastError = error;
    }
    if (attempt < BROWSER_ATTEMPTS) await sleep(250 * attempt);
  }
  throw new Error(`${lastError.message} (browser launch failed after ${BROWSER_ATTEMPTS} attempts)`);
}
