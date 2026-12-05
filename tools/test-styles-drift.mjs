/**
 * Fails when the committed Styles.html does not match a fresh Tailwind build.
 *
 * Styles.html is generated from tailwind.config.js + tools/tailwind.css and is
 * served as-is by Apps Script, so a clone that edits a view's classes or the
 * config without rebuilding would ship a stylesheet that disagrees with the
 * sources. buildStyles() only generates text, so this check never rewrites the
 * committed file.
 *
 * Run: node tools/test-styles-drift.mjs   (also part of `npm test`)
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildStyles } from './build-css.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const committed = readFileSync(join(ROOT, 'Styles.html'), 'utf8');
const { html } = buildStyles();

assert.equal(
  committed,
  html,
  'Styles.html is stale: it differs from a fresh Tailwind build.\n' +
    'Rebuild and commit the result: npm run build:css'
);
console.log('PASS the committed Styles.html matches a fresh build');
