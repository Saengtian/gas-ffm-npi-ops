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

## Not done / caveats

- No push and no deploy: repository has no remote, `gh` is not installed, and the
  user has not approved a deployment.
- Deployment, when approved, must use the existing web-app URL in `Code.js`
  (`AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA`)
  updated in place, not a new deployment.
- `mirror-tab-warning` previously reached a real Sheet; the warning-row layout is
  covered by tests but live Sheet verification is still user-owned.
