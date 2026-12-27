/**
 * Refuses a commit whose Bundle.html or LocalPreview.html was built from a
 * different source state than the one being committed.
 *
 * Bundle.html embeds `APP_BUILD.digest`, a hash of the served sources it was
 * compiled from. LocalPreview.html carries a `local-preview sources:` stamp with
 * sha256 hashes of Styles.html, SheetJs.html, Bundle.html and its own builder.
 * Either artifact can enter history stale while its sources move on — that is
 * how commit 62cfe4c shipped Bundle digest "e1b7891", which no source state ever
 * produced. tools/test-bundle-drift.mjs and tools/test-local-preview-drift.mjs
 * catch both on `npm test`, but only for the working tree and only if someone
 * runs them.
 *
 * This runs from the pre-commit hook and reads the INDEX, not the working tree:
 * each staged artifact is compared with the sources being committed, and an
 * artifact that was not staged is compared with HEAD as the version the commit
 * keeps. Both checks use hashes the builders themselves write, so this needs no
 * esbuild, no temp tree and no node_modules.
 *
 * It compares hashes, not bytes: a file hand-edited after building could keep
 * its stamp, but the source-state mismatch these guards exist for cannot pass.
 * Byte drift is what the two npm test drift checks are for.
 *
 * Skips an artifact when nothing that feeds it is staged.
 *
 * Run by hand: node tools/check-staged-bundle.mjs
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digestForSources, SERVED_FILES } from './build.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const BUNDLE_INPUTS = new Set(SERVED_FILES);
// LocalPreview.html also inlines Styles.html and the SheetJS script body, and
// its builder stamps its own source.
const PREVIEW_INPUTS = new Set([
  ...SERVED_FILES,
  'Bundle.html',
  'Styles.html',
  'SheetJs.html',
  'Logo.html',
  'build_local_preview.py'
]);

function git(args, encoding = 'utf8') {
  const result = spawnSync('git', args, { cwd: ROOT, encoding, maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw result.error;
  return result;
}

function gitBlob(spec) {
  const result = git(['cat-file', 'blob', spec], 'buffer');
  return result.status === 0 ? result.stdout.toString('utf8') : null;
}

/** The hash build_local_preview.py records: sha256 over LF-normalised text. */
function indexedSha(name) {
  const source = gitBlob(`:${name}`);
  if (source === null) throw new Error(`${name} is missing from the index`);
  return createHash('sha256').update(source.replace(/\r\n?/g, '\n'), 'utf8').digest('hex');
}

// --diff-filter includes renames and deletes: removing a source changes the hashes too.
const staged = git(['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMRDT'])
  .stdout.split('\0')
  .filter(Boolean);

const bundleRelevant = staged.some((file) => file === 'Bundle.html' || BUNDLE_INPUTS.has(file));
const previewRelevant = staged.some(
  (file) => file === 'LocalPreview.html' || PREVIEW_INPUTS.has(file)
);

if (!bundleRelevant && !previewRelevant) {
  console.log('Bundle/preview guard: no relevant inputs staged — skipped.');
  process.exit(0);
}

const failures = [];

function checkBundle() {
  const stagedBundle = gitBlob(':Bundle.html');
  const committed = stagedBundle !== null ? stagedBundle : gitBlob('HEAD:Bundle.html');
  if (committed === null) {
    console.log('Bundle guard: no Bundle.html to compare — skipped.');
    return;
  }

  const embedded = (committed.match(/digest:"([^"]+)"/) || [])[1];
  if (!embedded) {
    failures.push('Bundle.html carries no build digest.');
    return;
  }

  let digest;
  try {
    digest = digestForSources((name) => {
      const source = gitBlob(`:${name}`);
      if (source === null) throw new Error(`${name} is missing from the index`);
      return source;
    });
  } catch (error) {
    failures.push(error.message);
    return;
  }

  if (embedded === digest) {
    console.log(`PASS Bundle.html matches the staged sources (build ${digest})`);
  } else {
    failures.push(
      `Bundle.html was built from another source state: it holds ${embedded}, ` +
        `the staged sources produce ${digest}.`
    );
  }
}

function checkPreview() {
  const stagedPreview = gitBlob(':LocalPreview.html');
  const preview = stagedPreview !== null ? stagedPreview : gitBlob('HEAD:LocalPreview.html');
  if (preview === null) {
    console.log('Preview guard: no LocalPreview.html to compare — skipped.');
    return;
  }

  const stamp = preview.match(/<!-- local-preview sources: ([^>]*?)-->/);
  if (!stamp) {
    failures.push('LocalPreview.html carries no source stamp.');
    return;
  }
  const recorded = Object.fromEntries(
    stamp[1].trim().split(/\s+/).map((pair) => pair.split('='))
  );

  const sources = [
    ['styles', 'Styles.html'],
    ['sheetjs', 'SheetJs.html'],
    ['logo', 'Logo.html'],
    ['bundle', 'Bundle.html'],
    ['template', 'build_local_preview.py']
  ];

  let fresh = true;
  for (const [key, file] of sources) {
    let actual;
    try {
      actual = indexedSha(file);
    } catch (error) {
      failures.push(error.message);
      return;
    }
    if (recorded[key] !== actual) {
      fresh = false;
      failures.push(
        `LocalPreview.html is stale: recorded ${key}=${String(recorded[key] || '(none)').slice(0, 12)}… ` +
          `but the staged ${file} hashes to ${actual.slice(0, 12)}….`
      );
    }
  }
  if (fresh) console.log('PASS LocalPreview.html matches the staged sources');
}

if (bundleRelevant) checkBundle();
if (previewRelevant) checkPreview();

if (failures.length === 0) {
  process.exit(0);
}

console.error('Bundle/preview guard: refusing the commit.');
failures.forEach((failure) => console.error(`  ${failure}`));
console.error(
  'Rebuild from the sources being committed, then stage the artifacts and commit again:\n' +
    '  npm run build && npm run preview && git add Bundle.html LocalPreview.html'
);
process.exitCode = 1;
