/**
 * Refuses a commit that contains paths its author did not declare.
 *
 * Two assistants share this checkout, and one of them once ran `git add -A`
 * here: it swept another session's half-finished Part4 into a commit about a
 * freeze toggle. Git cannot tell who staged what, so the guard asks, and names
 * the answer in the commit itself:
 *
 *   git -c ffm.commitScope="Part5_Modules.html,Bundle.html" commit -m "…"
 *
 * Any staged path outside that declaration fails the commit; `docs/` covers the
 * paths beneath it, and a merge is exempt (it stages its result, not a choice).
 * The refusal prints the retry already filled in with what is staged.
 *
 * The guard is only required in a tree two sessions can share, and git topology
 * cannot tell which those are: almost every worktree here is linked, and one of
 * the linked ones is this shared checkout. So `node tools/session.mjs start
 * <task>` marks its worktree private (ffm.private=true in its own config) and
 * the guard skips it; a tree without the mark keeps the guard. Tools that cannot
 * pass `-c` (an editor's commit button) can use `git commit --no-verify`, which
 * skips the bundle guard too.
 *
 * Run by hand: node tools/check-commit-scope.mjs
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function git(args) {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  if (result.error) return { ok: false, out: '', err: result.error.message };
  return {
    ok: result.status === 0,
    out: String(result.stdout || ''),
    err: String(result.stderr || '').trim()
  };
}

if (git(['rev-parse', '--is-inside-work-tree']).out.trim() !== 'true') {
  console.log('commit scope: not a git checkout — skipped');
  process.exit(0);
}

if (git(['config', '--bool', '--get', 'ffm.private']).out.trim() === 'true') {
  console.log('commit scope: private worktree — skipped');
  process.exit(0);
}

/**
 * The staged paths. FFM_SCOPE_PATHS exists for tools/test-commit-scope.mjs,
 * which must not stage files in the repository it is testing.
 */
const override = process.env.FFM_SCOPE_PATHS;
const staged = (
  override !== undefined
    ? override.split(',')
    : git(['diff', '--cached', '--name-only', '--no-renames', '-z']).out.split('\u0000')
).map((value) => value.trim()).filter(Boolean);

if (staged.length === 0) {
  console.log('commit scope: nothing staged — skipped');
  process.exit(0);
}

// A merge stages its result; the author did not choose those paths one by one.
const mergeHead = resolve(ROOT, git(['rev-parse', '--git-path', 'MERGE_HEAD']).out.trim());
if (!override && existsSync(mergeHead)) {
  console.log('commit scope: merge in progress — skipped');
  process.exit(0);
}

// The declaration reaches the hook from `git -c`, which git hands to hooks.
const declared = git(['config', '--get', 'ffm.commitScope']).out
  .split(/[\n,]/)
  .map((entry) => entry.trim())
  .filter(Boolean);

// The retry, ready to paste: the paths to declare and the message git already
// saved for the commit that was just refused (when that file exists).
const editMessage = resolve(ROOT, git(['rev-parse', '--git-path', 'COMMIT_EDITMSG']).out.trim());
const retry = (paths) =>
  existsSync(editMessage)
    ? `git -c ffm.commitScope="${paths}" commit -F "${editMessage}"`
    : `git -c ffm.commitScope="${paths}" commit -m "<your message>"`;

if (declared.length === 0) {
  console.error('pre-commit guard: this commit has no declared scope.');
  console.error('');
  console.error('  Another session may share this checkout, so a commit may only contain');
  console.error('  paths its author named. Staged right now:');
  for (const path of staged) console.error(`    ${path}`);
  console.error('');
  console.error('  Name them in the commit itself — paste, if every path above is yours:');
  console.error(`    ${retry(staged.join(','))}`);
  console.error('');
  console.error('  A tree only one session works in never asks:');
  console.error('    node tools/session.mjs start <task>');
  process.exit(1);
}

const allowed = (path) =>
  declared.some((entry) => entry === path || (entry.endsWith('/') && path.startsWith(entry)));

const outside = staged.filter((path) => !allowed(path));
if (outside.length > 0) {
  console.error('pre-commit guard: this commit would contain paths outside its declared scope.');
  console.error('');
  console.error('  declared:');
  for (const path of declared) console.error(`    ${path}`);
  console.error('  also staged:');
  for (const path of outside) console.error(`    ${path}`);
  console.error('');
  console.error('  If they are not yours, drop them:');
  console.error(`    git restore --staged ${outside.join(' ')}`);
  console.error('');
  console.error('  If they are, name the whole set — paste:');
  console.error(`    ${retry([...new Set([...declared, ...staged])].join(','))}`);
  process.exit(1);
}

console.log(`commit scope: ${staged.length} staged path${staged.length === 1 ? '' : 's'} all declared`);
