# Two sessions share this repository

A `git add -A` in one session once swept another session's half-finished
`Part4_ViewsB.html` into an unrelated commit (`e09fd00`). Two rules follow.

## Work in your own worktree

```sh
npm run session start <task>     # ../GAS_FFM_CLONE_<task>, branch task/<task>
```

Work only inside that folder — its index is separate, so another session's files
cannot be staged there. `npm run session end <task>` removes it once the branch is
merged (`--force` discards uncommitted changes).

## In a shared checkout, name the paths the commit may contain

```sh
git -c ffm.commitScope="Part5_Modules.html,Bundle.html,LocalPreview.html" commit -m "…"
```

The pre-commit hook refuses any staged path outside that list; a declared
directory (`docs/`) covers everything beneath it, and a merge is exempt. A
worktree from `session start` is marked private and never asks. The refusal prints
the same command filled in with what is staged.

Background and rationale: `docs/parallel-sessions.md`. Build order after a source
change is `npm run build`, then `npm run preview`, then `npm test`.
