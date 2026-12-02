# Parallel sessions: one worktree per task, named paths per commit

Two assistants work in this repository at the same time. On 2 December one of them
ran `git add -A` in this checkout and swept the other session's half-finished
`Part4_ViewsB.html` into an unrelated commit (`e09fd00`, a freeze-first-column
change). Git cannot tell who staged what, so two guards cover the two ways that
happens.

## A worktree per task

A worktree has its own working tree and its own index, so files you never staged
cannot reach a commit made there, whatever `git add -A` runs nearby.

```sh
npm run session start cpk-oppm   # ../GAS_FFM_CLONE_cpk-oppm, branch task/cpk-oppm
cd ../GAS_FFM_CLONE_cpk-oppm
npm test
npm run session end cpk-oppm     # after merging; --force to discard changes
```

`start` branches from `HEAD`, links this checkout's `node_modules` (a junction on
Windows, no reinstall), installs the commit hooks in the new tree and marks it
private. `end` unlinks that junction, removes the tree and deletes
`task/cpk-oppm` if it is merged — otherwise it prints the `git branch -D` line.

## Naming the paths a commit may contain

This checkout is itself a linked worktree, so git topology cannot tell which
trees are shared; the guard treats any tree that `start` did not mark private as
shared. In a shared tree the pre-commit hook refuses a commit whose staged paths
were not named in the commit:

```sh
git -c ffm.commitScope="Part5_Modules.html,Bundle.html" commit -m "…"
git -c ffm.commitScope="docs/" commit -m "…"   # covers what is beneath it
```

When it refuses, it prints that command already filled in with the staged paths,
followed by git's saved commit message (`-F …/COMMIT_EDITMSG`), so it is a single
paste. A merge is exempt, because it stages its result rather than a choice of
paths. To stop answering, work in a tree from `start`; `git config --worktree
--unset ffm.private` shares it again. `git commit --no-verify` skips both guards
for tools that cannot pass `-c`, such as an editor's commit button.

## Why not a simpler rule

- *"Only the main worktree needs it"*: the incident happened in a linked
  worktree, in this checkout.
- *"Only trees with more than one worktree need it"*: this repository has four,
  and the guard has to work in each of them.
- *"Ask git whether the index is shared"*: git has no such concept.
- *"Ask the user interactively"*: hooks do not reliably get a terminal.
- *"Keep a declaration file until it is cleared"*: it is one more piece of state
  to forget, and it can outlive the commit it was meant for; the declaration
  lives in the commit command instead.

So the tool that creates a private tree records that fact, and the hook reads only
what the commit itself carries. The `check-commit-scope.mjs` header says the same,
because that is what someone sees first when it refuses.
