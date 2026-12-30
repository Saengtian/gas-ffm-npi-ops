/**
 * Fails when the committed LocalPreview.html was built from older sources.
 *
 * Bundle.html has its own byte-exact guard (test-bundle-drift.mjs), but the
 * local preview is a separate committed artifact assembled by
 * build_local_preview.py, so it can go stale on its own: editing Styles.html,
 * SheetJs.html, the bundle — or the builder itself — and regenerating nothing
 * leaves a preview that renders an older app.
 *
 * build_local_preview.py stamps the preview with a sha256 of everything it built
 * from (including its own source) and of the Holidays list it read from the live
 * sheet, so this recomputes those hashes and compares. The stamp is the
 * authoritative check; the containment assertions below it prove the sources
 * really were inlined rather than merely recorded.
 *
 * Line endings are normalised to LF on both sides: Python writes the preview with
 * CRLF on Windows while the sources are LF, and a CRLF checkout must hash the
 * same as the machine that generated the preview.
 *
 * Run: node tools/test-local-preview-drift.mjs   (also part of `npm test`)
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => readFileSync(join(ROOT, name), 'utf8').replace(/\r\n?/g, '\n');
const sha = (name) => createHash('sha256').update(read(name), 'utf8').digest('hex');

// Mirrors build_local_preview.py: the first <script> block up to the last
// </script>, which is what it inlines for SheetJS.
const scriptBody = (name) => {
  const match = read(name).match(/<script[^>]*>([\s\S]*)<\/script>/i);
  assert.ok(match, `${name} has no <script> block to inline`);
  return match[1];
};

const preview = read('LocalPreview.html');

// The recorded sources are authoritative: this catches a builder edit that the
// containment checks below cannot see.
const stamp = preview.match(/<!-- local-preview sources: ([^>]*?)-->/);
assert.ok(stamp, 'LocalPreview.html carries no source stamp; regenerate it: npm run preview');
const recorded = Object.fromEntries(stamp[1].trim().split(/\s+/).map((pair) => pair.split('=')));

for (const [key, file] of [
  ['styles', 'Styles.html'],
  ['sheetjs', 'SheetJs.html'],
  ['logo', 'Logo.html'],
  ['bundle', 'Bundle.html'],
  ['template', 'build_local_preview.py']
]) {
  assert.equal(
    recorded[key],
    sha(file),
    `LocalPreview.html is stale: it was built from an older ${file}.\n` +
      `Regenerate and commit it: npm run preview`
  );
  console.log(`PASS LocalPreview.html was built from the current ${file}`);
}

// The Holidays list lives in the preview, not in a source file: the stamp records a
// digest of the exact JSON text, so an edited list no longer matches its stamp.
const embeddedHolidays = preview.match(/window\.__FFM_PREVIEW_HOLIDAYS__ = ([^\n]*);/);
assert.ok(
  embeddedHolidays,
  'LocalPreview.html carries no Holidays list; regenerate it: npm run preview'
);
const holidaysJson = embeddedHolidays[1];
let holidaysList = null;
try {
  holidaysList = JSON.parse(holidaysJson);
} catch (error) {
  assert.fail(`LocalPreview.html embeds an unreadable Holidays list: ${error.message}`);
}
assert.ok(Array.isArray(holidaysList), 'LocalPreview.html embeds a Holidays value that is not a list');
assert.ok(
  recorded.holidays,
  'LocalPreview.html carries no Holidays digest in its stamp; regenerate it: npm run preview'
);
assert.equal(
  recorded.holidays,
  createHash('sha256').update(holidaysJson, 'utf8').digest('hex'),
  'LocalPreview.html is stale: the Holidays digest in its stamp does not match the embedded list.\n' +
    'Regenerate and commit it: npm run preview'
);
console.log(`PASS LocalPreview.html records the Holidays list (${holidaysList.length} entries) in its stamp`);

for (const [label, text] of [
  ['Bundle.html', read('Bundle.html')],
  ['Styles.html', read('Styles.html')],
  ['SheetJs.html script body', scriptBody('SheetJs.html')],
  ['Logo.html script body', scriptBody('Logo.html')]
]) {
  assert.ok(
    preview.includes(text),
    `LocalPreview.html is stale: it does not contain the current ${label}.\n` +
      `Regenerate and commit it: npm run preview`
  );
  console.log(`PASS LocalPreview.html embeds the current ${label}`);
}
