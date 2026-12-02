/**
 * Points this checkout's git hooks at .githooks, so the commit guard runs
 * without anyone remembering to opt in.
 *
 * Runs from `npm install` via the `prepare` script (and from `npm run
 * hooks:install`). It is idempotent, works in a linked worktree (where the
 * setting must be scoped to that worktree rather than the shared config) and does
 * not fail an install in a directory that is not a git checkout, such as a
 * tarball or a CI export.
 *
 * The hook file is chmod +x here, so the guards work on POSIX even when the
 * committed blob lost its executable bit.
 *
 * Run by hand: npm run hooks:install
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HOOKS_PATH = '.githooks';

function git(args) {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  if (result.error) {
    return { ok: false, out: '', err: result.error.message };
  }
  return {
    ok: result.status === 0,
    out: String(result.stdout || '').trim(),
    err: String(result.stderr || '').trim()
  };
}

function fail(message) {
  console.error(`pre-commit guard: ${message}`);
  process.exit(1);
}

const inside = git(['rev-parse', '--is-inside-work-tree']);
if (!inside.ok || inside.out !== 'true') {
  console.log('pre-commit guard: not a git checkout — skipped.');
  process.exit(0);
}

const hook = join(ROOT, HOOKS_PATH, 'pre-commit');
if (!existsSync(hook)) {
  console.warn(`pre-commit guard: ${HOOKS_PATH}/pre-commit is missing — skipped.`);
  process.exit(0);
}
chmodSync(hook, 0o755);

const pushHook = join(ROOT, HOOKS_PATH, 'pre-push');
if (existsSync(pushHook)) chmodSync(pushHook, 0o755);

// A linked worktree shares the repository config with its siblings unless
// extensions.worktreeConfig is on. Enable it and scope the path to this
// worktree, so installing here cannot misdirect another checkout's hooks (and
// so `session start` can mark only its own worktree private).
const absoluteGitDir = git(['rev-parse', '--absolute-git-dir']);
const commonDir = git(['rev-parse', '--git-common-dir']);
const commonAbs = commonDir.ok ? resolve(ROOT, commonDir.out) : '';
const linked = absoluteGitDir.ok && commonAbs !== '' && absoluteGitDir.out !== commonAbs;
const worktreeConfig = git(['config', '--bool', 'extensions.worktreeConfig']).out === 'true';

if (linked && !worktreeConfig) {
  const enable = git(['config', '--local', 'extensions.worktreeConfig', 'true']);
  if (!enable.ok) {
    fail(`could not enable extensions.worktreeConfig: ${enable.err || 'git config failed'}`);
  }
}

const target = linked || worktreeConfig
  ? ['config', '--worktree', 'core.hooksPath', HOOKS_PATH]
  : ['config', '--local', 'core.hooksPath', HOOKS_PATH];
const applied = git(target);
if (!applied.ok) {
  fail(`could not set core.hooksPath: ${applied.err || 'git config failed'}`);
}

const current = git(['config', 'core.hooksPath']);
if (!current.ok || current.out !== HOOKS_PATH) {
  fail(`core.hooksPath reads "${current.out || '(unset)'}" after install`);
}

console.log(`✓ commit guard installed (core.hooksPath=${HOOKS_PATH})`);
