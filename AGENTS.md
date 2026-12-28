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

- `README.md` — Markdown source for what the app is, how to use each view, the
  glossary, and the repository/build layout.
- `USER_GUIDE.md` — Thai Markdown source for the full user reference.
- `docs/SOP.md` — Markdown source for the role-by-role operating procedure for
  gates, master specs, Cpk, production, reports, backup and recovery.
- `README.html`, `USER_GUIDE.html`, `docs/SOP.html` — rich HTML pages with
  built-in real-video VDO training chapters and a transcript fallback. Run `npm run docs` after editing any
  Markdown source. Shared assets live in `docs/assets/`.
- `DocReadme.html`, `DocUserGuide.html`, `DocSop.html` — the same rich pages for
  Apps Script, with styles, scripts and clips inlined. `tools/build-docs.mjs`
  writes them for `doGet` (`?doc=readme`, `?doc=user-guide`, `?doc=sop`).

The in-app **Help and glossary** panel and the Home documentation links open the
rich HTML pages served by the web app at `?doc=readme`, `?doc=user-guide` and
`?doc=sop`. In local preview they open the static HTML files instead.
