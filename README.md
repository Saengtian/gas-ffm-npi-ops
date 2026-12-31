# FFM NPI Ops

A single live command center for FDB fan-assembly NPI programs at NMB-Minebea
Thai Ltd. Programs, tasks, production records, the nine gates, cost-saving
items, customer feedback and period reports share one state, so a change in one
view is visible in the others.

The app is a Google Apps Script web app (restricted to `@minebea.co.th`), backed
by a Google Sheet whose `_FFM_STATE_STORE` holds the authoritative state. The
`Projects`, `Tasks`, `ProductionRecords`, `MasterSpecs`, `CpkRecords`,
`CostProjects`, `CustomerFeedback` and `InternalFACA` tabs are derived "mirror" reports, not the
source of truth.

- Rich HTML with VDO training: [`README.html`](README.html) · [`USER_GUIDE.html`](USER_GUIDE.html) · [`docs/SOP.html`](docs/SOP.html)
- Thai reference guide: [`USER_GUIDE.md`](USER_GUIDE.md)
- Step-by-step procedures: [`docs/SOP.md`](docs/SOP.md)
- Live deployment record: [`docs/deployment.md`](docs/deployment.md)

## Contents

- [Using the app](#using-the-app)
- [Views](#views)
- [Common workflows](#common-workflows)
- [Glossary](#glossary)
- [App structure](#app-structure)
- [Local development](#local-development)
- [Testing](#testing)
- [Deploying](#deploying)
- [Working in parallel](#working-in-parallel)

## Using the app

### Sign in

1. Open the Web app URL.
2. Sign in with your Google Workspace account **@minebea.co.th** and grant the
   requested permissions (Sheets, Drive, Gmail).
3. If you see **"Sign-in required"**, Google did not pass your email — usually an
   account outside the Minebea domain. Sign in again and press **"Reload FFM NPI
   Ops"**.
4. If the app cannot open the spreadsheet, ask the owner to share the FFM NPI Ops
   sheet with you as **Editor**, then reload.

Your Google session email is stamped on every save and every gate signature. The
app never lets you type a name in place of your identity, and never uses the
deployer's identity for you.

### Global scope bar

The scope bar filters nearly every view. Set it before reading any number:

- **Portfolio** — All / NPI / MP
- **Family**, **Model**, **Phase**, **Side**, **Process**
- **Period** (from–to) and quick presets (TODAY, WTD, MTD, YTD, FY YTD, …)
- **Reset** — clears the global filters

The bar always stays as one line. At any width, the controls that do not fit
move into the **More...** menu next to the visible filters.

### Saving, history and backup

- **Autosave** writes about 2.5 seconds after you stop typing and flushes when the
  tab is hidden or closed.
- Every save carries a **revision**. If someone saved first, the save is
  refused with a message naming the newer revision, so it never overwrites the
  other user's change. The refused edits stay as one draft in this browser and
  come back on screen after a reload, with the old revision still in place so
  the next save is refused again. A banner shows when the draft was kept and
  has **Discard draft and reload latest data**; **Reload latest data** also
  drops the draft. Apply your edits again, then save. A successful save clears
  the draft.
- **State history** keeps five prior revisions; restoring writes a new revision
  and keeps the old ones.
- **Backup / Copy / Restore** (sidebar) downloads or copies a JSON snapshot, or
  restores one. A snapshot is written to Drive before every restore.
- **Daily backup** runs at 01:30 into the Drive folder *FFM NPI Ops State
  Backups* (30 daily files plus 10 pre-restore snapshots).
- **Mirror tabs** rebuild only on an explicit save or refresh, never on the
  debounced autosave; the sheet menu shows the mirror revision and refresh time.

### Help and glossary

The header's help button opens **Get to a gate decision** — a four-step summary
(Scope → Decide → Sign → Lock) and a short glossary. This README and
[`docs/SOP.md`](docs/SOP.md) are the longer form.

## Views

The sidebar has 16 entries, all of them pages — `Program Setup & Products` included (its products render as cards).

| View | What it is for |
|---|---|
| **Program Overview** | KPI tiles (FPY, Final Yield, Line Efficiency, Customer Claims, Annual Cost Saving, Shipment to MIH), build progress, recent production, active gate tasks. |
| **Build Plan & Status** | Program cards and the Multi-Vendor Split Build Matrix (Config × Side). |
| **Program Setup & Products** | Initialize a program and maintain the Product Master. |
| **Build Timeline** | Milestone Gantt; drag bars to reschedule, click a bar to open the gate dossier. |
| **Tasks & AIL** | Two tabs: **AIL** — the task list/Kanban and the Action Item List; and **My Actions** — every owed signature, blocked gate, late task, stale case and data gap, ranked by urgency (check it first each day; the nav badge shows the urgent count, and the header notification bell has a My Actions shortcut). |
| **Gate Sign-Off** | The nine gates: exit criteria, linked tasks, cross-functional signatures, Drive evidence, audit trail. |
| **Sign-off Ledger** | Read-only `SignOffLog` with state reconciliation and CSV export. |
| **Cpk & Master Specs** | Station × Variable capability matrix and the Master Specifications repository. |
| **Projects & Cost Saving** | VA/VE, yield and headcount initiatives; import, export and sheet sync. |
| **Quality FACA** | Two tabs: **Customer feedback** (FA / FB / Claim cases, 8D progress) and **Internal FACA** (in-plant failures with analysis, owner, risk, status and Drive evidence). Production defect modes auto-register in Internal FACA, and a manual `+ FACA` action is available on production defect rows and in the KPI deep dive. The nav badge counts open customer cases plus non-Closed internal cases. |
| **Production Records** | Yield, UPH and efficiency records with defect and downtime detail. |
| **Data Quality** | Blockers, inconsistencies, gaps and stale sources, with links to fix at the source. |
| **MIH Risk & Capacity** | Predicted slip per MIH line and owner load. |
| **Team & Workload** | Roster, product assignment and open workload. |
| **Reports & Snapshots** | Executive KPI report over a date range, with HTML export. |
| **Settings** | System info, scope defaults, gate approval matrix, maintenance, theme. |

## Common workflows

**Every morning (all roles):** open **Tasks & AIL** → **My Actions** tab (or
the header notification bell's My Actions button), pick your owner, clear
*Owed signature*, *Blocked gate* and *Overdue task* first.

**NPI engineer:** Program Setup & Products → Build Plan & Status (add Config/Side) →
Tasks & AIL → Build Timeline → Gate Sign-Off (attach Drive evidence, collect
signatures) → check Sign-off Ledger.

**Approver:** Tasks & AIL → *My Actions* tab → *Owed signature* → Gate Sign-Off → tick exit criteria →
record your decision (Approved / Conditional / Rejected) → check Sign-off Ledger.

**Manager:** Program Overview → Reports & Snapshots (FY YTD) → Quality FACA
and Projects & Cost Saving.

## Glossary

| Term | Meaning |
|---|---|
| Program | One NPI program (model + phase + config/side). |
| Gate | One of the nine approval stages G1–G9. |
| G1–G9 | Preparing, BBR, BRR, MBO & OK2B, Main Build, Final Insp., Shipment, FATP MIH, PBR. |
| Config / Side | Build variant and fan side (LHS / RHS). |
| AIL | Action Item List — corrective actions with an owner and due date. |
| BBR / BRR | Build / Batch Release Record — evidence the build step is closed. |
| MBO & OK2B | Management-by-objective goals and the OK-to-build release. |
| PBR | Production Build Release — the gate that authorizes the build. |
| FACA / 8D | Failure-analysis closeout and its eight-discipline problem-solving record. |
| ME13 / Dep. | ME13 is a station code; Dep. is a dependency on another gate. |
| CTQ | Critical-to-quality parameter. |
| Cpk | Process capability index against a master specification. |
| LSL / Nominal / USL | Lower spec limit, nominal target, upper spec limit. |
| Provisional limits | Placeholder limits; capability is shown but **not counted** in the Cpk share or family rollups. |
| FPY | First Pass Yield = (input − fallout) / input. |
| FY | Final Yield = (input − fallout + salvage) / input. |
| UPH | Units per hour = final good / planned hours. |
| PPM | Defective parts per million (normal or fitted distribution). |
| MIH | Material In-House — receipt of material from FATP. |
| NPI / MP | New Product Introduction / Mass Production. |
| Mirror tab | A derived, human-readable sheet tab rebuilt from the state store. |

## App structure

### Runtime architecture

```
Browser (React 18, precompiled into Bundle.html)
   │  google.script.run (RPC)
   ▼
Code.js — Apps Script backend
   ├─ _FFM_STATE_STORE   authoritative JSON state (chunked at 40,000 chars/cell)
   ├─ mirror tabs        derived reports (Projects, Tasks, …, MasterSpecs)
   ├─ AuditLog           append-only change log
   ├─ SignOffLog         append-only gate decisions
   └─ Drive backups      daily + pre-restore snapshots
```

- Identity comes from the Google session; the web app runs as the accessing user.
- Saves are serialized with `LockService`, revision-detected, and write sign-off
  ledger rows before committing the state store.
- Model-owner permissions govern program, product and roster changes.

### Repository map

| Path | What it is |
|---|---|
| `Code.js` | Apps Script backend: RPC entry points, persistence, permissions, ledger, backup, restore. |
| `Index.html` | The served shell page (mounts the bundle). |
| `Part1_Data.html` | Data layer: initial state, parsing, Cpk math, import planning, formatters. |
| `Part2_App.html` | The `App` shell: header, scope bar, help panel, dialogs, routing. |
| `Part3_ViewsA.html` | Views A: overview, gates, Cpk & Master Specs, timeline. |
| `Part4_ViewsB.html` | Views B: production records, cost, feedback, product master. |
| `Part5_Modules.html` | Shared modules: tasks, data quality, MIH risk, team, settings, import modals. |
| `Part6_Reports.html` | Reports & snapshots and the HTML export. |
| `Icons.html` | Inline SVG icon set. |
| `Styles.html` | **Built output**: Tailwind CSS compiled from `tailwind.config.js` and `tools/tailwind.css`. Never edit by hand. |
| `SheetJs.html` | Vendored SheetJS for spreadsheet import (upstream-owned). |
| `Bundle.html` | **Built output** served to the browser; carries a source digest. Never edit by hand. |
| `LocalPreview.html` | **Built output** single-file preview for local work. |
| `tools/build.mjs` | Builds `Bundle.html` from the `Part*.html` sources with esbuild. |
| `tools/build-css.mjs` | Builds `Styles.html` from the committed Tailwind config and input CSS. |
| `tailwind.config.js`, `tools/tailwind.css` | The sources for every utility class the views use. |
| `build_local_preview.py` | Builds `LocalPreview.html` from the same sources. |
| `tools/deploy.sh` | Pre-flight, prune stale deployments, deploy in place. |
| `tools/test-*.mjs` | Test suite (see below). |
| `appsscript.json`, `.clasp.json` | Apps Script configuration and script binding. |
| `docs/` | Deployment record, parallel-session notes, plans and specs. |

### Build pipeline

`tools/build.mjs` concatenates `Icons` + `Part1…Part6` (each source's
`<script>` body), wraps them in a React prelude, compiles JSX with esbuild, and
writes `Bundle.html` with an `APP_BUILD.digest` of the served sources. The
pre-commit hook rejects a `Bundle.html` whose digest does not match the sources
staged with it.

`tools/build-css.mjs` scans the same view sources with Tailwind and writes
`Styles.html`. A new utility class therefore needs only a `npm run build:css`;
`Index.html` and `build_local_preview.py` no longer carry a hand-written utility
fallback.

### Data model

Authoritative state lives in `_FFM_STATE_STORE`; mirror tabs are derived. Cpk
records freeze the limits in force on their measurement date, master specs keep
limit revisions, and gate decisions are append-only in `SignOffLog`.

## Local development

Requirements: Node.js (the rendered tests use the built-in WebSocket, available
in Node 22) and Python 3 for the preview script.

```sh
npm install
npm run build      # Bundle.html + Styles.html
npm run build:css  # Styles.html only
npm run preview    # LocalPreview.html
npm test           # full suite
```

Open `LocalPreview.html` in a browser (or serve it with `python -m http.server`)
to work on the UI without deploying. Do not edit `Bundle.html`, `Styles.html`,
`SheetJs.html` or `LocalPreview.html` by hand. Add utility classes to the view
sources and rebuild the stylesheet; do not add them to the page shells.

## Testing

`npm test` runs every `tools/test-*.mjs` through `tools/run-tests.mjs`. The suite
mixes source-level checks (parsing, Cpk math, language tables, permissions) with
rendered checks that drive headless Chromium through the DevTools protocol:
dialog fit, the scope bar's single line with the More... menu and its
no-overflow behaviour at 390/640/768/1024/1280px. Rendered tests skip loudly when no Chrome or Edge is
installed.

`npm run test:sheet-copy` runs save, state and change history, a Cpk upload and
clear history against a temporary copy of the live Google Sheet, then deletes the
copy. It uses clasp credentials. Google blocks the Sheets and Drive scopes on the
built-in clasp sign-in client, so sign in once with a Desktop OAuth client from a
Google Cloud project in your organization (enable the Sheets, Drive and Apps
Script APIs). Download the client JSON and run:

```sh
clasp login --creds client_secret.json --extra-scopes "https://www.googleapis.com/auth/spreadsheets,https://www.googleapis.com/auth/drive"
```

Sign in as the Sheet owner, then check the grant with
`node tools/check-google-scopes.mjs`.
`tools/deploy.sh` runs this check before a production deploy.

Order after any source change: `npm run build` → `npm run preview` → `npm test`.

## Deploying

The live deployment ID, the update-in-place rule and the retired IDs are in
[`docs/deployment.md`](docs/deployment.md). Never create a second deployment: a
new deployment means a new URL. `tools/deploy.sh` performs pre-flight checks,
prunes stale deployments and updates the existing one in place.

## Working in parallel

Two assistants may share this repository. Start a worktree so commits cannot
include each other's files:

```sh
npm run session start <task>   # ../GAS_FFM_CLONE_<task>, branch task/<task>
npm run session end <task>
```

See [`docs/parallel-sessions.md`](docs/parallel-sessions.md).
