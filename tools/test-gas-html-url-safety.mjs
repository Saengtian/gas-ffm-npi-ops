/**
 * GAS HtmlService truncates a script at an unescaped `//` on a long line.
 *
 * The Help panel's documentation links used to compile to
 * `href:"https://github.com/..."`, which made the whole app fail at startup
 * with "SyntaxError: Invalid or unexpected token" in the deployed web app.
 * Keeping the scheme separator out of the compiled bundle is not enough if a
 * minifier folds a computed separator back into a literal URL, so the bundle
 * itself is checked as well as the source.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const appSrc = readFileSync(join(ROOT, 'Part2_App.html'), 'utf8');
const bundle = readFileSync(join(ROOT, 'Bundle.html'), 'utf8');

// GAS only starts treating `//` as a comment on the very long minified lines;
// short lines (React's own URLs) and backslash-escaped regex slashes survive.
const LONG_LINE = 65536;
const unescapedSlashesOnLongLines = () => {
  const found = [];
  bundle.split('\n').forEach((rawLine, index) => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (line.length <= LONG_LINE) return;
    for (let col = 0; col < line.length - 1; col += 1) {
      if (line[col] === '/' && line[col + 1] === '/' && line[col - 1] !== '\\') {
        found.push({
          line: index + 1,
          col: col + 1,
          excerpt: line.slice(Math.max(0, col - 30), col + 60)
        });
        break;
      }
    }
  });
  return found;
};

let checks = 0;
const check = (label, fn) => {
  fn();
  checks += 1;
  console.log(`PASS ${label}`);
};

check('source has no literal https:// in an href attribute', () => {
  assert.ok(
    !/href\s*=\s*["']https:\/\//.test(appSrc),
    'Part2_App.html must not put a literal https:// in an href attribute'
  );
});

check('source does not spell out the docs URL', () => {
  assert.ok(
    !/https:\/\/saengtian\.github\.io/.test(appSrc),
    'the docs URL must be assembled, not written literally'
  );
});

check('source builds the scheme separator through a helper', () => {
  assert.ok(
    /const\s+schemeSlashes\s*=[^;]*String\.fromCharCode\(first,\s*second\)/.test(appSrc),
    'a non-foldable helper must build the // separator'
  );
  assert.ok(
    /const\s+DOCS_PAGES_URL\s*=\s*'https:'\s*\+\s*schemeSlashes\(47,\s*47\)\s*\+\s*'saengtian\.github\.io\/gas-ffm-npi-ops\/'/.test(appSrc),
    'DOCS_PAGES_URL must call the helper and point at the GitHub Pages site'
  );
});

check('in-app doc links use the three hosted Pages paths', () => {
  for (const path of ['README.html', 'USER_GUIDE.html', 'docs/SOP.html']) {
    assert.ok(appSrc.includes(`path: '${path}'`), `DOC_LINKS is missing ${path}`);
  }
});

check('bundle has no href:"https://', () => {
  assert.ok(
    !/href:\s*["']https:\/\//.test(bundle),
    'the compiled bundle must not contain href:"https:// for GAS to serve'
  );
});

check('bundle has no literal docs URL', () => {
  assert.ok(
    !/https:\/\/saengtian\.github\.io/.test(bundle),
    'the minifier folded the computed separator back into a literal https://'
  );
});

check('bundle has no unescaped // on a long line', () => {
  const found = unescapedSlashesOnLongLines();
  assert.deepEqual(
    found,
    [],
    `GAS would truncate the bundle at ${JSON.stringify(found)}`
  );
});

console.log(`\n${checks} checks passed`);
