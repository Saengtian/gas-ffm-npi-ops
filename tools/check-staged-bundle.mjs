/**
 * Refuses a commit whose Bundle.html does not match a build of the staged sources.
 *
 * Bundle.html is generated from Code.js + Index.html + Icons.html + Part*.html and
 * embeds a digest of exactly those files. Because the bundle is committed next to
 * its sources, a bundle built from a different source state can enter history
 * silently — that is how commit 62cfe4c shipped digest "e1b7891", which no source
 * state ever produced. tools/test-bundle-drift.mjs catches that on `npm test`, but
 * only for the working tree and only if someone runs it.
 *
 * This check runs from the pre-commit hook (.githooks/pre-commit) against the
 * INDEX, not the working tree: it materialises the staged files with
 * `git checkout-index`, builds them, and compares byte-for-byte with the
 * Bundle.html that is about to be committed (staged if present, else HEAD). A
 * staged bundle that does not match the staged sources is refused.
 *
 * Skips when the commit touches neither Bundle.html nor a bundle input.
 *
 * Run by hand: node tools/check-staged-bundle.mjs
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const PARTS = [
  'Icons',
  'Part1_Data',
  'Part2_App',
  'Part3_ViewsA',
  'Part4_ViewsB',
  'Part5_Modules',
  'Part6_Reports'
];
const BUNDLE_INPUTS = new Set([
  'Code.js',
  'Index.html',
  ...PARTS.map((name) => `${name}.html`),
  'tools/build.mjs',
  'package.json',
  'package-lock.json'
]);

function git(args, encoding = 'utf8') {
  const result = spawnSync('git', args, {
    cwd: ROOT,
    encoding,
    maxBuffer: 128 * 1024 * 1024
  });
  if (result.error) throw result.error;
  return result;
}

// --diff-filter includes renames/deletes: deleting a source changes the digest too.
const staged = git(['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMRDT'])
  .stdout.split('\0')
  .filter(Boolean);

if (!staged.some((file) => file === 'Bundle.html' || BUNDLE_INPUTS.has(file))) {
  console.log('Bundle digest guard: no bundle inputs staged — skipped.');
  process.exit(0);
}

const hasStagedBundle = git(['cat-file', '-e', ':Bundle.html']).status === 0;
const hasHeadBundle = git(['cat-file', '-e', 'HEAD:Bundle.html']).status === 0;
if (!hasStagedBundle && !hasHeadBundle) {
  console.log('Bundle digest guard: no Bundle.html to compare — skipped.');
  process.exit(0);
}

const deps = join(ROOT, 'node_modules');
if (!existsSync(join(deps, 'esbuild', 'package.json'))) {
  console.error(
    'Bundle digest guard: node_modules is missing, so the bundle cannot be verified.\n' +
      'Run `npm install` (or `bun install`), then commit again.'
  );
  process.exit(1);
}

const temp = mkdtempSync(join(tmpdir(), 'npi-bundle-guard-'));

try {
  const prefix = `${temp.replaceAll('\\', '/')}/`;
  const checkout = git(['checkout-index', '-a', '--prefix', prefix]);
  if (checkout.status !== 0) {
    throw new Error(`git checkout-index failed: ${checkout.stderr.trim()}`);
  }

  // Build the staged tree with this checkout's tooling and installed packages,
  // so the guard does not depend on whatever build.mjs happens to be staged.
  process.env.BUILD_ROOT = temp;
  process.env.BUILD_NODE_MODULES = deps;
  const { build } = await import(pathToFileURL(join(ROOT, 'tools', 'build.mjs')).href);
  const { html, digest } = await build();
  const rebuilt = Buffer.from(html, 'utf8');

  const spec = hasStagedBundle ? ':Bundle.html' : 'HEAD:Bundle.html';
  const { stdout: expected } = git(['cat-file', 'blob', spec], 'buffer');

  const firstDifference = () => {
    const shared = Math.min(expected.length, rebuilt.length);
    for (let i = 0; i < shared; i += 1) {
      if (expected[i] !== rebuilt[i]) return i;
    }
    return expected.length === rebuilt.length ? -1 : shared;
  };

  const offset = firstDifference();
  if (offset === -1) {
    console.log(`PASS Bundle.html matches the staged sources (build ${digest})`);
  } else {
    const digestOf = (buffer) =>
      (buffer.toString('utf8').match(/digest:"([^"]+)"/) || [])[1] || 'unknown';
    console.error(
      'Bundle digest guard: refusing the commit.\n' +
        `  ${spec} digest:     ${digestOf(expected)}\n` +
        `  fresh build digest: ${digest}\n` +
        `  first difference at byte ${offset}\n` +
        'Bundle.html must be rebuilt from the sources being committed.\n' +
        'Run `npm run build`, stage Bundle.html, and commit again. If sources changed,\n' +
        'also run `npm run preview` and stage LocalPreview.html.'
    );
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`Bundle digest guard: ${error.message}`);
  process.exitCode = 1;
} finally {
  rmSync(temp, { recursive: true, force: true });
}
