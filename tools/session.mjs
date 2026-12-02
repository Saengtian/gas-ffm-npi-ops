/**
 * One worktree per task.
 *
 * Two assistants share this checkout, and a `git add -A` in one session once
 * swept another session's half-finished Part4 into an unrelated commit. A
 * worktree has its own working tree and its own index, so that cannot happen
 * inside one; this makes starting one a single command.
 *
 * Work here rather than in the shared checkout: a commit made there can still
 * contain a file another session left uncommitted, and no commit-time check can
 * tell whose file it was.
 *
 * Usage:
 *   node tools/session.mjs start <task>     # worktree + branch task/<task>
 *   node tools/session.mjs end <task> [--force]
 *
 * Worktrees are named beside the repository, like the existing
 * GAS_FFM_CLONE_capability and GAS_FFM_CLONE_integration:
 * `<parent>/<repo>_<task>`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, rmdirSync, symlinkSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function git(args, cwd = ROOT) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.error) return { ok: false, out: '', err: result.error.message };
  return {
    ok: result.status === 0,
    out: String(result.stdout || '').trim(),
    err: String(result.stderr || '').trim()
  };
}

function node(script, cwd) {
  const result = spawnSync(process.execPath, [script], { cwd, encoding: 'utf8' });
  return { ok: result.status === 0 && !result.error };
}

function die(message) {
  console.error(`session: ${message}`);
  process.exit(1);
}

function taskName(raw) {
  const task = String(raw || '').trim();
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(task)) {
    die(`"${task}" is not a task name (lowercase letters, digits and dashes, 2-40 chars)`);
  }
  return task;
}

/** `<parent-of-repo>/<repo-name>_<task>`, beside the existing worktrees. */
function worktreePath(task) {
  const common = git(['rev-parse', '--git-common-dir']);
  if (!common.ok) die('this is not a git checkout');
  const repoRoot = dirname(resolve(ROOT, common.out));
  return join(dirname(repoRoot), `${basename(repoRoot)}_${task}`);
}

function start(raw) {
  const task = taskName(raw);
  const path = worktreePath(task);
  if (existsSync(path)) die(`${path} already exists — pick another task name`);

  const branch = `task/${task}`;
  const exists = git(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]).ok;
  const added = exists
    ? git(['worktree', 'add', path, branch])
    : git(['worktree', 'add', '-b', branch, path]);
  if (!added.ok) die(`could not create the worktree: ${added.err || 'git worktree add failed'}`);

  // A fresh worktree has no dependencies. Link this checkout's instead of
  // reinstalling from the network, which also keeps both on the same set. A
  // junction needs no administrator rights on Windows.
  let dependencies = 'node_modules linked from this checkout';
  try {
    symlinkSync(join(ROOT, 'node_modules'), join(path, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    dependencies = `node_modules not linked (${error.message}) — run npm install there`;
  }

  // Hooks are configured per worktree (extensions.worktreeConfig), so the new
  // checkout needs its own install before it has the commit guards.
  const hooks = node(join(path, 'tools', 'install-hooks.mjs'), path)
    ? 'installed'
    : 'not installed yet — run node tools/install-hooks.mjs there';

  console.log(`✓ ${path}`);
  console.log(`  branch  ${branch}`);
  console.log(`  deps    ${dependencies}`);
  console.log(`  hooks   ${hooks}`);
  console.log('');
  console.log(`  cd "${path}" and work there; its index is separate from this checkout.`);
}

function end(raw, force) {
  const task = taskName(raw);
  const path = worktreePath(task);
  if (!existsSync(path)) die(`no worktree for "${task}" at ${path}`);

  const status = git(['status', '--porcelain'], path);
  if (!force && status.ok && status.out) {
    die(`${path} has changes — commit or stash them, or pass --force to discard`);
  }

  // The linked node_modules is a junction on Windows: git will not delete
  // through it, and deleting the folder afterwards would follow the link into
  // the real dependencies. Unlink the junction itself first.
  const modules = join(path, 'node_modules');
  try {
    if (existsSync(modules) && lstatSync(modules).isSymbolicLink()) rmdirSync(modules);
  } catch (error) {
    // Removing the tree now would recurse through the link into the real
    // dependencies, so stop instead.
    die(`could not unlink ${modules} (${error.message}) — close what is using it, then retry`);
  }

  const removed = git(['worktree', 'remove', ...(force ? ['--force'] : []), path]);
  if (!removed.ok) die(`could not remove the worktree: ${removed.err || 'git worktree remove failed'}`);
  const branch = `task/${task}`;
  if (existsSync(path)) {
    console.warn(`session: ${path} still exists (a file was open) — remove it, then git branch -D ${branch}`);
    return;
  }

  // A merged branch has served its purpose; an unmerged one may hold the only
  // copy of its commits, so it is reported rather than deleted.
  console.log(
    git(['branch', '-d', branch]).ok
      ? `✓ removed ${path} and merged branch ${branch}`
      : `✓ removed ${path}; branch ${branch} not merged, kept: git branch -D ${branch}`
  );
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'start' && rest.length === 1) {
  start(rest[0]);
} else if (command === 'end' && rest.length >= 1 && rest.length <= 2) {
  end(rest[0], rest.includes('--force'));
} else {
  console.log('usage: node tools/session.mjs start <task> | end <task> [--force]');
  process.exit(command ? 1 : 0);
}
