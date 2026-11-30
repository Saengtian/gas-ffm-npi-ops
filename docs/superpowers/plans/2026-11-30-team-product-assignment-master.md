# Team & Product Assignment Master Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a derived `TeamProductMaster` Sheet tab that lists, from the authoritative store, who is on the team and which models each member owns through the roster or the Product Master.

**Architecture:** `Code.js` is the only product file that changes. A pure helper `teamAssignmentRows_(payload)` builds the tab's rows from the `teamMembers`, `products` and `projects` slices. `syncMirrorSheets_()` writes those rows with the existing `writeTable()` path, and `ensureAllTabs_()` creates the tab on setup. Workload stays client-side; no client, state, permission, save or deployment code changes.

**Tech Stack:** Google Apps Script (V8), Node `node:assert/strict` tests that load `Code.js` directly, existing `tools/build.mjs` generator.

**Spec:** `docs/superpowers/specs/2026-11-30-team-product-assignment-master-design.md`

## Global Constraints

- Tab name exactly `TeamProductMaster`; headers exactly `MemberID`, `Name`, `Role`, `ReportsTo`, `Email`, `Model`, `AssignmentSource`, `AssignmentType`, `ProgramCount`.
- `AssignmentSource` values exactly `ProductMaster`, `TeamRoster`, `External`, `None`; `AssignmentType` values exactly `PL`, `PE`, `Owned`, `External`, or blank.
- One row per (member, model, type, source); duplicates use the normalised model key from the existing `identityKey_` (`trim().toLowerCase()`).
- A member with no assignment still gets one row with `AssignmentSource = None`, blank `Model`, blank `AssignmentType` and `ProgramCount = 0`.
- `ReportsTo` displays the manager's name from the roster, falling back to the stored id.
- `ProgramCount` counts programs whose model matches the row's normalised model key.
- Workload is a non-goal: no workload column, no copy of `computeTeamWorkload` in `Code.js`.
- The tab is a derived mirror: no source-of-truth change, no sheet import, no permission-rule or save-path change.
- Mirror rows must still pass through `safeSheetRow_()`; the existing 5-minute mirror budget and `writeTable()` batching are unchanged.
- Only `Code.js`, a new `tools/test-team-product-assignment-master.mjs`, and the generated `Bundle.html` may change. Do not hand-edit `Bundle.html`; refresh it with `node tools/build.mjs`. No `Part*.html` changes.
- Do not commit unless the user asks. The working tree already contains unrelated user changes; stage nothing else.

## Review Focus

- A member with no assignments — must still appear once as `None`; pinned by Task 1 `None` row test.
- The same model assigned from both sources, with case/whitespace variants — must produce distinct typed rows but no duplicates within a type; pinned by Task 1 dedupe test.
- A roster member referenced as PL/PE but deleted from the roster — must be ignored; pinned by Task 1 ghost-owner test.
- An external product with no program (`MacMini`) — `ProgramCount` must be `0`, not a portfolio-wide count; pinned by Task 1 external test.
- Formula-injection text in a member name or model — must still be sanitised by the mirror writer; pinned by Task 2 static `safeSheetRow_` assertion.

---

### Task 1: Pure row builder for the master tab

**Files:**
- Modify: `Code.js` (add `TEAM_MASTER_TAB`, `TEAM_MASTER_HEADERS` and `teamAssignmentRows_` near `identityKey_`, around line 994)
- Test: `tools/test-team-product-assignment-master.mjs` (new)

**Interfaces:**
- Consumes: existing `identityKey_(value)` → lowercased, trimmed string (`Code.js:995`).
- Produces: `TEAM_MASTER_TAB` (string), `TEAM_MASTER_HEADERS` (array of 9 strings), `teamAssignmentRows_(payload)` → array of 9-cell row arrays. `payload` is the workspace object with optional `teamMembers`, `products`, `projects`; non-arrays are treated as empty.

- [ ] **Step 1: Write the failing behavioral test**

Create `tools/test-team-product-assignment-master.mjs`. Load the real backend the way `tools/test-production-backend-config.mjs` loads it, but return the new symbols as well:

```js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(ROOT, 'Code.js'), 'utf8');
const api = new Function(src + '\nreturn {' +
  'TEAM_MASTER_TAB: typeof TEAM_MASTER_TAB !== "undefined" ? TEAM_MASTER_TAB : null,' +
  'TEAM_MASTER_HEADERS: typeof TEAM_MASTER_HEADERS !== "undefined" ? TEAM_MASTER_HEADERS : null,' +
  'teamAssignmentRows_: typeof teamAssignmentRows_ !== "undefined" ? teamAssignmentRows_ : null' +
  '};')();

function test(name, fn) {
  try { fn(); console.log(`PASS ${name}`); }
  catch (err) { console.error(`FAIL ${name}: ${err.message}`); process.exitCode = 1; }
}
```

Add these tests (use this fixture, with `TM-01` as manager of `TM-02` and `TM-03`):

```js
const payload = {
  teamMembers: [
    { id: 'TM-01', name: 'Boss', role: 'Engineering Manager', reportsTo: '', email: '', products: [], externalProducts: [] },
    { id: 'TM-02', name: 'PL One', role: 'Program Leader', reportsTo: 'TM-01', email: 'pl@example.com', products: ['X4152', ' x4152 '], externalProducts: ['MacMini'] },
    { id: 'TM-03', name: 'PE Two', role: 'NPI Engineer', reportsTo: 'TM-01', email: '', products: [], externalProducts: [] }
  ],
  products: [
    { model: 'X4152', pl: 'TM-02', pe: 'TM-03' },
    { model: ' x4152 ', pl: 'TM-02', pe: '' },
    { model: 'X9999', pl: 'GHOST', pe: '' }
  ],
  projects: [{ id: 'P1', model: 'X4152' }, { id: 'P2', model: 'x4152' }]
};
```

Assertions:

```js
test('tab name and headers are the agreed nine columns', () => {
  assert.equal(api.TEAM_MASTER_TAB, 'TeamProductMaster');
  assert.deepEqual(api.TEAM_MASTER_HEADERS, [
    'MemberID', 'Name', 'Role', 'ReportsTo', 'Email',
    'Model', 'AssignmentSource', 'AssignmentType', 'ProgramCount'
  ]);
});

test('a member with no assignment still appears once as None', () => {
  const rows = api.teamAssignmentRows_(payload);
  assert.deepEqual(rows.find((r) => r[0] === 'TM-01'),
    ['TM-01', 'Boss', 'Engineering Manager', '', '', '', 'None', '', 0]);
});

test('external products are listed with zero programs', () => {
  const rows = api.teamAssignmentRows_(payload);
  assert.deepEqual(rows.find((r) => r[0] === 'TM-02' && r[7] === 'External'),
    ['TM-02', 'PL One', 'Program Leader', 'Boss', 'pl@example.com', 'MacMini', 'TeamRoster', 'External', 0]);
});

test('roster and Product Master rows are both emitted, with duplicate keys collapsed', () => {
  const rows = api.teamAssignmentRows_(payload);
  const owned = rows.filter((r) => r[0] === 'TM-02' && r[7] === 'Owned');
  const pl = rows.filter((r) => r[0] === 'TM-02' && r[7] === 'PL');
  assert.equal(owned.length, 1);
  assert.equal(pl.length, 1);
  assert.deepEqual(owned[0], ['TM-02', 'PL One', 'Program Leader', 'Boss', 'pl@example.com', 'X4152', 'TeamRoster', 'Owned', 2]);
  assert.deepEqual(pl[0], ['TM-02', 'PL One', 'Program Leader', 'Boss', 'pl@example.com', 'X4152', 'ProductMaster', 'PL', 2]);
});

test('a deleted member named as PL/PE is ignored', () => {
  const rows = api.teamAssignmentRows_(payload);
  assert.equal(rows.some((r) => r[0] === 'GHOST'), false);
  assert.equal(rows.some((r) => r[5] === 'X9999'), false);
});

test('missing or malformed slices produce no rows', () => {
  assert.deepEqual(api.teamAssignmentRows_({}), []);
  assert.deepEqual(api.teamAssignmentRows_({ teamMembers: [{ id: 'T', name: 'Solo' }], products: null, projects: 'bad' }),
    [['T', 'Solo', '', '', '', '', 'None', '', 0]]);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tools/test-team-product-assignment-master.mjs`
Expected: FAIL — `TEAM_MASTER_TAB` is `null`, so the first assertion fails.

- [ ] **Step 3: Implement the constants and `teamAssignmentRows_`**

In `Code.js`, add next to `identityKey_`:

```js
const TEAM_MASTER_TAB = 'TeamProductMaster';
const TEAM_MASTER_HEADERS = ['MemberID', 'Name', 'Role', 'ReportsTo', 'Email', 'Model', 'AssignmentSource', 'AssignmentType', 'ProgramCount'];
function teamAssignmentRows_(payload) { /* build rows as specified below */ }
```

Body rules: treat `teamMembers`, `products`, `projects` as empty when not arrays; build a program-count lookup keyed by `identityKey_(project.model)` and a manager-name lookup keyed by `identityKey_(member.id)`; for each member collect rows from Product Master `pl` matches (`ProductMaster`/`PL`), Product Master `pe` matches (`ProductMaster`/`PE`), `member.products` (`TeamRoster`/`Owned`) and `member.externalProducts` (`TeamRoster`/`External`); keep the first trimmed display string for a normalised model key; drop duplicates per (member id, normalised model, type, source); ignore Product Master ids not present in the roster; emit a single `None` row when a member has no assignments; sort each member's rows by `Model`, then `AssignmentType` ascending.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node tools/test-team-product-assignment-master.mjs`
Expected: all six tests PASS.

- [ ] **Step 5: Do not commit**

Leave the files uncommitted unless the user has explicitly asked for commits.

### Task 2: Wire the tab into the mirror path

**Files:**
- Modify: `Code.js` (architecture comment lines 9–18; `ensureAllTabs_` list line 294; `syncMirrorSheets_` after the `customerFeedback` block, around line 2586)
- Test: `tools/test-team-product-assignment-master.mjs`

**Interfaces:**
- Consumes: `TEAM_MASTER_TAB`, `TEAM_MASTER_HEADERS`, `teamAssignmentRows_` from Task 1; existing `writeTable(tabName, headers, dataRows)` inside `syncMirrorSheets_`.
- Produces: `TeamProductMaster` created by `ensureAllTabs_()` and rebuilt by `refreshMirrorSheets()`.

- [ ] **Step 1: Add failing wiring assertions**

Append to `tools/test-team-product-assignment-master.mjs`:

```js
test('the tab is created and rebuilt through the existing mirror path', () => {
  assert.match(src, /const TEAM_MASTER_TAB = 'TeamProductMaster'/);
  assert.match(src, /\['Projects', 'Tasks', 'ProductionRecords', 'MasterSpecs', 'CpkRecords', 'CostProjects', 'CustomerFeedback', TEAM_MASTER_TAB\]/);
  assert.match(src, /if \(Array\.isArray\(payload\.teamMembers\)\) \{\s*writeTable\(TEAM_MASTER_TAB, TEAM_MASTER_HEADERS, teamAssignmentRows_\(payload\)\);\s*\}/);
  assert.match(src, /dataRows\.map\(safeSheetRow_\)/);
  assert.match(src, /TeamProductMaster/); // architecture comment list
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node tools/test-team-product-assignment-master.mjs`
Expected: FAIL on the `ensureAllTabs_` list assertion.

- [ ] **Step 3: Implement the wiring**

In `Code.js`: add `TeamProductMaster` to the mirror-tab list in the architecture comment; append `TEAM_MASTER_TAB` to the tab array in `ensureAllTabs_()`; add to `syncMirrorSheets_()` immediately after the `customerFeedback` block:

```js
  if (Array.isArray(payload.teamMembers)) {
    writeTable(TEAM_MASTER_TAB, TEAM_MASTER_HEADERS, teamAssignmentRows_(payload));
  }
```

Make no other changes to `writeTable()`; the banner/header/data layout, `safeSheetRow_()` call, batching and budget stay exactly as they are.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node tools/test-team-product-assignment-master.mjs`
Expected: all seven tests PASS.

- [ ] **Step 5: Do not commit**

Leave the files uncommitted unless the user has explicitly asked for commits.

### Task 3: Regenerate the served bundle and run regressions

**Files:**
- Modify (generated only): `Bundle.html` via `node tools/build.mjs`
- No product source changes in this task.

**Interfaces:**
- Consumes: completed `Code.js` from Tasks 1–2.
- Produces: a bundle whose `APP_BUILD` digest includes the new `Code.js`.

- [ ] **Step 1: Run the new test and the existing backend regressions**

Run:
```bash
node tools/test-team-product-assignment-master.mjs
node tools/test-production-backend-config.mjs
node tools/test-no-save-conflict-modal.mjs
node tools/test-cpk-import-merge.mjs
```
Expected: all PASS (the new test reports seven PASS lines).

- [ ] **Step 2: Refresh the generated bundle**

Run: `node tools/build.mjs`
Expected: succeeds and updates `Bundle.html`'s `APP_BUILD` digest. Do not hand-edit `Bundle.html`.

- [ ] **Step 3: Describe the live check without performing a push**

Report to the user: after `clasp push --force` and a Sheet-menu **FFM NPI Ops → Refresh Mirror Tabs…**, a `TeamProductMaster` tab should appear with the nine headers and one row per member–model assignment. Do not push or redeploy in this task; that needs the user's go-ahead.
