# Quality FACA — Customer feedback + Internal FACA

Date: 2026-12-12
Status: proposed
Release: @123

## Intent

The Customer feedback module already tracks customer-facing FACA cases (FA / FB /
Claim) with 8D milestones. Internal quality failures found inside the plant have
no home: they are written in spreadsheets and lose their analysis, owner and
Drive evidence.

Rename the module to **Quality FACA** and give it two dedicated tabs:

1. **Customer feedback** — the existing tracker, unchanged in content.
2. **Internal FACA** — a new tracker for failures found internally, with FACA ID,
   model, failure/defect, risk, failure analysis and root cause, action,
   responsibility, status, and a Google Drive link.

## Goals

- One nav entry, **Quality FACA**, opening a page with two tabs.
- Customer feedback keeps every current feature (KPI tiles, Pareto filters, 8D
  toggles, import/export, status controls) under its tab.
- Internal FACA supports add, edit, delete, search, filter, status update and CSV
  export, with records persisted like every other slice.
- Production records feed Internal FACA automatically: every saved defect mode
  registers a case, without creating duplicates for the same open failure.
- A production record also offers manual addition: each defect row in the
  expanded ledger gets "Add to Internal FACA", opening the case form pre-filled.
- Both trackers share one vocabulary: FACA, Open/Closed style statuses, Drive
  evidence.
- The nav badge counts open cases across both tabs.

## Non-goals

- No change to the customer-feedback record shape, KPI formulas, or 8D steps.
- No merge of internal cases into customer KPI / claim ceilings.
- No report redesign; the Reports view keeps reading `customerFeedback` only.
- No internal-FACA import in this release (export only); can follow later.
- No new deployment: release in place on the pinned deployment as @123.

## Approaches

1. **One page, two tabs (chosen).** `QualityFacaView` owns a tab bar and renders
   either the existing `CustomerFeedbackView` or a new `InternalFacaView`.
   One nav label, one badge, one route, smallest disruption to tests that
   reference the `feedback` view id.
2. **Two top-level nav entries.** Clearer separation, but doubles nav items,
   splits the badge, and treats two halves of one quality process as unrelated.
3. **Extend `customerFeedback` with an `internal` flag.** Avoids a second array,
   but mixes customer KPIs with internal cases and forces every existing filter
   to exclude internal rows. Rejected: high regression risk for no gain.

## Data model — `internalFaca` (new state slice)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Internal key, e.g. `IFACA-26-001` |
| `facaId` | string | Display FACA ID; auto `IFACA-YY-NNN`, editable |
| `dateOpened` | ISO date | Defaults to today |
| `model` | string | Model, family inferred like other modules |
| `failure` | string | Failure / defect description (required) |
| `severity` | enum | Critical / Major / Minor, default Major |
| `riskLevel` | enum | High / Medium / Low, default Medium |
| `riskNote` | string | Why the risk matters, optional |
| `containment` | string | Short-term containment, optional |
| `rootCause` | string | Failure analysis and root cause, multiline |
| `action` | string | Corrective / permanent action, multiline |
| `responsibility` | string | Owner name (free text, member suggestions) |
| `status` | enum | Open / In Progress / Pending Verification / Closed / Blocked |
| `dueDate` | ISO date | Target closure, optional |
| `closedDate` | ISO date | Set when status becomes Closed, optional |
| `driveLink` | URL | Google Drive evidence, https only |
| `verification` | string | Effectiveness check / remarks, optional |
| `linkedFeedbackId` | string | Optional customer-feedback case id |
| `sourceRecordIds` | string[] | Production records that produced this case |
| `station` / `phase` / `config` / `side` | string | Context copied from the source record |
| `firstSeen` / `lastSeen` | ISO date | Set from the first and latest source record |
| `recurrenceOf` | string | Set when a closed case is followed by a new occurrence |

Occurrence count and total fallout are derived from `sourceRecordIds` against the
production ledger, so editing or deleting a run can never leave stale totals.

Statuses collapse to two tones in the table: Closed = emerald, everything else =
amber/rose per state (Blocked = rose), matching the existing feedback rows.

## Production record integration

**Auto-register.** At the production write boundary (add, edit and CSV/Excel
import) each defect row with a mode and fallout or salvage quantity becomes an
Internal FACA case:

- Match an existing **open** (not Closed) case by model + normalised mode
  (trim, collapse spaces, case-insensitive).
- No match: create one case with `status: Open`, `severity: Major`,
  `riskLevel: Medium`, `dateOpened` = run date, and the source record's station,
  phase, config, side and id.
- Match: append the record id to `sourceRecordIds` if new, refresh `lastSeen`,
  and leave the analysis, owner and status untouched.
- A Closed case never absorbs a new occurrence: a fresh case is created with
  `recurrenceOf` pointing at the old one.
- Re-saving the same production record is idempotent — the record id is already
  in `sourceRecordIds`, so no duplicate appears.
- Deleting a production record does not delete its FACA case: the analysis
  outlives the run.

**Manual add from Production records.** In the expanded defect breakdown, every
row gets an "Add to Internal FACA" action. It opens `InternalFacaModal`
pre-filled with model, failure = defect mode, date, station, phase, config, side
and `sourceRecordIds` = that run. If an open case already exists for that
model + mode, the action opens that case for editing instead of creating a
duplicate, with a short note saying it is already tracked.

The KPI deep-dive defect modal gains a second action, "Log Internal FACA",
alongside the existing customer "Log FACA", since both start from the same
failure mode.

## Behaviour

- **Tabs:** `Customer feedback` (existing view) and `Internal FACA` (new), plus a
  compact summary strip on the Internal FACA tab: total, open, high risk,
  blocked, closed.
- **Internal table columns:** FACA ID, Date, Model, Failure/defect (+severity
  badge), Risk, Root cause (line-clamped), Action, Responsibility, Due date,
  Status (select), Drive link, actions.
- **Filters:** search (FACA ID, model, failure, responsibility, root cause),
  status chips, risk level, model.
- **Add/Edit modal:** all fields above; FACA ID auto-filled with the next free
  number; required: failure, model.
- **Delete:** confirmation modal showing FACA ID, model and failure.
- **Export:** CSV of the filtered rows, same helper style as customer feedback.
- **Empty state:** explicit "No internal FACA cases yet" with the Add button.

## Persistence and plumbing

- Add `internalFaca` to the workspace payload, hydrate/default state, and the
  save-conflict slice labels; default `[]` on old payloads.
- Add an `InternalFACA` sheet mirror in `Code.js` with readable columns, keeping
  the JSON state as the source of truth (same as every other slice).
- Product-family re-tagging (`productFamilyUpdate`) applies to `internalFaca`.
- Data-quality area label becomes "Quality FACA" but keeps watching
  `customerFeedback` only; internal FACA is not a KPI source in @123.
- Nav label changes to **Quality FACA** in all three languages; internal route id
  stays `feedback` so existing links, tests and deep dives keep working.
- Nav badge = open customer cases + non-Closed internal cases; cap display as
  today.

## Testing

- New guard test `tools/test-quality-faca.mjs`: nav label/tabs, field list, status
  enums, auto-ID, payload slice, mirror tab, no customer KPI contamination.
- New Node test for the registration rule: auto-create on add/import, dedup by
  model + mode while open, re-save idempotence, recurrence after Closed, and
  manual prefill from a production record.
- Update `test-mirror-warning.mjs` / `test-mirror-refresh-resilience.mjs` and the
  i18n overflow list if their fixtures enumerate slices or nav groups.
- Full suite after `npm run build`, browser check of both tabs and a production
  save that auto-registers a defect.

## Open items settled here (builder may proceed)

- One nav entry, two tabs (approach 1).
- Internal FACA is a separate dataset, not a flagged customer case.
- Status set: Open, In Progress, Pending Verification, Closed, Blocked.
- Export in @123, import deferred.
