/**
 * A minimal headless-Chromium driver for the rendered checks.
 *
 * The project has no browser dependency in package.json — jsdom is not here and
 * would not lay anything out anyway — so the only way to measure a dialog is a
 * real browser. This module finds an installed Chrome or Edge, starts it headless
 * and speaks the DevTools protocol over the WebSocket in Node 22.
 *
 * By default the profile lives in the system temp folder and is removed on
 * close. Pass `profile` to reuse a persistent user-data-dir instead (the live
 * harness signs in once and reuses that directory).
 *
 * Frame contexts: `contexts()` lists every execution context (including
 * cross-origin iframes) and `evaluateInContext()` runs an expression inside one,
 * which is how a page wrapped in a *.googleusercontent.com iframe is inspected.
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
        if (!handler.sessionId || handler.sessionId === message.sessionId) {
          handler.fn(message.params, message.sessionId);
        }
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

  on(method, fn, sessionId) {
    const handler = { sessionId, fn };
    const list = this.handlers.get(method) || [];
    list.push(handler);
    this.handlers.set(method, list);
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

/**
 * Starts a headless browser sized to `width` x `height` (the viewport the fit
 * rules are written for). Returns null when no browser is installed, so callers
 * can skip loudly instead of failing on a machine without Chrome.
 */
export async function startBrowser({ width = 1280, height = 360, profile = null, profileName = null } = {}) {
  const executable = findBrowser();
  if (!executable) return null;

  const persistent = Boolean(profile);
  const profileDir = persistent ? profile : mkdtempSync(join(tmpdir(), 'ffm-dialog-'));
  const child = spawn(
    executable,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profileDir}`,
      ...(profileName ? [`--profile-directory=${profileName}`] : []),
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

  const portFile = join(profileDir, 'DevToolsActivePort');
  let port = null;
  let path = null;
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline && !port) {
    if (existsSync(portFile)) {
      const [rawPort, rawPath] = readFileSync(portFile, 'utf8').split('\n');
      if (rawPort && rawPath) {
        port = rawPort.trim();
        path = rawPath.trim();
      }
    }
    if (!port) await sleep(100);
  }
  if (!port) {
    child.kill();
    throw new Error(`could not start ${executable}: no DevTools port was published`);
  }

  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error('DevTools WebSocket failed to open'));
  });
  const cdp = new Cdp(socket);

  // Register before Runtime.enable so the initial context is captured.
  const contexts = [];
  cdp.on('Runtime.executionContextCreated', (context, sessionId) => {
    contexts.push({ id: context.id, origin: context.origin, frameId: context.auxData?.frameId, sessionId });
  });

  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
  await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sessionId);

  // Cross-origin iframes run in their own target; enable Runtime so their
  // execution contexts are reported.
  cdp.on('Target.attachedToTarget', (params) => {
    cdp.send('Runtime.enable', {}, params.sessionId).catch(() => {});
  });

  const evaluateIn = async (expression, targetSession, contextId) => {
    const result = await cdp.send(
      'Runtime.evaluate',
      { expression, awaitPromise: true, returnByValue: true, ...(contextId ? { contextId } : {}) },
      targetSession
    );
    if (result.exceptionDetails) {
      const description = result.exceptionDetails.exception?.description || result.exceptionDetails.text;
      throw new Error(description);
    }
    return result.result.value;
  };

  const close = () => {
    try { socket.close(); } catch (e) { /* already gone */ }
    try { child.kill(); } catch (e) { /* already gone */ }
    if (!persistent) {
      try { rmSync(profileDir, { recursive: true, force: true }); } catch (e) { /* temp folder */ }
    }
  };

  return {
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
    evaluate(expression) {
      return evaluateIn(expression, sessionId);
    },
    evaluateInContext(expression, context) {
      return evaluateIn(expression, context.sessionId, context.id);
    },
    contexts() {
      return contexts.slice();
    },
    close
  };
}
