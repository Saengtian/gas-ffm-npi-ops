# Work in your own worktree

Two assistants share this repository, and a `git add -A` in one session once
swept another session's half-finished `Part4_ViewsB.html` into an unrelated
commit (`e09fd00`). A worktree has its own working tree and its own index, so a
commit made in one cannot contain the other session's files:

```sh
npm run session start <task>     # ../GAS_FFM_CLONE_<task>, branch task/<task>
```

Work only inside that folder. `npm run session end <task>` removes it once the
branch is merged (`--force` discards uncommitted changes). Background and the
reasoning: `docs/parallel-sessions.md`.

Build order after a source change: `npm run build`, then `npm run preview`, then
`npm test`. The pre-commit hook refuses a `Bundle.html` that does not match the
sources staged with it, because the bundle carries a digest of what it was built
from.

Live deployment ID and the never-create-a-new-deployment rule: `docs/deployment.md`.

## Documentation

- `README.md` — what the app is, how to use each view, the glossary, and the
  repository/build layout.
- `docs/SOP.md` — role-by-role operating procedure for gates, master specs, Cpk,
  production, reports, backup and recovery.

The in-app **Help and glossary** panel links to both files on GitHub.
