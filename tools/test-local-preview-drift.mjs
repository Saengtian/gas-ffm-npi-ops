/**
 * Fails when the committed LocalPreview.html was built from older sources.
 *
 * Bundle.html has its own byte-exact guard (test-bundle-drift.mjs), but the
 * local preview is a separate committed artifact assembled by
 * build_local_preview.py, so it can go stale on its own: editing Styles.html or
 * the bundle and rebuilding only one of them leaves a preview that renders an
 * older app.
 *
 * Rather than reimplementing the Python template here, this checks the property
 * that staleness breaks: the preview embeds Styles.html and Bundle.html
 * verbatim, so both must appear in it. That needs no Python and catches a
 * preview built from an older bundle or stylesheet.
 *
 * Line endings are normalised on both sides because Python writes the preview
 * with CRLF on Windows while the sources are LF.
 *
 * Run: node tools/test-local-preview-drift.mjs   (also part of `npm test`)
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const lf = (name) => readFileSync(join(ROOT, name), 'utf8').replace(/\r\n/g, '\n');

const preview = lf('LocalPreview.html');

for (const source of ['Bundle.html', 'Styles.html']) {
  assert.ok(
    preview.includes(lf(source)),
    `LocalPreview.html is stale: it does not contain the current ${source}.\n` +
      `Regenerate and commit it: npm run preview`
  );
  console.log(`PASS LocalPreview.html embeds the current ${source}`);
}
