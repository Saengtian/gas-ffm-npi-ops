#!/usr/bin/env node
/**
 * One-time manual sign-in for the live-deployed harness.
 *
 * Chrome's auth tokens are DPAPI-bound to a profile Chrome itself created, so a
 * copied profile cannot decrypt them. This script launches Chrome (visible) with
 * a dedicated, persistent user-data-dir, lets you sign in to the deployed app,
 * and then leaves that profile on disk for tools/test-live-deployed.mjs to reuse.
 *
 * Run: node tools/live-signin.mjs
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import readline from 'node:readline';

const DEPLOYED_URL =
  'https://script.google.com/a/macros/minebea.co.th/s/AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA/exec';

const PROFILE =
  process.env.FFM_CHROME_PROFILE || join(homedir(), '.ffm-live-chrome-profile');

const LOCAL_BROWSERS = [
  process.env.FFM_CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
].filter(Boolean);

const browserExe = LOCAL_BROWSERS.find((p) => existsSync(p));
if (!browserExe) {
  console.error('No Chrome or Edge found. Set FFM_CHROME to the browser executable.');
  process.exit(1);
}

mkdirSync(PROFILE, { recursive: true });

console.log('Profile directory:', PROFILE);
console.log('Opening Chrome. Sign in to the deployed app in the window, then');
console.log('close that Chrome window (or press Enter here once signed in).\n');

const child = spawn(
  browserExe,
  [
    `--user-data-dir=${PROFILE}`,
    '--profile-directory=Default',
    '--no-first-run',
    '--no-default-browser-check',
    '--new-window',
    DEPLOYED_URL
  ],
  { stdio: 'ignore', detached: true }
);
child.unref();

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question('Press Enter once you are signed in and Chrome is closed: ', () => {
  rl.close();
  try {
    process.kill(child.pid);
  } catch {}
  console.log('\nProfile persisted at', PROFILE);
  console.log('Now run:');
  console.log(`  FFM_CHROME_PROFILE="${PROFILE}" node tools/test-live-deployed.mjs`);
  process.exit(0);
});

// If Chrome exits on its own, finish too.
child.on('exit', () => {
  try {
    rl.close();
  } catch {}
  console.log('\nChrome closed. Profile persisted at', PROFILE);
  process.exit(0);
});
