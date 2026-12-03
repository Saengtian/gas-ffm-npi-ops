/**
 * GAS HtmlService truncates a script at a literal `//` inside an href value.
 * The Help panel's documentation links used to compile to
 * `href:"https://github.com/..."`, which made the whole app fail at startup
 * with "SyntaxError: Invalid or unexpected token" in the deployed web app.
 *
 * Keep the scheme separator out of the compiled bundle: build it at runtime
 * from character codes so the source bundle GAS serves stays parseable.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const appSrc = readFileSync(join(ROOT, 'Part2_App.html'), 'utf8');
const bundle = readFileSync(join(ROOT, 'Bundle.html'), 'utf8');

assert.ok(
  !/href\s*=\s*["']https:\/\//.test(appSrc),
  'Part2_App.html must not put a literal https:// in an href attribute'
);
assert.ok(
  /String\.fromCharCode\(47,\s*47\)/.test(appSrc),
  'the docs URL must build its // separator from character codes'
);
assert.ok(
  !/href:\s*["']https:\/\//.test(bundle),
  'the compiled bundle must not contain href:"https:// for GAS to serve'
);

console.log('PASS no literal https:// href reaches GAS HtmlService');
