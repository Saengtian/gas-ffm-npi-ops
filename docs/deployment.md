# Live deployment

One record of the published web app. Code, tooling and plans point here instead
of restating a deployment ID, so there is a single place to look after a
redeploy and a single place to change if the ID ever moves.

| | |
|---|---|
| Deployment ID | `AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA` |
| Version | `@79` (as of 2026-12-05, saved version `78`, build `d042a59`) |
| Web app URL | `https://script.google.com/a/macros/minebea.co.th/s/AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA/exec` |
| Apps Script project | `1P6bU0XMzVJUglNiq5CmfUgiIQ7qQizjYlDhmiFcKH41jAreRiB1dYMME` |

`@77` finishes the Cpk column delete: keeps the family section when every column is deleted, reconciles a delete against the server so a colleague's newer readings survive, and writes an append-only CpkColumnDeletions audit row (context, specs, count, dates). Under it, `@75` finishes the Cpk column delete: the delete announces itself through a status
live region and hands focus to the next column header, its family scope is pinned
by a fixture test, the section share line names the CTQs it cannot measure, and
the delete's outcome and share-line fragments speak in English, Thai and Japanese.
Under it, `@73` makes a Cpk matrix column deletable for good: the delete clears
one product family only, even where two families share model · phase · config ·
side, the confirmation names every spec, measured date and reading it takes (with
a CSV copy to keep), and a CTQ whose last reading went stays listed as dashes and
is counted in its section. Under it, `@66`
scopes hidden Cpk columns to the workbook that made them (with a restore-all
chip), reworks the build matrix to one column per part, and raises the Cpk focus dim
to `opacity-80` with a dark border on the selected filter card. Under it, `@65`
fixes the build matrix dialog's Details of Parts: the block relied on
`sm:col-span-3`, which the compiled Tailwind bundle never shipped, so it stayed
in one ~190 px column and its five-column grid squeezed each part field to about
30 px, clipping every vendor value. Under it, `@63` draws the cost saving Timeline
tab as a date-scaled Gantt (bars from the first recorded stage entry to the due
date, editable in place) and finishes the Thai/Japanese copy in the KPI deep dive,
the build matrix and the Cpk views, on top of `@61` (Cpk matrix column stack
Model → Stage → Config → Side, cost workstream timeline in its own tab), `@59`
(build matrix parts, KPI variant-trend fix) and the `@57` startup fix: GAS
HtmlService truncated the minified bundle at a literal `https://` in the in-app
Help links.

Pinned in:

- `Code.js:36` — `CONFIG.WEB_APP_URL`, and the header comment at `Code.js:7`.
- `tools/deploy.sh:24` — `DEPLOY_ID`.

Update this deployment in place (`clasp update-deployment --versionNumber N <id>`).
Never `clasp deploy` a second web app: a new deployment means a new URL, and both
of the pins above would go stale.

## `@HEAD`

`AKfycbwfobaGEpywTzpxuhTtgoY2mojz2K_WwwPu2dFlvoXH` is the platform-owned head
deployment. It cannot be deleted (`Read-only deployments may not be deleted.`),
it follows whatever is currently saved rather than a version, and it is not a
stable target for anything — do not pin it.

## Retired IDs

- `AKfycbyIK-nbEIlPPn1y58w2pJR3IvLIzcRfsbBH863mDNNjXE9DP_ThWnlrEHXXZXmSx28myQ`
  was the previous web app (`@5`, later `@10`). The 2026-11-30 repoint replaced
  it with the deployment above, and it has since been deleted. It is recorded
  here for history; no other file in the repository references it.
- Ten version-pinned deployments of this project (`@21`, `@22`, `@26`, `@27`,
  `@28`, `@29`, `@30`, `@31`, `@34`, `@37`) were deleted on 2026-12-02. Nothing
  in the repository referenced their URLs.

## Post-deploy smoke check

After updating the deployment, open the Web app URL and:

1. Confirm the app loads (grant the OAuth prompt once if it is shown).
2. At a phone width (~390px), tap Scope and confirm the filter controls appear.
3. Open one dialog (for example, edit a Master Specification) and confirm it fits the screen.
