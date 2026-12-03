/**
 * Simulate the GAS HtmlService transformation that broke the live app.
 *
 * On very long minified lines GAS treats an unescaped `//` as a comment and
 * removes everything after it up to the newline. The old Help-panel links
 * compiled to `href:"https://github.com/..."`, so the strip deleted most of
 * the bundle and left an unterminated string literal. This test applies the
 * same strip to the committed bundle and requires the resulting script to
 * still parse.
 *
 * Set FFM_BUNDLE_PATH to check any other bundle, e.g. a pre-fix build:
 *   FFM_BUNDLE_PATH=path/to/old/Bundle.html node tools/test-gas-html-transform-simulation.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const bundlePath = process.env.FFM_BUNDLE_PATH || join(ROOT, 'Bundle.html');
const bundle = readFileSync(bundlePath, 'utf8');

// Short lines (React's own URLs) and backslash-escaped regex slashes survive.
const LONG_LINE = 65536;
const findUnescapedSlashes = (line) => {
  for (let col = 1; col < line.length; col += 1) {
    if (line[col] === '/' && line[col + 1] === '/' && line[col - 1] !== '\\') return col;
  }
  return -1;
};

const simulateGasStrip = (source) =>
  source
    .split('\n')
    .map((rawLine) => {
      const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
      if (line.length <= LONG_LINE) return rawLine;
      const cut = findUnescapedSlashes(line);
      return cut === -1 ? rawLine : line.slice(0, cut);
    })
    .join('\n');

const scriptStart = bundle.indexOf('<script>');
const scriptEnd = bundle.lastIndexOf('</script>');
assert.ok(scriptStart !== -1 && scriptEnd > scriptStart, 'bundle must contain an inline script');
const script = bundle.slice(scriptStart + '<script>'.length, scriptEnd);
const served = simulateGasStrip(script);

let parseError = null;
try {
  new Function(served);
} catch (error) {
  parseError = error;
}
assert.equal(
  parseError,
  null,
  `GAS would truncate ${bundlePath} into invalid JavaScript: ${parseError && parseError.message}`
);
console.log(`PASS GAS-served script still parses (${served.length} chars) from ${bundlePath}`);
