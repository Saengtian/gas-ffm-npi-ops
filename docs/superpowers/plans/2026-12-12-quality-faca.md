# Quality FACA Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rename Customer feedback to **Quality FACA** and add an **Internal FACA** tab that tracks plant-found failures, auto-registers production defect modes, and persists like every other workspace slice.

**Architecture:** One `feedback` route renders a new `QualityFacaView` with two tabs. The Customer tab keeps the existing `CustomerFeedbackView` untouched; the Internal tab gets a new table, modal and CSV export. A pure rules block in `Part1_Data.html` owns ID allocation, dedup, recurrence and form normalization so Node tests can extract and exercise it. `Part2_App.html` owns `internalFaca` state, handlers, persistence and the production auto-registration hook.

**Tech Stack:** Google Apps Script HTML service, React 18 (global `React`), Tailwind classes, `clasp`, Node test scripts under `tools/`.

**Spec:** `docs/superpowers/specs/2026-12-12-quality-faca-design.md`

## Global Constraints

- The route/view id stays `feedback`; only the visible nav label changes.
- `customerFeedback` record shape, KPI formulas, 8D steps and Reports stay unchanged.
- Internal FACA never enters customer KPI/claims/reports; it is a separate slice.
- Statuses exactly: `Open`, `In Progress`, `Pending Verification`, `Closed`, `Blocked`.
- Severities exactly: `Critical`, `Major`, `Minor`. Risks exactly: `High`, `Medium`, `Low`.
- IDs use `IFACA-YY-NNN` from the record date year, three digits, never reused.
- Every user-visible string goes through `t()`/`tr()` and exists in English, Thai and Japanese.
- All dates are ISO `YYYY-MM-DD`.
- CSV cells go through `csvText` (formula-injection safe).
- Old payloads without `internalFaca` load as `[]`.
- Build order after every source change: `npm run build`, then `npm run preview`, then `npm test`.
- Stage precise paths with `git add`; never `git add -A`.
- Do not create a new deployment. Release in place on pinned `AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA` as version 123.

## Review Focus

- **Re-saving the same production record** must not create a second case: the record id is already in `sourceRecordIds`. Pinned by Task 1.
- **A Closed case followed by a new record** must create a fresh case with `recurrenceOf`, never reopen or absorb the old analysis. Pinned by Task 1.
- **An old saved payload without `internalFaca`** must hydrate to `[]` without an error. Pinned by Task 2.
- **Internal cases must not reach customer KPIs or Reports.** Pinned by Task 2 and Task 3.
- **"Add to Internal FACA" on a model + mode already open** must edit that case, not duplicate it. Pinned by Task 1 and Task 7.

---

### Task 1: Internal FACA rules, IDs and CSV

**Files:**
- Modify: `Part1_Data.html` (new marked block near `csvText`/`nextId`, around line 7954; `internalFacaCsv` uses `csvText`)
- Test: `tools/test-internal-faca-rules.mjs` (new)

**Interfaces:**
- Produces: `INTERNAL_FACA_STATUSES`, `INTERNAL_FACA_SEVERITIES`, `INTERNAL_FACA_RISKS`, `normalizeFailureMode(mode)`, `nextInternalFacaId(cases, iso)`, `findOpenInternalFaca(cases, model, mode)`, `registerInternalFacaFromRecord(cases, record) -> { cases, createdIds, updatedIds }`, `buildInternalFacaRecord(form, existing, allCases, iso)`, `internalFacaStats(items)`, `internalFacaCsv(items)`.
- Extracted by tests between markers `// >>> internal-faca-rules` and `// <<< internal-faca-rules`.

- [ ] **Step 1: Write the failing rules test**

Create `tools/test-internal-faca-rules.mjs` with the existing test style (`assert`, `check(label, fn)` counter, final summary):

```js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const part1Src = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `${name} not found`);
  const end = src.indexOf('\n}\n', start);
  assert.ok(end !== -1, `${name} has no closing brace`);
  return src.slice(start, end + 2);
}

const block = part1Src.split('// >>> internal-faca-rules')[1]?.split('// <<< internal-faca-rules')[0];
assert.ok(block, 'internal FACA rules block is missing');
const api = new Function(`
${extractFunction(part1Src, 'csvText')}
${block}
return { INTERNAL_FACA_STATUSES, INTERNAL_FACA_SEVERITIES, INTERNAL_FACA_RISKS,
  normalizeFailureMode, nextInternalFacaId, findOpenInternalFaca,
  registerInternalFacaFromRecord, buildInternalFacaRecord, internalFacaStats, internalFacaCsv };
`)();

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

const record = {
  id: 'REC-X3082-0001', model: 'X3082', phase: 'EVT', station: 'Fan Assembly',
  config: 'ME11', side: 'RHS', date: '2026-12-01',
  defectItems: [
    { id: 'd1', mode: 'Solder bridge', falloutQty: 10, salvageQty: 2 },
    { id: 'd2', mode: 'Void', falloutQty: 0, salvageQty: 0 }
  ]
};
```

Then add these checks:

```js
check('status, severity and risk vocabularies are pinned', () => {
  assert.deepEqual(api.INTERNAL_FACA_STATUSES, ['Open', 'In Progress', 'Pending Verification', 'Closed', 'Blocked']);
  assert.deepEqual(api.INTERNAL_FACA_SEVERITIES, ['Critical', 'Major', 'Minor']);
  assert.deepEqual(api.INTERNAL_FACA_RISKS, ['High', 'Medium', 'Low']);
});

check('failure modes normalize case and repeated spaces', () => {
  assert.equal(api.normalizeFailureMode('  Solder   bridge '), 'solder bridge');
});

check('IDs use the record year, three digits, and scan id and display id', () => {
  assert.equal(api.nextInternalFacaId([], '2026-12-01'), 'IFACA-26-001');
  const cases = [
    { id: 'IFACA-26-001', facaId: 'IFACA-26-001' },
    { id: 'IFACA-26-003', facaId: 'IFACA-26-009' }
  ];
  assert.equal(api.nextInternalFacaId(cases, '2026-12-05'), 'IFACA-26-010');
});

check('registration creates one case per qualifying defect and skips zero quantities', () => {
  const out = api.registerInternalFacaFromRecord([], record);
  assert.equal(out.cases.length, 1);
  assert.equal(out.createdIds.length, 1);
  const c = out.cases[0];
  assert.equal(c.model, 'X3082');
  assert.equal(c.failure, 'Solder bridge');
  assert.equal(c.status, 'Open');
  assert.equal(c.severity, 'Major');
  assert.equal(c.riskLevel, 'Medium');
  assert.deepEqual(c.sourceRecordIds, ['REC-X3082-0001']);
  assert.equal(c.dateOpened, '2026-12-01');
  assert.equal(c.firstSeen, '2026-12-01');
  assert.equal(c.lastSeen, '2026-12-01');
  assert.equal(c.station, 'Fan Assembly');
  assert.equal(c.config, 'ME11');
  assert.equal(c.side, 'RHS');
});

check('a second record appends to the open case and keeps analysis untouched', () => {
  const first = api.registerInternalFacaFromRecord([], record);
  const analysed = first.cases.map((c) => ({ ...c, rootCause: 'Flux', action: 'Fix nozzle', responsibility: 'A', status: 'In Progress' }));
  const second = { ...record, id: 'REC-X3082-0002', date: '2026-12-03' };
  const out = api.registerInternalFacaFromRecord(analysed, second);
  assert.equal(out.cases.length, 1);
  assert.deepEqual(out.cases[0].sourceRecordIds, ['REC-X3082-0001', 'REC-X3082-0002']);
  assert.equal(out.cases[0].lastSeen, '2026-12-03');
  assert.equal(out.cases[0].rootCause, 'Flux');
  assert.equal(out.cases[0].responsibility, 'A');
  assert.equal(out.cases[0].status, 'In Progress');
});

check('re-saving the same record is idempotent', () => {
  const first = api.registerInternalFacaFromRecord([], record);
  const again = api.registerInternalFacaFromRecord(first.cases, record);
  assert.equal(again.cases.length, 1);
  assert.equal(again.createdIds.length, 0);
  assert.deepEqual(again.cases[0].sourceRecordIds, ['REC-X3082-0001']);
});

check('a closed case does not absorb a new occurrence', () => {
  const first = api.registerInternalFacaFromRecord([], record);
  const closed = first.cases.map((c) => ({ ...c, status: 'Closed', closedDate: '2026-12-02' }));
  const next = { ...record, id: 'REC-X3082-0002', date: '2026-12-03' };
  const out = api.registerInternalFacaFromRecord(closed, next);
  assert.equal(out.cases.length, 2);
  const fresh = out.cases.find((c) => c.id !== closed[0].id);
  assert.equal(fresh.status, 'Open');
  assert.equal(fresh.recurrenceOf, closed[0].id);
  assert.deepEqual(fresh.sourceRecordIds, ['REC-X3082-0002']);
});

check('re-saving the source record of a closed case does not create a recurrence', () => {
  const first = api.registerInternalFacaFromRecord([], record);
  const closed = first.cases.map((c) => ({ ...c, status: 'Closed' }));
  const again = api.registerInternalFacaFromRecord(closed, record);
  assert.equal(again.cases.length, 1);
});

check('model and mode matching is case-insensitive and ignores Closed cases', () => {
  const cases = [
    { id: 'IFACA-26-001', model: 'X3082', failure: 'Solder  BRIDGE', status: 'Closed' },
    { id: 'IFACA-26-002', model: 'x3082', failure: 'solder bridge', status: 'Open' }
  ];
  assert.equal(api.findOpenInternalFaca(cases, 'X3082', 'Solder Bridge').id, 'IFACA-26-002');
  assert.equal(api.findOpenInternalFaca([cases[0]], 'X3082', 'Solder bridge'), null);
});

check('form normalization trims, defaults and sets closed date', () => {
  const clean = api.buildInternalFacaRecord(
    { model: ' x3082 ', failure: ' Solder  bridge ', status: 'Closed' },
    null, [], '2026-12-12'
  );
  assert.equal(clean.id, 'IFACA-26-001');
  assert.equal(clean.model, 'X3082');
  assert.equal(clean.failure, 'Solder  bridge');
  assert.equal(clean.status, 'Closed');
  assert.equal(clean.closedDate, '2026-12-12');
  assert.equal(clean.severity, 'Major');
  assert.equal(clean.riskLevel, 'Medium');
  assert.deepEqual(clean.sourceRecordIds, []);

  const reopened = api.buildInternalFacaRecord({ status: 'Open' }, clean, [clean], '2026-12-13');
  assert.equal(reopened.id, clean.id);
  assert.equal(reopened.closedDate, '');
});

check('stats count open (not Closed), high risk open, blocked and closed', () => {
  const stats = api.internalFacaStats([
    { status: 'Open', riskLevel: 'High' },
    { status: 'In Progress', riskLevel: 'Low' },
    { status: 'Blocked', riskLevel: 'High' },
    { status: 'Closed', riskLevel: 'High' }
  ]);
  assert.deepEqual(stats, { total: 4, open: 3, highRisk: 2, blocked: 1, closed: 1 });
});

check('CSV has the pinned header, source ids and formula-safe cells', () => {
  const cases = [{ id: 'IFACA-26-001', facaId: 'IFACA-26-001', dateOpened: '2026-12-01', model: 'X3082', failure: '=cmd', severity: 'Major', riskLevel: 'High', rootCause: 'Flux', action: 'Fix', responsibility: 'A', status: 'Open', dueDate: '', closedDate: '', verification: '', driveLink: '', sourceRecordIds: ['REC-1'] }];
  const csv = api.internalFacaCsv(cases);
  assert.ok(csv.startsWith('FACA ID,Date,Model,Failure,Severity,Risk,RootCause,Action,Responsibility,Status,DueDate,ClosedDate,Verification,DriveLink,SourceRecords'));
  assert.ok(csv.includes('REC-1'));
  assert.ok(csv.includes("'=cmd"));
});

console.log(`test-internal-faca-rules: ${passed} checks passed`);
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `node tools/test-internal-faca-rules.mjs`
Expected: FAIL with `internal FACA rules block is missing`.

- [ ] **Step 3: Implement the marked rules block in `Part1_Data.html`**

Insert immediately before `function nextId(prefix, items)` (around line 7969), wrapped in the two marker comments. Implement exactly these interfaces:

```js
const INTERNAL_FACA_STATUSES = ['Open', 'In Progress', 'Pending Verification', 'Closed', 'Blocked'];
const INTERNAL_FACA_SEVERITIES = ['Critical', 'Major', 'Minor'];
const INTERNAL_FACA_RISKS = ['High', 'Medium', 'Low'];

function normalizeFailureMode(mode) { /* trim, collapse \s+ to one space, lowercase */ }
function nextInternalFacaId(cases, iso) { /* IFACA-<yy>-, highest numeric suffix across id and facaId + 1, padStart(3,'0') */ }
function findOpenInternalFaca(cases, model, mode) { /* first case with normalized model + failure match and status !== 'Closed' */ }
function buildInternalFacaRecord(form, existing, allCases, iso) { /* pinned normalization below */ }
function internalFacaStats(items) { /* totals below */ }
function registerInternalFacaFromRecord(cases, record) { /* pinned algorithm below */ }
function internalFacaCsv(items) { /* header above, rows joined with csvText */ }
```

Pinned normalization for `buildInternalFacaRecord`:
- `id` = `existing.id` or `nextInternalFacaId(allCases, iso)`.
- `facaId` = trimmed `form.facaId` or `existing.facaId` or the same generated id.
- `model` uppercased/trimmed, `failure` trimmed, all text fields trimmed.
- enums fall back to `Open` / `Major` / `Medium` when not in their vocabulary.
- `dateOpened` = `form.dateOpened || existing.dateOpened || iso`.
- `status === 'Closed'` sets `closedDate = form.closedDate || existing.closedDate || iso`; any other status clears it.
- `sourceRecordIds` = unique array from `form.sourceRecordIds` when supplied, else existing, else `[]`.
- `firstSeen` / `lastSeen` default to the first/last source dates supplied, else `dateOpened`.
- Preserve `recurrenceOf`, `station`, `phase`, `config`, `side`, `linkedFeedbackId` from form or existing.

Pinned registration algorithm:
- Ignore records without `id` or `model`.
- For each `defectItems` row with a non-empty `mode` and `falloutQty + salvageQty > 0`:
  - If any case already lists this record id, skip (idempotence, including Closed cases).
  - Else if an open case matches model + normalized mode, append the record id when new and set `lastSeen` to the later ISO date. Never touch analysis, owner or status.
  - Else create a case with `status:'Open'`, `severity:'Major'`, `riskLevel:'Medium'`, `dateOpened:record.date`, copied `station/phase/config/side`, `sourceRecordIds:[record.id]`, `firstSeen/lastSeen:record.date`, and `recurrenceOf` = the most recent Closed match (or `''`).
- Return a new array plus `createdIds` and `updatedIds`; do not mutate the input.

- [ ] **Step 4: Run the rules test and verify it passes**

Run: `node tools/test-internal-faca-rules.mjs`
Expected: all checks pass, ending with `test-internal-faca-rules: 12 checks passed` (or the exact count of checks added).

- [ ] **Step 5: Commit**

```bash
git add Part1_Data.html tools/test-internal-faca-rules.mjs
git commit -m "feat: internal FACA rules, IDs and CSV"
```

---

### Task 2: Persist and mirror `internalFaca`

**Files:**
- Modify: `Part2_App.html` (state near line 778, payload 1020, hydrate 1105, scoped list after 2081)
- Modify: `Part1_Data.html` (`countProductUsage` 7447, `applyProductFamilyToWorkspace` 7475, `PAYLOAD_SLICE_LABELS` 8037, data-quality label 3108)
- Modify: `Code.js` (slice list 105, mirror tabs 303, writer after 2763, header comment 13)
- Test: `tools/test-quality-faca.mjs` (new, persistence checks; extended by later tasks)

**Interfaces:**
- Consumes: nothing from Task 1 at runtime, but the slice shape Task 1 produces.
- Produces: React state `internalFaca` / `setInternalFaca`, `scopedInternalFaca`, payload key `internalFaca`, Sheet mirror tab `InternalFACA`.

- [ ] **Step 1: Write the failing persistence guard test**

Create `tools/test-quality-faca.mjs`:

```js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const part1Src = read('Part1_Data.html');
const part2Src = read('Part2_App.html');
const codeSrc = read('Code.js');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}
```

Add:

```js
check('workspace payload and hydration carry internalFaca', () => {
  assert.ok(part2Src.includes('internalFaca,'), 'payload is missing internalFaca');
  assert.ok(part2Src.includes('setInternalFaca(data.internalFaca'), 'hydration does not load internalFaca');
  assert.ok(part2Src.includes('const [internalFaca, setInternalFaca]'), 'state slice is missing');
  assert.ok(part1Src.includes("internalFaca: 'Internal FACA'"), 'slice label is missing');
});

check('product-family re-tagging and usage counts include internalFaca', () => {
  const usage = part1Src.slice(part1Src.indexOf('function countProductUsage('));
  assert.ok(usage.slice(0, usage.indexOf('\n}\n')).includes("'internalFaca'"), 'usage count skips internalFaca');
  const retag = part1Src.slice(part1Src.indexOf('function applyProductFamilyToWorkspace('));
  assert.ok(retag.slice(0, retag.indexOf('\n}\n')).includes('internalFaca: productFamilyUpdate'), 'family re-tag skips internalFaca');
});

check('Code.js creates and rewrites the InternalFACA mirror tab', () => {
  assert.ok(codeSrc.includes("'internalFaca'"), 'server slice list is missing internalFaca');
  assert.ok(codeSrc.includes("'InternalFACA'"), 'mirror tab list is missing InternalFACA');
  assert.ok(codeSrc.includes("writeTable('InternalFACA'"), 'mirror writer is missing');
});

check('old payloads default internalFaca to an empty array', () => {
  assert.match(part2Src, /useState\(\(\) =>\s*\[?\]?|useState\(\[\]\)/, 'state has no array default');
  assert.ok(part2Src.includes('if (Array.isArray(data.internalFaca))'), 'hydration is not guarded');
});

console.log(`test-quality-faca: ${passed} checks passed`);
```

- [ ] **Step 2: Run it and verify it fails**

Run: `node tools/test-quality-faca.mjs`
Expected: FAIL on the first `internalFaca` assertion.

- [ ] **Step 3: Add the slice to app state, payload, hydrate and scopes**

In `Part2_App.html`:
- After the `customerFeedback` state (line 778), add `const [internalFaca, setInternalFaca] = useState([]);`.
- Add `internalFaca,` to `buildWorkspacePayload` after `customerFeedback`.
- In `hydrateFromPayload`, after the customerFeedback block, add:
  `if (Array.isArray(data.internalFaca)) setInternalFaca(data.internalFaca.map(withCanonicalModelPhase));`
- After `scopedCustomerFeedback`, add `scopedInternalFaca` using the same portfolio/family/model/phase/side filters, depending on `[internalFaca, globalPortfolio, globalFamily, globalModel, globalPhase, globalSide]`.

In `Part1_Data.html`:
- Add `'internalFaca'` to the `countProductUsage` slice array next to `'customerFeedback'`.
- Add `internalFaca: productFamilyUpdate(source.internalFaca, model, familyGroup)` to `applyProductFamilyToWorkspace`.
- Add `internalFaca: 'Internal FACA',` to `PAYLOAD_SLICE_LABELS`.
- Change only the **label** of the `feedback` entry in `DATA_QUALITY_AREAS` (line 3108) to `Quality FACA`; keep its `slice`/watch target pointed at `customerFeedback`.

In `Code.js`:
- Add `'internalFaca'` to the workspace slice list (line ~105) and `'InternalFACA'` to the tab creation list (line 303).
- After the CustomerFeedback writer (line 2763), add:

```js
if (Array.isArray(payload.internalFaca)) {
  const rows = payload.internalFaca.map(function(f) {
    return [
      f.id || '', f.facaId || '', f.dateOpened || '', f.model || '', f.failure || '',
      f.severity || '', f.riskLevel || '', f.status || '', f.responsibility || '',
      f.dueDate || '', f.closedDate || '', f.driveLink || '',
      Array.isArray(f.sourceRecordIds) ? f.sourceRecordIds.join(' | ') : ''
    ];
  });
  writeTable('InternalFACA', ['ID', 'FACA#', 'Date', 'Model', 'Failure', 'Severity', 'Risk', 'Status', 'Owner', 'DueDate', 'ClosedDate', 'DriveLink', 'SourceRecords'], rows);
}
```

- Update the header comment listing mirrored tabs to include `InternalFACA`.

- [ ] **Step 4: Run the persistence test**

Run: `node tools/test-quality-faca.mjs`
Expected: PASS, `test-quality-faca: 4 checks passed`.

- [ ] **Step 5: Build and run the full suite**

Run: `npm run build` then `npm test`
Expected: build succeeds; every test file passes.

- [ ] **Step 6: Commit**

```bash
git add Part1_Data.html Part2_App.html Code.js tools/test-quality-faca.mjs Bundle.html
git commit -m "feat: persist and mirror internal FACA workspace slice"
```

---

### Task 3: Quality FACA page shell, tabs and nav rename

**Files:**
- Modify: `Part5_Modules.html` (new `QualityFacaView` immediately before `function CustomerFeedbackView` at line 1381)
- Modify: `Part2_App.html` (nav item 4576, viewTitles 4621, switch case 5490)
- Modify: `Part1_Data.html` (i18n `nav.feedback` at 11016/12053/13090 plus the new keys near each feedback block)
- Test: `tools/test-quality-faca.mjs` (extend)

**Interfaces:**
- Consumes: `scopedCustomerFeedback`, `scopedInternalFaca`, customer handlers Task 5 will pass.
- Produces: `QualityFacaView({ customerItems, internalItems, customer handlers..., internal handlers... })`, test ids `quality-faca-tab-customer` and `quality-faca-tab-internal`.

- [ ] **Step 1: Add the failing shell/nav checks**

Extend `tools/test-quality-faca.mjs`, adding the checks **before** the final `console.log` summary line:

```js
const part5Src = read('Part5_Modules.html');
const NAV_KEYS = ['nav.feedback', 'qualityFaca.tabCustomer', 'qualityFaca.tabInternal'];
const INTERNAL_KEYS = [
  'internalFaca.subtitle', 'internalFaca.total', 'internalFaca.open', 'internalFaca.highRisk',
  'internalFaca.blocked', 'internalFaca.closed', 'internalFaca.search', 'internalFaca.allStatuses',
  'internalFaca.allRisks', 'internalFaca.allModels', 'internalFaca.log', 'internalFaca.empty',
  'internalFaca.emptyHint', 'internalFaca.colIdDate', 'internalFaca.colModel', 'internalFaca.colFailure',
  'internalFaca.colRisk', 'internalFaca.colRootCause', 'internalFaca.colAction', 'internalFaca.colOwner',
  'internalFaca.colDue', 'internalFaca.colStatus', 'internalFaca.colEvidence', 'internalFaca.edit',
  'internalFaca.delete', 'internalFaca.export', 'internalFaca.newTitle', 'internalFaca.editTitle',
  'internalFaca.fieldFacaId', 'internalFaca.fieldDate', 'internalFaca.fieldModel', 'internalFaca.fieldFailure',
  'internalFaca.fieldSeverity', 'internalFaca.fieldRisk', 'internalFaca.fieldRiskNote', 'internalFaca.fieldContainment',
  'internalFaca.fieldRootCause', 'internalFaca.fieldAction', 'internalFaca.fieldOwner', 'internalFaca.fieldStatus',
  'internalFaca.fieldDue', 'internalFaca.fieldClosed', 'internalFaca.fieldDrive', 'internalFaca.fieldVerification',
  'internalFaca.fieldLinked', 'internalFaca.fieldSource', 'internalFaca.fieldContext', 'internalFaca.deleteTitle',
  'internalFaca.deleteBody', 'internalFaca.alreadyOpen', 'internalFaca.logFromRecord', 'internalFaca.required',
  'internalFaca.driveHint', 'internalFaca.occurrences'
];

check('nav label is Quality FACA in all three languages', () => {
  assert.equal(part1Src.split("'nav.feedback': 'Quality FACA'").length - 1, 1);
  const quality = part1Src.split("'nav.feedback':").length - 1;
  assert.equal(quality, 3, 'nav.feedback must exist in en/th/ja');
  assert.ok(!part1Src.includes("'nav.feedback': 'Customer Feedback'"), 'English label was not renamed');
});

check('every new FACA key exists in English, Thai and Japanese', () => {
  for (const key of [...NAV_KEYS, ...INTERNAL_KEYS]) {
    const count = part1Src.split(`'${key}':`).length - 1;
    assert.equal(count, 3, `${key} found ${count} times, expected 3`);
  }
});

check('one feedback route renders a two-tab QualityFacaView', () => {
  assert.ok(part5Src.includes('function QualityFacaView('), 'QualityFacaView is missing');
  assert.ok(part5Src.includes('data-testid="quality-faca-tab-customer"'), 'customer tab is missing');
  assert.ok(part5Src.includes('data-testid="quality-faca-tab-internal"'), 'internal tab is missing');
  assert.ok(part5Src.includes('<CustomerFeedbackView'), 'customer view is not rendered');
  assert.ok(part2Src.includes('<QualityFacaView'), 'switch does not use QualityFacaView');
  assert.ok(part2Src.includes("id: 'feedback'"), 'feedback route id changed or disappeared');
});

check('nav badge adds non-Closed internal cases', () => {
  assert.ok(part2Src.includes('scopedInternalFaca'), 'nav does not read scopedInternalFaca');
  assert.ok(part2Src.includes("c.status !== 'Closed'"), 'internal open count is missing');
});
```

- [ ] **Step 2: Run it and verify it fails**

Run: `node tools/test-quality-faca.mjs`
Expected: FAIL on the Quality FACA label check.

- [ ] **Step 3: Add the i18n keys and rename the nav label**

In each of the three dictionaries, change `nav.feedback` to:
- English: `Quality FACA`
- Thai: `คุณภาพ FACA`
- Japanese: `品質FACA`

Add the keys below to all three dictionaries, next to the existing `feedback.*` block, with these exact English values (translate naturally for Thai and Japanese, same key set):

| Key | English |
| --- | --- |
| `qualityFaca.tabCustomer` | Customer feedback |
| `qualityFaca.tabInternal` | Internal FACA |
| `internalFaca.subtitle` | Failures found inside the plant, with analysis, owner and evidence. |
| `internalFaca.total` | Total cases |
| `internalFaca.open` | Open |
| `internalFaca.highRisk` | High risk |
| `internalFaca.blocked` | Blocked |
| `internalFaca.closed` | Closed |
| `internalFaca.search` | Search FACA ID, model, failure, owner, root cause... |
| `internalFaca.allStatuses` | All statuses |
| `internalFaca.allRisks` | All risk levels |
| `internalFaca.allModels` | All models |
| `internalFaca.log` | Log Internal FACA |
| `internalFaca.empty` | No internal FACA cases yet. |
| `internalFaca.emptyHint` | Log a case here, or add one from a production defect. |
| `internalFaca.colIdDate` | FACA ID · Date |
| `internalFaca.colModel` | Model |
| `internalFaca.colFailure` | Failure / defect |
| `internalFaca.colRisk` | Risk |
| `internalFaca.colRootCause` | Failure analysis & root cause |
| `internalFaca.colAction` | Action |
| `internalFaca.colOwner` | Responsibility |
| `internalFaca.colDue` | Due |
| `internalFaca.colStatus` | Status |
| `internalFaca.colEvidence` | Evidence |
| `internalFaca.edit` | Edit case |
| `internalFaca.delete` | Delete case |
| `internalFaca.export` | Export CSV |
| `internalFaca.newTitle` | Log Internal FACA |
| `internalFaca.editTitle` | Edit Internal FACA {id} |
| `internalFaca.fieldFacaId` | FACA ID |
| `internalFaca.fieldDate` | Date opened |
| `internalFaca.fieldModel` | Model |
| `internalFaca.fieldFailure` | Failure / defect |
| `internalFaca.fieldSeverity` | Severity |
| `internalFaca.fieldRisk` | Risk level |
| `internalFaca.fieldRiskNote` | Why this risk |
| `internalFaca.fieldContainment` | Containment |
| `internalFaca.fieldRootCause` | Failure analysis & root cause |
| `internalFaca.fieldAction` | Corrective / permanent action |
| `internalFaca.fieldOwner` | Responsibility |
| `internalFaca.fieldStatus` | Status |
| `internalFaca.fieldDue` | Due date |
| `internalFaca.fieldClosed` | Closed date |
| `internalFaca.fieldDrive` | Google Drive link |
| `internalFaca.fieldVerification` | Effectiveness check |
| `internalFaca.fieldLinked` | Linked customer case |
| `internalFaca.fieldSource` | Production records |
| `internalFaca.fieldContext` | Station · phase · config · side |
| `internalFaca.deleteTitle` | Delete internal FACA {id}? |
| `internalFaca.deleteBody` | This removes {id} ({model} — {failure}). Production records stay. |
| `internalFaca.alreadyOpen` | Already tracked as {id}; opening that case. |
| `internalFaca.logFromRecord` | Log Internal FACA |
| `internalFaca.required` | Model and failure / defect are required. |
| `internalFaca.driveHint` | Paste a Google Drive link. |
| `internalFaca.occurrences` | {count} production record(s) |

- [ ] **Step 4: Add `QualityFacaView` in `Part5_Modules.html`**

Place it immediately before `CustomerFeedbackView`. It owns the active tab and renders a header strip:

```js
function QualityFacaView({
  customerItems, internalItems,
  onOpenNew, onEdit, onDelete, onToggle8D, onUpdateStatus, onImportFile,
  onOpenNewInternal, onEditInternal, onDeleteInternal, onUpdateInternalStatus, onExportInternal
}) { /* local tab = 'customer' */ }
```

- Tab buttons are `role="tab"`, `aria-selected`, with test ids above and counts: customer `customerItems.length`, internal `internalItems.length`.
- Customer tab renders the existing `<CustomerFeedbackView ... />` with exactly today's props.
- Internal tab renders a minimal inline empty state for now: the `internalFaca.empty` and `internalFaca.emptyHint` copy plus the `internal-faca-add` button. Task 4 replaces that block with `<InternalFacaView ... />`; do not reference `InternalFacaView` before it exists.
- Styling: rounded-xl border card, `bg-white dark:bg-slate-900`, active tab sky/blue underline or pill consistent with the app.

- [ ] **Step 5: Wire the route, title and badge in `Part2_App.html`**

- Keep the nav item id `feedback`; label stays `t('nav.feedback')`.
- Badge becomes:
  `scopedCustomerFeedback.filter((c) => c.nmbStatus === 'Open' || c.customerStatus === 'Open').length + scopedInternalFaca.filter((c) => c.status !== 'Closed').length`.
- View title stays `t('nav.feedback')`.
- Replace the `case 'feedback'` render with `<QualityFacaView ... />`, passing `customerItems={scopedCustomerFeedback}` and `internalItems={scopedInternalFaca}` plus the existing customer handlers. Internal handlers are added in Task 5; pass no-op placeholders only if the build needs them, and replace them in Task 5.

- [ ] **Step 6: Run the test, build and suite**

Run: `node tools/test-quality-faca.mjs`, then `npm run build`, then `npm test`
Expected: all pass. Preview should show **Quality FACA** in the rail with both tabs; customer tab looks unchanged.

- [ ] **Step 7: Commit**

```bash
git add Part1_Data.html Part2_App.html Part5_Modules.html Bundle.html tools/test-quality-faca.mjs
git commit -m "feat: Quality FACA page with customer and internal tabs"
```

---

### Task 4: Internal FACA table, filters, summary and export

**Files:**
- Modify: `Part5_Modules.html` (new `InternalFacaView` after `QualityFacaView`)
- Modify: `Part2_App.html` (export handler near feedback handlers, around line 3763)
- Test: `tools/test-quality-faca.mjs` (extend)

**Interfaces:**
- Consumes: `INTERNAL_FACA_STATUSES`, `INTERNAL_FACA_RISKS`, `internalFacaStats`, `internalFacaCsv` from Task 1.
- Produces: `InternalFacaView({ items, onOpenNew, onEdit, onDelete, onUpdateStatus, onExport })`; `handleExportInternalFaca(rows)`; test ids `internal-faca-add`, `internal-faca-export`, `internal-faca-search`.

- [ ] **Step 1: Add the failing view/export checks**

Extend `tools/test-quality-faca.mjs`, adding the checks **before** the final `console.log` summary line:

```js
check('the internal tab has a summary strip, filters and full table', () => {
  assert.ok(part5Src.includes('function InternalFacaView('), 'InternalFacaView is missing');
  for (const id of ['internal-faca-add', 'internal-faca-export', 'internal-faca-search']) {
    assert.ok(part5Src.includes(`data-testid="${id}"`), `${id} is missing`);
  }
  for (const key of ['colIdDate', 'colFailure', 'colRootCause', 'colAction', 'colOwner', 'colDue', 'colStatus', 'colEvidence']) {
    assert.ok(part5Src.includes(`internalFaca.${key}`), `${key} header is missing`);
  }
  assert.ok(part5Src.includes('INTERNAL_FACA_STATUSES'), 'status vocabulary is not used');
});

check('export uses the pure CSV helper and the filtered rows', () => {
  assert.ok(part1Src.includes('function internalFacaCsv('), 'CSV helper is missing');
  assert.ok(part2Src.includes('const handleExportInternalFaca'), 'App export handler is missing');
  assert.ok(part2Src.includes('exportInternalFacaCsv'), 'export helper is not called');
});
```

- [ ] **Step 2: Run it and verify it fails**

Run: `node tools/test-quality-faca.mjs`
Expected: FAIL with `InternalFacaView is missing`.

- [ ] **Step 3: Add `exportInternalFacaCsv` in `Part1_Data.html`**

Next to `exportCustomerFeedbackCsv`, add:

```js
function exportInternalFacaCsv(items) {
  triggerCsvDownload('FFM_Internal_FACA_Export.csv', internalFacaCsv(items));
}
```

- [ ] **Step 4: Build `InternalFacaView` in `Part5_Modules.html`**

Structure:
- Top strip: five tiles (`total`, `open`, `highRisk`, `blocked`, `closed`) from `internalFacaStats(items)`.
- Toolbar: search input (`internal-faca-search`), status select, risk select, model select built from unique `items[].model`, export button (`internal-faca-export`), primary add button (`internal-faca-add`) labelled `internalFaca.log`.
- Filtering rule: status/risk/model equality plus search over `facaId`, `id`, `model`, `failure`, `responsibility`, `rootCause` (case-insensitive). Export passes the filtered list to `onExport`.
- Table columns exactly: `colIdDate`, `colModel`, `colFailure` (+ severity badge), `colRisk`, `colRootCause` (line-clamp 2), `colAction` (line-clamp 2), `colOwner`, `colDue`, `colStatus` (inline `<select>` over `INTERNAL_FACA_STATUSES` calling `onUpdateStatus(item.id, value)`), `colEvidence` (Drive link opens in a new tab, `rel="noreferrer"`), and actions (edit/delete icon buttons with aria labels).
- Row tone: `Closed` = emerald, `Blocked` = rose, everything else = amber.
- Empty state: `internalFaca.empty` plus `internalFaca.emptyHint` and the add button.
- Use the existing table classes (`table-freeze-first w-full text-left border-collapse text-xs`, sticky header styling) so the page matches Customer feedback.

- [ ] **Step 5: Add the export handler in `Part2_App.html`**

```js
const handleExportInternalFaca = (rows) => {
  exportInternalFacaCsv(Array.isArray(rows) ? rows : []);
  showToast(`Exported ${Array.isArray(rows) ? rows.length : 0} internal FACA case(s)`);
};
```

- [ ] **Step 6: Run the test and build**

Run: `node tools/test-quality-faca.mjs`, then `npm run build`, then `npm test`
Expected: all pass. Preview: Internal tab shows the empty state and the five tiles read zero.

- [ ] **Step 7: Commit**

```bash
git add Part1_Data.html Part2_App.html Part5_Modules.html Bundle.html tools/test-quality-faca.mjs
git commit -m "feat: internal FACA table, filters and export"
```

---

### Task 5: Internal FACA add, edit, delete and status

**Files:**
- Modify: `Part5_Modules.html` (new `InternalFacaModal` and `DeleteInternalFacaModal` near `CustomerFeedbackModal`)
- Modify: `Part2_App.html` (state near 917, handlers after feedback handlers, modal render near 5893, `QualityFacaView` props)
- Test: `tools/test-quality-faca.mjs` (extend)

**Interfaces:**
- Consumes: `buildInternalFacaRecord`, `nextInternalFacaId`, `INTERNAL_FACA_*`, `InternalFacaView`.
- Produces: modal test ids `internal-faca-form`, handlers `handleSaveInternalFaca(form, existingId)`, `handleDeleteInternalFaca(item)`, `handleUpdateInternalFacaStatus(id, status)`, `handleOpenInternalFacaNew`, `handleOpenInternalFacaPrefill(prefill)`.

- [ ] **Step 1: Add the failing CRUD checks**

Place these checks before the final `console.log` summary line in `tools/test-quality-faca.mjs`.
```js
check('internal FACA modal exposes every required field and status', () => {
  assert.ok(part5Src.includes('function InternalFacaModal('), 'InternalFacaModal is missing');
  assert.ok(part5Src.includes('function DeleteInternalFacaModal('), 'delete modal is missing');
  for (const key of ['fieldFacaId', 'fieldDate', 'fieldModel', 'fieldFailure', 'fieldSeverity',
    'fieldRisk', 'fieldRiskNote', 'fieldContainment', 'fieldRootCause', 'fieldAction',
    'fieldOwner', 'fieldStatus', 'fieldDue', 'fieldClosed', 'fieldDrive', 'fieldVerification',
    'fieldLinked', 'fieldSource']) {
    assert.ok(part5Src.includes(`internalFaca.${key}`), `${key} is missing from the form`);
  }
});

check('App owns add, edit, delete and status handlers', () => {
  for (const name of ['handleSaveInternalFaca', 'handleDeleteInternalFaca', 'handleUpdateInternalFacaStatus',
    'handleOpenInternalFacaNew', 'handleOpenInternalFacaPrefill']) {
    assert.ok(part2Src.includes(`const ${name}`), `${name} is missing`);
  }
  assert.ok(part2Src.includes('<InternalFacaModal'), 'App does not render the modal');
  assert.ok(part2Src.includes('<DeleteInternalFacaModal'), 'App does not render the delete modal');
});
```

- [ ] **Step 2: Run it and verify it fails**

Run: `node tools/test-quality-faca.mjs`
Expected: FAIL with `InternalFacaModal is missing`.

- [ ] **Step 3: Build the modal in `Part5_Modules.html`**

`InternalFacaModal({ initialItem = null, prefill = null, suggestedId = '', defaultModel, onClose, onSubmit })`:
- Local `form` seeded from `initialItem` then `prefill`, with `facaId` defaulting to `suggestedId`.
- Two-column responsive grid; textareas for root cause, action, containment, verification; selects for severity/risk/status; date inputs for opened/due/closed; URL input for Drive.
- Required: model and failure. On submit, if missing, show an inline error using `internalFaca.required` and do not call `onSubmit`.
- Show `internalFaca.fieldSource` as read-only occurrence text when `sourceRecordIds.length > 0` plus `internalFaca.fieldContext` when station/config/side exist.
- Buttons: cancel and save. `useModalA11y(onClose)`.

`DeleteInternalFacaModal({ item, onClose, onConfirm })`: confirmation copy `internalFaca.deleteTitle` / `internalFaca.deleteBody`, cancel and destructive delete.

- [ ] **Step 4: Add state and handlers in `Part2_App.html`**

State next to `newFeedbackModalOpen`:
`newInternalFacaModalOpen`, `editingInternalFaca`, `deletingInternalFaca`, `internalFacaPrefill`.

Handlers:
- `handleOpenInternalFacaNew()` clears editing/prefill and opens the modal.
- `handleOpenInternalFacaPrefill(prefill)` sets the prefill, clears editing, opens the modal.
- `handleSaveInternalFaca(form, existingId)`: find existing, call `buildInternalFacaRecord(form, existing, internalFaca, todayIso())`, replace by id or prepend, close all modal state, toast `Logged internal FACA <id>` / `Updated internal FACA <id>`.
- `handleDeleteInternalFaca(item)`: filter by id, close delete state, toast `Deleted internal FACA <id>`.
- `handleUpdateInternalFacaStatus(id, status)`: map and set status; when `status === 'Closed'` set `closedDate` to today if blank, otherwise clear `closedDate`; toast.
- `handleExportInternalFaca` from Task 4.

- [ ] **Step 5: Wire the modal, delete confirmation and view props**

- Render both modals next to `CustomerFeedbackModal` / `DeleteCustomerFeedbackModal`.
- Pass `suggestedId={nextInternalFacaId(internalFaca, todayIso())}` and `defaultModel={globalModel !== 'ALL' ? globalModel : 'X3082'}`.
- Pass to `QualityFacaView`: `onOpenNewInternal`, `onEditInternal`, `onDeleteInternal`, `onUpdateInternalStatus`, `onExportInternal`.
- In `QualityFacaView`, map those onto `InternalFacaView` as `onOpenNew`, `onEdit`, `onDelete`, `onUpdateStatus`, `onExport`.

- [ ] **Step 6: Run the tests, build and suite**

Run: `node tools/test-quality-faca.mjs`, `node tools/test-internal-faca-rules.mjs`, `npm run build`, `npm test`
Expected: all pass. Preview: add a case, edit it, change status, delete it; the five tiles update.

- [ ] **Step 7: Commit**

```bash
git add Part1_Data.html Part2_App.html Part5_Modules.html Bundle.html tools/test-quality-faca.mjs
git commit -m "feat: internal FACA add, edit, delete and status"
```

---

### Task 6: Auto-register production defects

**Files:**
- Modify: `Part2_App.html` (`handleAddProductionRecord` 2868, `handleImportProductionRecords` 2916, `handleUpdateProductionRecord` 2959)
- Test: `tools/test-quality-faca.mjs` (extend)

**Interfaces:**
- Consumes: `registerInternalFacaFromRecord` (Task 1), `setInternalFaca` (Task 2).
- Produces: `registerInternalFacaForRecords(records)` local helper called by all three write paths.

- [ ] **Step 1: Add the failing integration checks**

Place these checks before the final `console.log` summary line in `tools/test-quality-faca.mjs`.
```js
check('add, edit and import register internal FACA cases', () => {
  assert.ok(part2Src.includes('const registerInternalFacaForRecords'), 'registration helper is missing');
  const helper = part2Src.slice(part2Src.indexOf('const registerInternalFacaForRecords'));
  assert.ok(helper.includes('registerInternalFacaFromRecord(acc, rec)'), 'helper does not reduce records');
  assert.ok(part2Src.includes('registerInternalFacaForRecords([newRec])'), 'add does not register');
  assert.ok(part2Src.includes('registerInternalFacaForRecords([updatedRec])'), 'edit does not register');
  assert.ok(part2Src.includes('registerInternalFacaForRecords(plan.accepted)'), 'import does not register');
});

check('deleting a production record leaves its FACA case alone', () => {
  const start = part2Src.indexOf('const handleDeleteProductionRecord');
  const end = part2Src.indexOf('\n  };', start);
  assert.ok(start !== -1 && end !== -1, 'delete handler not found');
  assert.ok(!part2Src.slice(start, end).includes('InternalFaca'), 'delete touches internal FACA');
});
```

- [ ] **Step 2: Run it and verify it fails**

Run: `node tools/test-quality-faca.mjs`
Expected: FAIL with `registration helper is missing`.

- [ ] **Step 3: Add the helper and call it at the three write boundaries**

In `Part2_App.html`, after `scopedInternalFaca`:

```js
const registerInternalFacaForRecords = (records) => {
  setInternalFaca((prev) =>
    (Array.isArray(records) ? records : []).reduce(
      (acc, rec) => registerInternalFacaFromRecord(acc, rec).cases,
      prev
    )
  );
};
```

- In `handleAddProductionRecord`, after `setProductionRecords(...)`, call `registerInternalFacaForRecords([newRec]);`.
- In `handleUpdateProductionRecord`, after `setProductionRecords(...)`, call `registerInternalFacaForRecords([updatedRec]);`.
- In `handleImportProductionRecords`, after `setProductionRecords(...)`, call `registerInternalFacaForRecords(plan.accepted);`.
- Do not change `handleDeleteProductionRecord`.

- [ ] **Step 4: Run the test, build and suite**

Run: `node tools/test-quality-faca.mjs`, `npm run build`, `npm test`
Expected: all pass. Preview: save a production defect mode, then open Internal FACA; one case exists. Save another record with the same model + mode; the case shows two source records, not two cases.

- [ ] **Step 5: Commit**

```bash
git add Part2_App.html Bundle.html tools/test-quality-faca.mjs
git commit -m "feat: auto-register production defects in internal FACA"
```

---

### Task 7: Manual add from Production records and KPI deep dive

**Files:**
- Modify: `Part3_ViewsA.html` (`ProductionRecordsView` 4967, defect table 5304-5365, `OverviewView` 86-108 and 706)
- Modify: `Part5_Modules.html` (`FacaDefectModal` 2150, `KpiDeepDiveSection` 4684-4698, render 4995-5011)
- Modify: `Part2_App.html` (new handler near `handleOpenFeedbackPrefill`, production view 5502, overview view 5379)
- Test: `tools/test-quality-faca.mjs` (extend)

**Interfaces:**
- Consumes: `findOpenInternalFaca` (Task 1), `InternalFacaModal` / prefill state (Task 5).
- Produces: `handleLogInternalFacaFromRecord(record, defect)`, `handleLogInternalFacaFromDefect({ model, failure })`, prop `onLogInternalFaca` through `OverviewView` → `KpiDeepDiveSection` → `FacaDefectModal`, and `ProductionRecordsView`.

- [ ] **Step 1: Add the failing manual-action checks**

Place these checks before the final `console.log` summary line in `tools/test-quality-faca.mjs`.
```js
const part3Src = read('Part3_ViewsA.html');
check('the production defect table offers Add to Internal FACA', () => {
  const view = part3Src.slice(part3Src.indexOf('function ProductionRecordsView('));
  assert.ok(view.includes('onLogInternalFaca'), 'ProductionRecordsView prop is missing');
  assert.ok(view.includes('production-log-internal-faca'), 'row action test id is missing');
  assert.ok(view.includes('onLogInternalFaca(r, d)'), 'row action is not wired');
});

check('KPI deep dive threads a second FACA action', () => {
  assert.ok(part5Src.includes('onLogInternalFaca'), 'Part5 does not accept the internal callback');
  assert.ok(part3Src.includes('onLogInternalFaca={onLogInternalFaca}'), 'Overview does not pass it down');
  assert.ok(part2Src.includes('onLogInternalFaca={handleLogInternalFacaFromDefect}'), 'App does not pass the KPI handler');
});

check('manual add reuses an open case instead of duplicating', () => {
  assert.ok(part2Src.includes('findOpenInternalFaca(internalFaca'), 'manual add does not dedup');
  assert.ok(part2Src.includes('handleLogInternalFacaFromRecord'), 'record handler is missing');
  assert.ok(part2Src.includes('setInternalFacaPrefill'), 'prefill is never opened');
});
```

- [ ] **Step 2: Run it and verify it fails**

Run: `node tools/test-quality-faca.mjs`
Expected: FAIL with `ProductionRecordsView prop is missing`.

- [ ] **Step 3: Add the two handlers in `Part2_App.html`**

```js
const openInternalFacaForFailure = (seed) => {
  const existing = findOpenInternalFaca(internalFaca, seed.model, seed.failure);
  if (existing) {
    setEditingInternalFaca(existing);
    setInternalFacaPrefill(null);
    showToast(t('internalFaca.alreadyOpen', { id: existing.facaId || existing.id }));
  } else {
    setEditingInternalFaca(null);
    setInternalFacaPrefill(seed);
  }
  setNewInternalFacaModalOpen(true);
};

const handleLogInternalFacaFromRecord = (record, defect) =>
  openInternalFacaForFailure({
    model: record.model,
    failure: defect.mode,
    dateOpened: record.date || todayIso(),
    station: record.station,
    phase: record.phase,
    config: record.config,
    side: record.side,
    sourceRecordIds: [record.id],
    firstSeen: record.date || todayIso(),
    lastSeen: record.date || todayIso()
  });

const handleLogInternalFacaFromDefect = ({ model, failure }) =>
  openInternalFacaForFailure({
    model,
    failure,
    dateOpened: todayIso(),
    sourceRecordIds: [],
    firstSeen: todayIso(),
    lastSeen: todayIso()
  });
```

Use the component's `t` function for the toast; if `t` is not in scope at that point, import/alias the same translator already used by the production handlers.

- [ ] **Step 4: Add the row action in `Part3_ViewsA.html`**

- Add `onLogInternalFaca` to the `ProductionRecordsView` destructured props.
- In the defect table, add a fifth header (empty label) and a fifth cell per row with a small button:

```jsx
<button
  type="button"
  data-testid={`production-log-internal-faca-${r.id}-${d.id}`}
  onClick={() => onLogInternalFaca(r, d)}
  title={tr('internalFaca.logFromRecord')}
  className="px-2 py-1 rounded text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950"
>
  + FACA
</button>
```

- Pass `onLogInternalFaca={handleLogInternalFacaFromRecord}` on the production case render in `Part2_App.html`.

- [ ] **Step 5: Add the KPI deep-dive action**

- `FacaDefectModal`: add `onLogInternalFaca = null` and `canLogInternal = Boolean(onLogInternalFaca)`. Add a second action per row that calls `onLogInternalFaca({ model: row.model, failure: defectLabel })` then `onClose()`.
- `KpiDeepDiveSection`: accept `onLogInternalFaca = () => {}` and pass it to `FacaDefectModal`.
- `OverviewView` in `Part3_ViewsA.html`: accept and forward it to `KpiDeepDiveSection`.
- `Part2_App.html` overview render: pass `onLogInternalFaca={handleLogInternalFacaFromDefect}`.
- Part5's production `KpiDeepDiveSection` call (around line 5078) also passes `onLogInternalFaca` from `ProductionRecordsView`. Use `handleLogInternalFacaFromDefect` for that path as well (no single record context).

- [ ] **Step 6: Run tests, build and suite**

Run: `node tools/test-quality-faca.mjs`, `node tools/test-internal-faca-rules.mjs`, `node tools/test-faca-defect-modal.mjs`, `npm run build`, `npm test`
Expected: all pass. Preview: expand a production run, click `+ FACA`, confirm the form is prefilled; click it again, confirm the existing open case opens instead of a duplicate.

- [ ] **Step 7: Commit**

```bash
git add Part2_App.html Part3_ViewsA.html Part5_Modules.html Bundle.html tools/test-quality-faca.mjs
git commit -m "feat: log internal FACA from production and KPI deep dive"
```

---

### Task 8: Documentation and end-to-end verification

**Files:**
- Modify: `README.md`
- Modify: `docs/SOP.md`
- Test: none new; run everything.

- [ ] **Step 1: Document the module**

README: under the views section, replace the Customer feedback description with **Quality FACA** and describe:
- Customer feedback tab: unchanged customer cases, 8D and claims.
- Internal FACA tab: fields, statuses, search/filters, CSV export, Drive evidence.
- Production records auto-register defect modes, dedup while open, recurrence after Closed, and manual `+ FACA` from a defect row.
- Nav badge counts open customer cases plus non-Closed internal cases.

SOP: add a Quality FACA procedure:
- Production save auto-creates a case for each new defect mode.
- Owner reviews open cases, fills containment, root cause, action, responsibility, due date and Drive evidence.
- Status moves Open → In Progress → Pending Verification → Closed; Closed requires a verification note.
- Blocked is used when the action cannot proceed; it stays in the badge.
- Internal cases are not counted in customer claim ceilings or customer KPIs.

- [ ] **Step 2: Rebuild and run the full suite**

Run: `npm run build`, then `npm run preview`, then `npm test`
Expected: all test files pass; preview serves.

- [ ] **Step 3: Browser verification checklist**

In the preview:
1. Rail shows **Quality FACA**; header title matches.
2. Customer tab renders the existing KPI strip and table unchanged.
3. Internal tab shows five tiles, search, filters, export and empty state.
4. Add a case: auto ID `IFACA-26-001`, required-field error when model/failure blank.
5. Edit it; change status to Closed (closed date appears) and back to Open (closed date clears).
6. Export CSV; confirm the file name and header.
7. Save a production record with a defect; Internal tab shows the case with the run as a source.
8. Save another run with the same model + mode; still one case, two source records.
9. Click `+ FACA` on that defect row; the existing case opens.
10. Reports and Overview customer KPI tiles are unchanged by internal cases.

- [ ] **Step 4: Commit docs**

```bash
git add README.md docs/SOP.md docs/superpowers/specs/2026-12-12-quality-faca-design.md docs/superpowers/plans/2026-12-12-quality-faca.md Bundle.html
git commit -m "docs: Quality FACA and internal FACA procedure"
```

---

### Task 9: Release @123 in place

**Files:**
- Modify: `docs/deployment.md`
- No source changes after the final build.

- [ ] **Step 1: Commit the branch and merge from the main checkout**

Finish every commit in the worktree, then move the session to `D:\@DEV Projects\GAS_FFM_CLONE` (the worktree cannot check out `integration` because the main checkout already has it). From the main checkout:

```bash
git status --short
git merge --no-ff task/quality-faca -m "merge: Quality FACA (@123)"
git push origin integration
```

`git status` must show only the known untracked noise (`FFM Data/` and the two `docs/superpowers/specs/2026-12-11-*.md` files). Never stage those.

- [ ] **Step 2: Confirm the bundle matches the merged sources**

From the main checkout: `npm run build` then `npm run preview` then `npm test`
Expected: all pass; `git status` shows no source changes.

- [ ] **Step 3: Deploy in place as 123**

```bash
clasp push -f
clasp version "Build 123: Quality FACA — internal FACA tracker"
clasp update-deployment --versionNumber 123 AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA
clasp deployments
```

Expected: only the platform-owned `@HEAD` deployment and the pinned deployment at version 123. Never create a new deployment.

- [ ] **Step 4: Record the deployment**

Update `docs/deployment.md`:
- Version row to `@123` with today's date and the build digest printed by `npm run build`.
- A new paragraph above the @122 paragraph covering: Quality FACA rename, two tabs, Internal FACA fields/statuses, auto-registration/dedup/recurrence, manual add from production and KPI deep dive, mirror tab `InternalFACA`, and the two new tests.

Commit and push:

```bash
git add docs/deployment.md
git commit -m "docs: record live deployment @123"
git push origin integration
```

- [ ] **Step 5: Retire the worktree**

From the main checkout: `npm run session end quality-faca`.
Expected: worktree and branch removed.

---

## Self-Review

- Spec coverage: Goals 1-6 → Tasks 3-7; data model → Task 1; persistence → Task 2; production auto/manual → Tasks 6-7; testing → Tasks 1-7; release → Task 9.
- Type consistency: `registerInternalFacaFromRecord` returns `{ cases, createdIds, updatedIds }` and every call site uses `.cases`; `nextInternalFacaId(cases, iso)` is used by both the builder and the modal suggestion; `InternalFacaView` props match `QualityFacaView` and Part2 wiring.
- Review Focus mapping: idempotence and recurrence → Task 1; old payload default → Task 2; KPI isolation → Tasks 2-3; manual dedup → Tasks 1 and 7.
