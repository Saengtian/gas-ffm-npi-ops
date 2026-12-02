/**
 * Checks the commit-scope guard itself: the pre-commit refusal that keeps one
 * session's staged paths out of another session's commit.
 *
 * The guard is driven with FFM_SCOPE_PATHS (the staged set) and git's
 * GIT_CONFIG_COUNT/KEY/VALUE entries (how `-c` and --worktree reach a child
 * git), so this test never stages anything in the repository it is testing.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function run(staged, extra = {}) {
  const result = spawnSync(process.execPath, [join(ROOT, 'tools', 'check-commit-scope.mjs')], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, FFM_SCOPE_PATHS: staged.join(','), ...extra }
  });
  return { status: result.status, output: `${result.stdout || ''}${result.stderr || ''}` };
}

const declaring = (paths) => ({
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'ffm.commitScope',
  GIT_CONFIG_VALUE_0: paths
});
const privateTree = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'ffm.private', GIT_CONFIG_VALUE_0: 'true' };

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

test('an empty index commits without a declaration', () => {
  const result = run([]);
  assert.equal(result.status, 0);
  assert.match(result.output, /nothing staged/);
});

test('a staged path with no declaration is refused with a pasteable retry', () => {
  const result = run(['Part5_Modules.html']);
  assert.equal(result.status, 1);
  assert.match(result.output, /no declared scope/);
  assert.match(result.output, /git -c ffm\.commitScope="Part5_Modules\.html" commit/);
});

test('every staged path declared commits', () => {
  const result = run(['Part5_Modules.html', 'Bundle.html'], declaring('Part5_Modules.html,Bundle.html'));
  assert.equal(result.status, 0);
  assert.match(result.output, /2 staged paths all declared/);
});

test('a declared directory covers what is beneath it', () => {
  assert.equal(run(['docs/note.md', 'docs/deep/file.md'], declaring('docs/')).status, 0);
});

test('a staged path outside the declaration is refused and named', () => {
  const result = run(['Part5_Modules.html', 'Part4_ViewsB.html'], declaring('Part5_Modules.html'));
  assert.equal(result.status, 1);
  assert.match(result.output, /outside its declared scope/);
  assert.match(result.output, /also staged:\n\s+Part4_ViewsB\.html/);
  assert.match(result.output, /git -c ffm\.commitScope="Part5_Modules\.html,Part4_ViewsB\.html" commit/);
});

test('a prefix that is not a directory does not cover a neighbour', () => {
  assert.equal(run(['Part5_Modules.html.bak'], declaring('Part5_Modules.html')).status, 1);
});

test('a worktree marked private by session start needs no declaration', () => {
  const result = run(['Part5_Modules.html'], privateTree);
  assert.equal(result.status, 0);
  assert.match(result.output, /private worktree/);
});
