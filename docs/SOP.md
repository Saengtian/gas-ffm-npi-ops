# FFM NPI Ops — Standard Operating Procedure

This SOP is the step-by-step companion to [`README.md`](../README.md). It covers
who does what, the procedures for each part of the app, and how to recover when
something goes wrong. Screen labels are given in English, as the app displays
them.

- Product overview, structure and glossary: [`README.md`](../README.md)
- Live deployment and update rule: [`deployment.md`](deployment.md)
- Thai reference guide: [`USER_GUIDE.md`](../USER_GUIDE.md)

## 1. Scope and principles

1. **One source of truth.** Programs, tasks, production, gates, cost and feedback
   all live in the same state; fix data at its source, not in a mirror tab.
2. **Identity is evidence.** Saves and gate decisions are attributed to the
   signed-in `@minebea.co.th` account. Never sign or save on someone else's
   behalf.
3. **History is append-only.** Audit and sign-off records are evidence; they are
   not edited or deleted.
4. **Ownership gates change.** Model owners control programs, products and the
   roster; approvers control their own signatures.
5. **Recovery is planned.** Revisions, state history and daily backups exist; use
   them deliberately.

## 2. Roles and responsibilities

| Role | Can do |
|---|---|
| **Spreadsheet owner** | All settings, roster, products, programs; install/repair daily backup; protect managed tabs. |
| **NPI engineer (model owner)** | Maintain programs, build matrix, tasks and timeline for their models; attach gate evidence. |
| **Approver** | Record their own gate decision (Approved / Conditional / Rejected) with a remark. |
| **Production / quality staff** | Log production records, upload Cpk data, maintain master specs. |
| **Manager** | Read overview and reports; follow escalations. |

A user needs a roster entry whose email matches their Google account, plus model
ownership (via the roster or Product Master PL/PE), before they can change a
program or product. The spreadsheet must be shared with them as **Editor**.

## 3. Daily start-of-shift procedure

1. Open the Web app and confirm you are signed in as yourself (**Settings →
   Signed in as**).
2. Set the **scope bar** to the portfolio / model / phase you own.
3. Open **My Actions** and choose your owner.
4. Clear, in order: **Blocked gate** → **Owed signature** → **Overdue task** →
   **Stale case** → **Data gap**.
5. Use each action's link to open its source view and fix it there.
6. Return to **My Actions** to confirm the item is gone.

## 4. Program setup and product master

1. Open **Program Setup & Products**. This page lists products only.
2. Use `Board` (default) or `Table` to switch the product view. The search box
   filters both views.
3. Press `Add Product` to register a new product with its family and PL/PE.
   Add Product has no Initialize Program form.
4. Use the edit (pencil) button to open `Edit Product`. For a saved product,
   the form includes an **Initialize Program** section at the bottom.
5. Check `Model Code *`, `Build Phase`, `Product Family`, `Fan Side`,
   `MO (SPP Range)`, `Customer / FATP`, `Program Leader`, `Lead Engineer`.
   Model and family start from the product.
6. Press **Initialize Program**. The modal closes when the program is created.
7. Open **Build Plan & Status** and add the needed **Config / Side** rows.

## 5. Build matrix and timeline

1. **Build Plan & Status** — edit or add Config/Side rows, APN/Rev, 7E code,
   vendor split/DOE, shipment and FATP MIH quantities.
2. **Build Timeline** — drag a bar to move a step, or drag its edge to resize
   (Esc cancels; conflicting ranges are refused).
3. Use **Edit Build Timeline · …** for exact dates, `Side Sequence` for build
   order, and `Expand all` / `Collapse all` to navigate.
4. Click a bar or milestone to open the gate dossier.

## 6. Tasks and AIL

1. Open **Tasks & AIL**; use `List` or `Kanban`.
2. `Add Task` for a new task, `Open AIL` for the action-item list.
3. Set `Category (AIL)`, status (`To Do`, `In Progress`, `Blocked`, `Done`) and
   the `Linked NPI Gate`.
4. Record progress in **Engineering Activity Log**; use **Post** for notes.
5. In Kanban, change status from the card dropdown.

## 7. Gate sign-off procedure

1. Open **Gate Sign-Off** and select the program and gate (G1–G9).
2. Choose the line: `All`, `RHS`, `LHS`, or a specific config.
3. Tick each **Gate Exit Criteria** and link the open tasks that satisfy it.
4. Attach evidence: **Add Drive link** → paste the link → **Attach link**.
5. Each approver records their own decision: choose `Approved`, `Conditional` or
   `Rejected`, add a remark, then **Record Sign-Off (n)**.
6. When every required role has signed, press **Approve & Lock**.
7. Open **Sign-off Ledger** and confirm the decisions appear and reconciliation
   shows no gaps.

Rules:

- The signer's name comes from the Google session; you cannot edit or delete
  another person's signature.
- A `Rejected` or outstanding `Conditional` blocks the lock.
- The ledger is the audit record; if reconciliation reports a missing decision,
  raise it before proceeding.

## 8. Master specification procedure

### 8.1 Add or edit a specification

1. **Cpk & Master Specs → Master Specifications (N)**.
2. `Add Spec` (or `Edit` on a row) and fill: `Param Code *`, `Parameter Name *`,
   `Model`, `Station / Process`, `Unit`, `Spec Type`, `LSL`, `Nominal`, `USL`,
   `Limits effective from *`, `Limit revisions (N)`, `Limits confirmed — count
   capability`, `CTQ Parameter`, `Target Cpk` (default 1.33), `Metrology / Gage`,
   `Control Plan Doc`, `Limit owner`, `Confirm by`.
3. Save with `Save Master Spec` / `Update Spec`.

### 8.2 Import a specification file

1. In the Master Specifications tab, press **Import CSV / Excel**.
2. Choose `.csv`, `.tsv`, `.txt`, `.xlsx` or `.xls`.
3. Review the preview counts (added / updated / unchanged / rejected).
4. Choose **Merge** (add or update) or **Replace all** (removes only the specs of
   models present in the file). Cpk records already measured are never deleted.
5. Confirm.

### 8.3 Revision rules

- A measurement uses the latest spec whose **effective date ≤ measurement date**.
- A saved record **freezes** the limits it used.
- A later spec edit that conflicts with an already-frozen record is rejected.
- Editing metadata only does not create a new limit revision.
- Two conflicting entries for the same day are rejected.
- **Provisional limits** are shown but excluded from the `Cpk ≥ 1.33` share and
  family rollups until released limits are confirmed.

## 9. Cpk data upload procedure

1. **Cpk & Master Specs** → `Upload Excel / CSV`.
2. Choose the file, then `Merge / Upsert` (matches Model × Phase × Side × SpecId)
   or `Replace Model × Phase`.
3. Read **Pipeline Notices** and **Unmapped Numeric Columns Detected**.
4. For unmapped columns, tick the ones to turn into specs, adjust code/limits/
   unit, then **Generate & Match Selected Specs** (created as provisional, target
   1.33, effective today).
5. Review the parsed record preview (mean, σ, PPM, identified Cpk).
6. Press **Update Cpk Dashboard (N Matched)**.

Notes:

- **Raw files** are grouped by Model × Phase × Side × Config and mean/SD are
  computed. Rows without a date use today.
- **Summary files** need ParamCode + Mean + StdDev but show `needs_raw_data` for
  capability identification until raw readings exist.
- Records with `insufficient_data` (raw < 30) or `no_fit` are shown with the
  reason and excluded from capability buckets.

## 10. Production record procedure

### 10.1 Master processes

1. **Production Records** → `Master processes`.
2. Type a process name in `Process name` and press `Add`.
3. Press the pencil icon to rename a process, then `Save` or `Cancel`.
   A rename also updates the process name in existing records and in master
   specs that use the old name.
4. Press the trash icon to delete an unused process. You cannot delete a
   process used in a production record or a master spec, or the last process.
5. Blank names and duplicate names are refused.
6. Master process order sets the tab order in the record form, the station
   list, and the filters.

### 10.2 Log or edit a record

1. **Production Records** → `Log Record` (or `Edit` on a row).
2. Fill the header: `Product *`, `Family`, `Phase`, `Date`, `Config`, `Side`.
3. The form shows one tab for each process, in master process order. Click a
   tab to edit that process: `Station / Process`, `Input Qty`,
   `Planned Time (hr)`, defect rows (`Defect Mode`, `Fallout`, `Salvage`), and
   downtime events (category, reason, minutes).
4. Watch the live FPY / FY / UPH / efficiency preview for the active tab. A red
   dot marks a tab with an error.
5. Use `Add process` to add a process to this record. Use the trash button in
   a tab to remove it (at least one process stays).
6. If the input quantity does not match the previous process output, a warning
   shows with a button to fill the expected quantity.
7. Save.

Validation: missing or future date, non-positive input or planned hours,
impossible quantities, and duplicate date-model-config-side-station rows are
refused. Negative downtime is clamped to 0.

## 11. Cost-saving procedure

1. **Projects & Cost Saving** → `New Initiative` (or `Import CSV / Excel`).

## 12. Quality FACA procedure

Customer feedback (unchanged):

1. **Quality FACA → Customer feedback** → `Log Feedback`.
2. Fill `Location`, `Model`, `Issue Item` and the case type (FA / FB / Claim).
3. Update the **8D Progress** milestones by clicking them.
4. Save with `Log Feedback` / `Update Case`.
5. Close the case only when all 8D milestones are complete.

Internal FACA (in-plant failures):

1. Saving a production record auto-creates an internal case for each new defect
   mode (per model + mode). A later run with the same model + mode appends to
   the open case; only after the case is Closed does a new occurrence open a
   recurrence case linked to the old one.
2. **Quality FACA → Internal FACA**: open the case and fill containment, root
   cause, corrective action, responsibility, due date, and the Google Drive
   evidence link. Search and filter by status, risk or model; export CSV for
   the QA meeting pack.
3. Move status `Open` → `In Progress` → `Pending Verification` → `Closed`. A
   case closes only when the effectiveness check passes; reopening clears the
   closed date.
4. Use `Blocked` when the action cannot proceed; blocked cases stay in the nav
   badge until resolved.
5. You can also start a case manually with `+ FACA` on a production defect row
   or the KPI deep dive; if an open case for that model + failure already
   exists, it opens instead of duplicating.
6. Internal FACA cases are tracked separately: they never count in customer
   claim ceilings or customer KPIs.

## 13. Data quality procedure

1. Open **Data Quality** and filter by `Blocker`, `Inconsistent`, `Missing` or
   `Stale`.
2. Read severity, area and detail.
3. Press `Open {areaLabel}` (or `Fix data`) to jump to the owning view.
4. Fix at the source, then return and confirm the item clears.

## 14. Reports procedure

1. **Reports & Snapshots** → `Report setup`.
2. Pick `From` / `To` or a preset (TODAY, WTD, MTD, YTD, FY YTD, FY, Last 90 days,
   Last 12 months). The fiscal year starts 1 April.
3. Review KPI tiles against targets: FPY 98%, Final Yield 99.5%, Line Efficiency
   90%, Customer Claims 5, Annual Cost Saving 10M THB, Shipment to MIH 100%.
4. Read **Snapshot visualization & analysis** and **Executive summary**.
5. `Export report (3 pages)` downloads `FFM-KPI-Report_<from>_to_<to>.html`.
   Reports have no CSV export; CSV lives on Cpk, Cost and Feedback.

## 15. Team and workload procedure

- **Spreadsheet owner only:** `Add addresses` — enter one `Name, email` per line,
  then `Apply addresses`.
- Assign unowned work from **Unassigned work** via `Assign to…`.
- Click **Open tasks** or **Signatures owed** to see the detail behind a number.
- Workload = open tasks + owed gate signatures.

## 16. Backup, restore and history

### 16.1 Routine

- Daily backup runs at **01:30** into Drive folder *FFM NPI Ops State Backups*
  (30 daily files + 10 pre-restore snapshots).
- The Spreadsheet's **FFM NPI Ops** menu has `Daily State Backup` → `Install /
  repair the daily trigger`, `Back up now`, `Backup status`.

### 16.2 Manual backup

**Backup / Copy / Restore** in the sidebar downloads
`FFM_NPI_Ops_Backup_<date>.json`, copies a revision-tagged JSON, or restores from
a file. A snapshot is written to Drive before every restore.

### 16.3 Restore procedure

1. Take a manual backup first.
2. Choose the backup file and confirm.
3. Verify the data in **Program Overview** and **Settings → Sheet revision**.
4. Announce the restore and the revision number to the team.

### 16.4 History

**State history** keeps five prior revisions. Select one to preview; restore
writes a new revision and keeps the old ones.

## 17. Save conflicts and reload

- Autosave runs about 2.5 seconds after you stop editing.
- If another user saved first, the save is refused and a message names the
  newer revision and who saved it. Nothing is overwritten.
- The refused edits stay as one draft in this browser. After a reload, the
  draft comes back on screen with a banner that shows when it was kept. Its
  old revision stays in place, so the next save is refused again and never
  overwrites the newer copy.
- **Discard draft and reload latest data** on that banner drops the draft and
  loads the latest data.
- A successful save clears the draft and hides the banner.
- **Reload latest data from Google Sheet** drops the draft and the unsaved
  edits in this browser. Save first, then reload; apply your edits again.
- If you suspect a conflict, check **State history** before editing further.

## 18. Troubleshooting

| Symptom | Action |
|---|---|
| **"Sign-in required"** | Sign in again with your `@minebea.co.th` account; press **Reload FFM NPI Ops**. If it persists, confirm the account is in the Minebea domain and granted email access. |
| **Cannot open the spreadsheet** | Ask the owner to share the FFM NPI Ops sheet with you as **Editor**, then reload. |
| **Settings are read-only** | You are not the spreadsheet owner; shared settings can only be changed by the owner. |
| **Cannot save / sign** | You have no roster entry with your email, or you do not own the model. Ask the owner to add your address in **Team & Workload**. |
| **A number looks stale** | Check the data-freshness note on the KPI tile and the mirror refresh time; open **Data Quality**. |
| **A Cpk row shows `—`** | It is `needs_raw_data`, `insufficient_data` or `no_fit`; open the row for the reason and upload raw readings. |
| **Master spec import rejects rows** | Read the `rejected` reasons in the preview; fix the file and re-import. |
| **Gate lock is disabled** | A required criterion, task or signature is outstanding; check the exit criteria and **Sign-off Ledger**. |
| **Mirror tabs look behind** | Mirrors rebuild on an explicit save or refresh only; use **Save now** or the sheet menu's **Refresh Mirror Tabs…**. |

## 19. Glossary

See the full glossary in [`README.md`](../README.md#glossary). Key terms:

| Term | Meaning |
|---|---|
| **Program** | One NPI program (model + phase + config/side). |
| **Gate** | One of the nine approval stages G1–G9: Preparing, BBR, BRR, MBO & OK2B, Main Build, Final Insp., Shipment, FATP MIH, PBR. |
| **AIL** | Action Item List — corrective actions with an owner and due date. |
| **Cpk / CTQ** | Process capability index / critical-to-quality parameter. |
| **LSL / USL** | Lower and upper specification limits. |
| **FPY / FY** | First Pass Yield / Final Yield. |
| **UPH** | Units per hour. |
| **PPM** | Defective parts per million. |
| **MIH** | Material In-House — receipt of material from FATP. |
| **Mirror tab** | A derived sheet tab rebuilt from the authoritative state store. |
