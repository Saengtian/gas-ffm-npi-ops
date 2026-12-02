# Parallel sessions: one worktree per task

Two assistants work in this repository at the same time. On 2 December one of them
ran `git add -A` in the shared checkout and swept the other session's half-finished
`Part4_ViewsB.html` into an unrelated commit (`e09fd00`, a freeze-first-column
change). The rule that follows from it is about *where* work happens, not about
what a commit is allowed to contain.

## The rule

A worktree has its own working tree and its own index, so a commit made in one
cannot contain another session's files, whatever `git add -A` runs nearby:

```sh
npm run session start cpk-oppm   # ../GAS_FFM_CLONE_cpk-oppm, branch task/cpk-oppm
cd ../GAS_FFM_CLONE_cpk-oppm
npm test
npm run session end cpk-oppm     # after merging; --force to discard changes
```

`start` branches from `HEAD`, links this checkout's `node_modules` instead of
reinstalling — a junction on Windows, so no administrator rights — and installs
the commit hook in the new tree. `end` unlinks that junction before git removes
the tree (git will not delete through it on Windows) and deletes `task/cpk-oppm`
if it is merged; otherwise it prints the `git branch -D` line.

Worktrees are named `<parent>/<repo>_<task>`, like the existing
`GAS_FFM_CLONE_capability` and `GAS_FFM_CLONE_integration`.

## What is not guarded, and why

A commit-scope guard was built, then removed. It refused any commit in a shared
checkout whose staged paths were not declared in the commit
(`git -c ffm.commitScope="…"`), and a worktree from `start` was marked
`ffm.private` to be exempt.

It was dropped for three reasons, each of which still holds:

- **It authorized itself.** The session that ran `git add -A` was the session that
  pasted the declaration, and the refusal printed that declaration pre-filled with
  every staged path — the stray one included. It made a commit pause, not safe.
- **It fired on nearly every commit.** Every commit here carries the rebuilt
  `Bundle.html` and `LocalPreview.html` alongside its sources: the last eight
  touched three to nine files, so there was no shape it could exempt.
- **It pushed traffic to `--no-verify`**, which also disables the one check that is
  deterministic and unrelated to sessions — the bundle/source digest below.

So the protection is the worktree, and the cost of ignoring it is a rule that a
session reads in `AGENTS.md` rather than a hook error.

## The guard that remains

`tools/check-staged-bundle.mjs` (the pre-commit hook) is not about sessions. It
refuses a commit whose `Bundle.html` carries a digest of sources other than the
ones staged with it, after the `62cfe4c` incident. Build order remains
`npm run build`, then `npm run preview`, then `npm test`.
