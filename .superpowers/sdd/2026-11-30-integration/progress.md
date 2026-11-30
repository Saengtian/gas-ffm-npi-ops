# Integration Branch - SDD Progress

Goal: combine every finished feature branch plus the pending local fixes on one
branch that can be built, tested, reviewed and deployed as a single unit.

Base: `master` @ `dcd75df`.

## Merged / committed

- [x] `mirror-tab-warning` @ `1b2783b` merged as `2f34a29`
- [x] `team-product-assignment-master` @ `b3fb8b9` merged as `afcacab`
- [x] `process-capability-distribution` @ `017f890` merged as `dbb6902`
- [x] Production backend repoint to FFM Engineering Center - `1b3492a`
- [x] Pending client fixes - `56caa67`
  - silent stale-save retry, conflict dialog removed
  - Cpk import upsert key `Model x Phase x Side x Config x Spec x Date`
  - expanded RUN group header contrast
  - Master Spec modal viewport test
- [x] Rebuilt generated clients - `3dcdb11` (build `913a484`)

## Verification (integration worktree)

All 11 suites pass:

- `test-cpk-distribution-identification.mjs` 22/22
- `test-cpk-import-merge.mjs` 5/5
- `test-master-spec-import.mjs` 20/20
- `test-master-spec-modal-fit.mjs` 3/3
- `test-mirror-preview.mjs` 1/1
- `test-mirror-warning.mjs` 1/1
- `test-mirror-write-layout.mjs` 1/1
- `test-nav-group-contrast.mjs` 2/2
- `test-no-save-conflict-modal.mjs` 8/8
- `test-production-backend-config.mjs` 4/4
- `test-team-product-assignment-master.mjs` 7/7

Generated-client markers checked: no `Save conflict` copy, nav contrast classes
present, capability identification copy and `Cpk_np` present.

## Deployment (approved)

- `clasp push --force` pushed 16 files at 2026-12-01 04:45.
- `clasp create-version` created version 8.
- `clasp update-deployment` updated the existing deployment
  `AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA`
  in place to `@8` with description `FFM Engineering Center`.
- Published URL is unchanged.

### Live verification (production, signed-in browser)

- App loads with live Sheet data (`Sheet Synced · Rev #42`), no console errors.
- Nav contrast: expanded `RUN` header `rgb(255, 255, 255)`, closed groups
  `rgb(148, 163, 184)`.
- Cpk view: rollup `Cpk >= 1.33 share: 71% (72/101 valid) · skipped: 240 no
  acceptable fit`; 34 `Cpk_np` cells; skipped reasons render per cell.
- Chart on a live record: `Cpk_np 2.43 · Capable`, `Gamma · percentile fit`,
  `Raw Data · Read-only`, AD A² 6.275, no editing controls.
- No `Save conflict` copy anywhere in the served app.
- Pre-existing (not a regression): legacy specs with no `lsl` property render as
  `undefined–USL` in the matrix and `LSL undefined` in the chart. `master` had
  the same raw interpolation.

## Not done / caveats

- No push / PR: repository has no remote and `gh` is not installed.
- `mirror-tab-warning` previously reached a real Sheet; the warning-row layout is
  covered by tests but live Sheet verification is still user-owned.
