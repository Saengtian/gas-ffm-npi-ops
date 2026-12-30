# Live deployment

One record of the published web app. Code, tooling and plans point here instead
of restating a deployment ID, so there is a single place to look after a
redeploy and a single place to change if the ID ever moves.

| | |
|---|---|
| Deployment ID | `AKfycbxVcU94Ld55YkUVtx7DKpastwl0opPgE4cp3puP1WoSAs3_X3Ore_q37ymwuigVWaRQYA` |
| Version | `@203` (as of 2026-12-31, build `1969e92`) |
| Web app URL | `https://script.google.com/a/macros/minebea.co.th/s/AKfycbxVcU94Ld55YkUVtx7DKpastwl0opPgE4cp3puP1WoSAs3_X3Ore_q37ymwuigVWaRQYA/exec` |
| Apps Script project | `1P6bU0XMzVJUglNiq5CmfUgiIQ7qQizjYlDhmiFcKH41jAreRiB1dYMME` |

`@200` is release @200: **Preview holidays from the sheet, working-day axis note, day popup skipped dates, one-line scope bar and latest-record form defaults**. The local preview reads the `holidays` slice from `_FFM_STATE_STORE` at build time. The Build Timeline legend notes that the axis counts working days only, and the day popup lists the weekend and holiday dates the axis skips. The global scope bar is always one line with the More... menu. New-entry forms (Production Records, Tasks, Cost Saving, Customer Feedback, Internal FACA) start from the record updated most recently. Deployed from commit `80ab5b6` (version 200, live deployment updated to 200, build `b2f2126`).

`@198` is release @198: **Build Timeline counts working days**. The Build Timeline bar label, tooltip, bar width and date axis all count working days: both ends of a span count, Saturday and Sunday do not, and the Holidays list sets the rest. The chart has one column per working day, so a bar length equals its day count. Deployed from commit `c6ccb35` (clasp pushed, then the live deployment was updated to version 198, build `c6ccb35`). The local preview also reads its Holidays list from the live `_FFM_STATE_STORE` slice `holidays` at build time.

`@196` is release @196: **GitHub Pages documentation**. The rich HTML docs (`README.html`, `USER_GUIDE.html`, `docs/SOP.html`) are hosted on GitHub Pages at `https://saengtian.github.io/gas-ffm-npi-ops/`. The in-app Help and Home documentation links open those pages instead of Google Docs. The inlined Apps Script doc pages and the `?doc=` route are removed, so the Apps Script project is small enough to push again. Deployed from commit `31d1021` (clasp created version 196 and updated the live deployment to 196; the deployment serves build `819538a`).

`@188` is release @188: **Change history comparison and owner clear**. The Change history panel now compares the selected old copy with the current record field by field, marks deleted records, and notes that Gantt data and Thai/Japanese text are not covered. Owners can clear a record's history from the panel after confirmation. Deployed from commit `10d3ff3` (clasp created version 187, then the deployment was updated to 188 from the same pushed code; the deployment serves 188, build `32a0746`, and the pulled-back bundle matches local).

`@186` is release @186: **Per-record change history, single-row scope bar and feedback split**. The scope filters now sit in one row with a More menu. The Customer Feedback NPI/MP split follows the model portfolio. Every save keeps a copy of each changed or deleted record in `_FFM_RECORD_HISTORY` before the state commit (10 copies per record, 5,000 entries in total), with a Change history panel and History actions on record rows to view and restore an old copy. Sign-off records, settings and team members are not restorable. New English, Thai and Japanese text covers the history panel. Deployed from commit `c064808` (clasp created version 185, then the deployment was updated to 186 from the same pushed code; the deployment serves 186, build `d5307dc`, and the pulled-back bundle matches local).

`@184` is release @184: **Deploy tooling doc sync and live deployment ID**. The deployment ID and web URL now point to the current live deployment. `tools/deploy.sh` fails when `docs/deployment.md` disagrees with the live deployment, and writes the new version, build and date into the doc after each deploy. A new report export test checks the 3-page report in English, Thai and Japanese. Deployed from commit `b1a23b7` (clasp created version 183, then the deployment was updated to 184 from the same pushed code; the deployment serves 184, build `689c55d`, and the pulled-back bundle matches local).

`@182` is release @182: **Exported report text fix**. The exported 3-page report now shows translated text for its print button, section headings and table headers instead of raw keys such as `{tr('view.printPdf')}` and `{tr('view.kpiDetail')}`. Deployed from commit `1a1f83e` (clasp created version 181, then the deployment was updated to 182 from the same pushed code; the deployment serves 182, build `c4fe7b4`, and the pulled-back bundle matches local).

`@180` is release @180: **Cost saving Final gate and Reports comparison charts**. Projects & Cost Saving gains a Final gate on each cost-saving project with two values, Pending and Implement. The Cost Saving view adds a Final gate KPI card, an **Actual Cost Saving — Final Gate: Implement** panel, and a Final gate select in the project table. CSV export and import carry a `FinalGate` column. Reports & Snapshots adds a Trend/Comparison toggle to **Snapshot visualization & analysis**. Comparison mode draws bars by product with a colour legend at the top right and short X-axis labels such as `ME11L`. Annual Cost Saving and Shipment to MIH Achieved compare by product family, and Customer Claims compares by product only. The exported 3-page report follows the selected mode. Deployed from commit `b6a7a2a` (clasp created version 179, then the deployment was updated to 180 from the same pushed code; the deployment serves 180, build `d1df39d`, and the pulled-back bundle matches local).

`@178` is release @178: **Gantt baseline improvements and narrow-width fixes**. The Build Timeline adds summary-filtered late and early rows, start and finish variance counts, a bulk conflict row highlight, a clear-edits-since-baseline action, tighter meta columns, and comparison of two saved baselines with labeled Active and Compare selects. Restore baseline now restores custom row dates and uses the undo stack. Start and finish variance labels fit at narrow and normal widths, and the frozen outline cells stop sticking below 640 px so the full meta grid shows on horizontal scroll. The new labels exist in English, Thai and Japanese. Deployed from commit `5577a25` (clasp created version 178, then the deployment was updated to 178 from the same pushed code; the deployment serves 178, build `285b460`, and the pulled-back bundle matches local).

`@177` is release @177: **Start variance and baseline summary**. Build Timeline outline rows now show start variance beside finish variance, and the baseline legend shows counts of late and early rows by finish date. The new text exists in English, Thai and Japanese. Deployed from commit `70713ab` (clasp created version 177, then the deployment was updated to 177 from the same pushed code; the deployment serves 177, build `49e344f`, and the pulled-back bundle matches local).

`@176` is release @176: **Bulk Gantt conflict checks**. Bulk moves and resizes on the Build Timeline now check selected rows against stage conflicts and dependency links before saving. A conflict shows a warning and saves no rows, so no partial updates occur. Valid bulk changes still save as one undo step. Deployed from commit `1574286` (clasp created version 176, then the deployment was updated to 176 from the same pushed code; the deployment serves 176, build `193dbbb`, and the pulled-back bundle matches local).

`@175` is release @175: **Gantt toolbar, variance label and undo fixes**. The Build Timeline toolbar wraps inside the board instead of clipping controls. The finish variance label stays on one line under the finish date. Gantt undo now also restores the build-matrix FATP MIH dates changed by schedule moves, and schedule saves from the task dialog record an undo step. The timeline tests now run the undo stack, bulk date helper and baseline save/select logic. Deployed from commit `e4ab963` (clasp created version 175, then the deployment was updated to 175 from the same pushed code; the deployment serves 175, build `00f2ae7`, and the pulled-back bundle matches local).

`@174` is release @174: **Gantt undo history, bulk row moves, named baselines and finish variance**. The Build Timeline gains a multi-step Undo stack with a toolbar button and Ctrl+Z, bulk selection with move and resize buttons, up to 10 named baselines with a baseline date jump, screen reader move messages, drag auto-scroll near the board edges, and late or early finish labels against the active baseline. New labels and messages exist in English, Thai and Japanese. Deployed from commit `7e19a74` (clasp created version 174, then the deployment was updated to 174 from the same pushed code; the deployment serves 174, build `06b1245`, and the pulled-back bundle matches local).

`@173` is release @173: **Saved frozen Gantt baseline**. The Build Timeline gains a Save baseline button that stores a dated snapshot of every row's start and finish dates in a new `ganttBaseline` workspace slice. A Show/Hide baseline button toggles the baseline bars and the legend shows the saved date. A Restore baseline button puts the saved dates back on all saved rows, with Undo. Without a saved snapshot the baseline still comes from the base plan. New labels and messages exist in English, Thai and Japanese. Deployed from commit `d9fa1eb` (clasp created version 173, then the deployment was updated to 173 from the same pushed code; the deployment serves 173, build `86ab515`, and the pulled-back bundle matches local).

`@172` is release @172: **Gantt working-day move helper cleanup**. The Build Timeline drag and keyboard helpers are simplified with no change in behavior: moved bars and milestones still skip weekends and holidays, resized edges snap to working days, and moved bars keep their calendar length. Deployed from commit `aa22517` (clasp created version 172, then the deployment was updated to 172 from the same pushed code; the deployment serves 172, build `62db4f9`, and the pulled-back bundle matches local).

`@171` is release @171: **Gantt moves and resizes skip weekends and holidays**. Dragging or resizing a bar edge and using the keyboard bar controls now snap to working days using the master calendar, and calendar holidays and marked working weekends are respected. Moved ranges keep their calendar length; keyboard move and resize use one working day per key press. Deployed from commit `043913e` (clasp created version 171, then the deployment was updated to 171 from the same pushed code; the deployment serves 171, build `f0f1fe0`, and the pulled-back bundle matches local).

`@170` is release @170: **Gantt jump-to-date, keyboard move/resize, baseline bars and filter persistence**. The Build Timeline gains a Go to date input, keyboard bar controls (Left/Right moves a bar, Shift+Left/Right resizes the finish, Alt+Left/Right resizes the start, with a focus ring on multi-segment bars), a baseline plan bar for tasks whose dates differ from the base plan, a program header match count while a search or filter is active, collapsed programs that auto-open while filtering, a clearer selected dependency link highlight with a larger delete button, and timeline search/filter state that persists across tabs. All new labels and the footer keyboard hints exist in English, Thai and Japanese. Deployed from commit `94bd707` (clasp created version 170, then the deployment was updated to 170 from the same pushed code; the deployment serves 170, build `db6db5f`, and the pulled-back bundle matches local).

`@169` is release @169: **Gantt outline filter counts, Clear button and filtered CSV export**. Each Build Timeline quick filter button now shows how many rows it would show under the current search text, and a Clear button resets the search and filters in one click. Export CSV now saves only the rows that match the current outline search and quick filter, so the file matches the visible outline; with no search or filter it still saves all rows. Deployed from commit `6b2c367` (clasp created version 169, then the deployment was updated to 169 from the same pushed code; the deployment serves 169, build `195bc9d`, and the pulled-back bundle matches local).

`@168` is release @168: **Gantt outline search and quick filters**. The Build Timeline toolbar gains a task search box (task label, model, status and assignee) and quick filter buttons for All, Critical path only, In Progress and At risk. At risk means a hold flag, Blocked status, or a violated incoming dependency link. Changing the search or filter clears the selected dependency link so a hidden link cannot be deleted with Delete, and a localized message shows when no task matches. All labels exist in English, Thai and Japanese. Deployed from commit `4d3bd6e` (clasp created version 168, then the deployment was updated to 168 from the same pushed code; the deployment serves 168, build `df92533`, and the pulled-back bundle matches local).

`@167` is release @167: **Gantt dependency-link Undo and UX/UI polish**. Drawing a dependency link now shows a saved toast with Undo that removes only the new link. The Build Timeline opens at Today, shows a short drag/resize/link hint in the toolbar, gives the zoom buttons a group label and pressed state, keeps link and resize handles usable on touch screens and by keyboard, and translates the empty-scope message and dependency linking in the footer help. Deployed from commit `d165b05` (clasp created version 167, then the deployment was updated to 167 from the same pushed code; the deployment serves 167, build `5641506`, and the pulled-back bundle matches local).

`@166` is release @166: **Gantt CSV export, finish-date bar labels and In Progress yellow bars**. The Build Timeline toolbar gains a small **Export CSV** button that saves every Gantt row as `FFM-Gantt_<date>.csv` with columns Model, Task, Start, Finish, ProgressPct and Status. Each task bar now prints its finish date as MM/DD instead of a percent; the bar fill still shows progress. Phase and summary rows show `—` in the left Pct column. A task with Task details status In Progress now shows a yellow bar even at 0% progress, and an In Progress shipment row also takes yellow. Deployed from commit `c6a7ba4` (clasp created version 166, then the deployment was updated to 166 from the same pushed code; the deployment serves 166, build `eaafc37`, and the pulled-back bundle matches local).

`@165` is release @165: **Show Gantt task bars green when task status is Done**. A Build Timeline task bar is now green when its task details status is Done, even when progress is not 100%; the yellow and grey rules and the custom-row dashed border are unchanged. Deployed from commit `7f185f9`. (clasp created version 165, then the deployment was updated to 165 from the same pushed code; the deployment serves 165, build `86d1729`.)

`@164` is release @164: **Removed Gantt task copy selection**. Build Timeline tasks no longer show copy checkboxes, Copy selected or Cancel selection controls, or the copy hint, and Ctrl+drag task copy is removed. The copy helpers and labels are gone. Deployed from commit `13a9d1f`. (clasp created version 164, then the deployment was updated to 164 from the same pushed code; the deployment serves 164, build `2ecc4b6`.)

`@163` is release @163: **Gantt copy selection with cancel and scope auto-clear**. Build Timeline tasks can be ticked for copy, copied in one click, or cleared with Cancel selection. The selection clears when the Side filter or project scope changes. Deployed from the working build after commit `e18ee57`. (clasp created version 163, then the deployment was updated to 163 from the same pushed code; the deployment serves 163, build `fc202da`.)

`@162` is release @162: **Dependency lines clear of task bars at month zoom**. Gantt dependency exit segments now start past the predecessor's rendered bar edge (min-width fix + 12 px margin), so lines no longer cross task bars at Month zoom. Deployed from commit `7e76807`. (clasp created version 161, then the deployment created 162 from the same pushed code; the deployment serves 162, build `72420bc`.)

`@160` is release @160: **Multiple dependencies per Gantt task**. A task can now list more than one predecessor in the Task details modal; dependency lines, drag warnings, badges and critical-path handling render every stored link, and cycle checks walk all predecessors. Undo and delete restore the saved link sets without overwriting other links. Deployed from commit `00be9e0`. (clasp created version 159, then the deployment created 160 from the same pushed code; the deployment serves 160, build `2f733e5`.)

`@158` is release @158: **Gantt task bar widths and Ctrl+drag task copy**. Task bars keep their date width at Month, Week and Day zoom (the bar padding moved onto the label span), so a one-day bar stays narrow and dependency lines meet the bar edge. Ctrl+drag on a bar copies the selected tasks (checkboxes in the Task column) as custom rows shifted by the dragged days. Copies keep their order, hierarchy between selected rows and milestone kind, land after the selected block, and show a toast with Undo. Deployed from commit `b9ad721`. (clasp created version 157, then the deployment created 158 from the same pushed code; the deployment serves 158, build `d5367d9`.)

`@156` is release @156: **Task details modal and Gantt frozen column cleanup**.
The Task details modal moves Delete task to the footer, so Delete task, Cancel
and Save Timeline sit on one row. It uses the Dependency label, removes the
successor picker and Progress % editing, and adds Clear manual progress for
stored manual progress. Saving changes shows a toast with Undo, including
dependency warnings. Gantt chart layers stay below the frozen Task column.
(clasp created version 155, then the deployment created 156 from the same
pushed code; the deployment serves 156, build `3424c12`.)

`@154` is release @154: **Build Plan & Status gate-split timeline and task CRUD**. The timeline groups rows under one heading per gate, later rows show a translated compact gate label with the gate code and task name, and line and build-summary bars split into contiguous gate segments. The Task details modal groups its date fields by gate and edits titles, assignees, status, progress, predecessors, adjusted dates and deletion for built-in rows; custom rows keep their own edit and delete path. Bars can be moved and resized from either end, and adjusted dates update or clear the row date override. Deleted built-in rows leave the day popup task list and dependency pickers, and Undo restores the row and its links. All new labels and messages exist in English, Thai and Japanese. (clasp created version 153, then the deployment created 154 from the same pushed code; the deployment serves 154, build `c643cb8`.)

`@152` is release @152: **Production Records process chain check and partial ledger badge**. The record form compares each process input with the good output of the process before it in line order (input minus net reject). On a mismatch it shows an amber **Process chain check** warning with a button that sets the next input to that good output; the warning does not block saving. When the ledger is filtered by station or search, a record row whose process rows are partly hidden now shows an amber **"1 of 3 processes"** badge with a tooltip, instead of a partial count that looks like the whole record. (clasp created version 151, then the deployment created 152 from the same pushed code; the deployment serves 152, build `c52af51`.)

`@150` is release @150: **Production Records ledger CSV export**. The ledger toolbar gains an **Export CSV** button that downloads the records visible under the current station and search filters as `FFM-ProductionRecords_<date>.csv`. Each record writes one `Record` row with summed counts, metrics and its record-level audit line, then one `Process` row per process in line order with its own figures and audit fields. The columns are `RowType, Date, Model, Phase, Config, Side, Process, ProcessCount, Input, Fallout, Salvage, PlannedHours, DowntimeHours, FPY, FY, UPH, EfficiencyPct, LoggedBy, LoggedAt, UpdatedBy, UpdatedAt`. The ledger totals and the CSV share `sumProductionMetrics`. (clasp created version 149, then the deployment created 150 from the same pushed code; the deployment serves 150, build `42248a8`.)

`@148` is release @148: **Production records cleanup, audit trail and Undo**. New process rows start empty: input, planned time, defects and downtime have no sample values, so fake data cannot reach KPIs or FACA. The duplicate rule now includes phase to match the ledger key; an edit that moves a record to another key merges with a record that has other stations, or is blocked when a station is in both. Each row stores who logged it and who last updated it, with timestamps; the expanded ledger record shows both, and the `ProductionRecords` mirror tab gains `LoggedBy`, `LoggedAt`, `UpdatedBy` and `UpdatedAt` columns. The delete toast offers **Undo**, which puts all rows of the record back in their old places. (clasp created version 147, then the deployment created 148 from the same pushed code; the deployment serves 148, build `7e3dbd0`.)

`@146` is release @146: **Production records grouped in the ledger**. One record is a model x phase x config x side x date. The Production Records table shows one summary row per record with summed counts, and expands to one card per process in line order. Edit and delete act on the whole record. Yield names are `tpy` and `rty` only. (clasp created version 145, then the deployment created 146 from the same pushed code; the deployment serves 146, build `cd1813d`.)

`@144` is release @144: **Throughput downtime rate and CSV export**. Group rows, process rows, the Total row and the summary card show downtime hours plus its share of planned time. The new **Download CSV** button exports the visible sorted rows, a combined row then each process row. The rate text keeps `· pct%` together, and the summary cards stack in one column below 360 px so the value stays on one line in Thai and Japanese. (clasp created version 143, then the deployment created 144 from the same pushed code; the deployment serves 144, build `496dfb2`.)

`@142` is release @142: **Throughput sort headers wrap naturally in Japanese**. The sortable headers use inline text with the arrow beside it instead of a flex box, so long Japanese labels wrap in 3-4 lines rather than a narrow stack. (clasp created version 141, then the deployment created 142 from the same pushed code; the deployment serves 142, build `6b84d24`.)

`@140` is release @140: **Throughput tab filters and summary**. The tab gains a **date range** filter (inclusive bounds, open when empty, Reset button) and a **Hide partial groups** checkbox. Partial rows name their missing processes under the badge, and the filter leaves hidden groups out of the Total row too. **Output, Throughput FPY and Downtime headers sort the rows** (first click worst first, second click reverses, third click returns to product order). A summary strip shows total input, total output, total downtime and the worst group. (clasp created version 139, then the deployment created 140 from the same pushed code; the deployment serves 140, build `d0aece6`.)

`@138` is release @138: the robustness cleanup branch merged to `integration`. The rendered tests no longer find nav groups by position or by translated label text — test-dark-mode-rendered, test-master-specs-fit-rendered, test-cpk-column-delete-rendered and test-cpk-row-delete-rendered select `[data-nav-group="record"]`, and the i18n-overflow SWITCH_PROBE selects `[data-nav-group="review"]` (the walk probe still iterates every group). The unused `my-actions` view alias is dropped from `tasksTabForView` in Part2_App.html; `actions` (still produced by the notification bell) and `tasks` keep routing to the My Actions and AIL tabs. (clasp created version 138 and the deployment serves 138, build `da60a33`.)

`@137` is release @137: three browser-review batches merged to
`integration`. The Gantt Days header loses the weekday marker suffix (a
Saturday reads `S`, not `S w`) and the Shipment ETD and FATP MIH milestone
diamond buttons are removed from shipment rows. The **Master Calendar
editor section is removed from Program Setup** — component, `cal.*`
strings and prop threading gone; the underlying holidays data and
working-day logic stay, so saved exceptions still shape the schedules.
**Products gain detail fields** — description/specification,
characteristics (one per line), weight and a photo link (Google Drive
file links display through the thumbnail URL) — shown on the Product
Master cards and edited in the Add/Edit Product dialog. And **clicking a
day in the Gantt Days header opens a Day setup modal**: mark the date
Default, Holiday or Working day, add a description, and see the tasks
scheduled on that date (`day.*` strings in en/th/ja). (clasp created
version 137 and the deployment serves 137, build `03b49ac`.)

`@136` is release @136: the code-review cleanup branch merged to
`integration`. View-alias routing for `actions`/`tasks` is one
shared `tasksTabForView` helper used by both `switchView` and `openMyAction`;
the two Tasks & AIL tab buttons share one `tasksTabButtonClass` builder; the
finite-depth guard is one `ganttKnownDepth` helper in `Part1_Data.html`, used
by both the Part3 task descriptors and the Part4 predecessor modal, so
unknown depth stays `undefined` (never silently 0); and
`ganttMilestoneWarnIso` again falls through to `brrEnd` for unknown milestone
kinds, matching the prior inline default. Test guards are tightened too: the
drag test now counts every `DRAGGABLE_MILESTONE_KINDS` reference (a fourth
site via `Set`/`indexOf` would fail), and the summary save-warning test pins
the exact `ganttSummaryWarnBounds(...)` argument order. (clasp created
version 136 and the deployment serves 136, build `26c2e4f`.)

`@135` is release @135: the review-fix branch merged to `integration`. The
Tasks & AIL nav badge now shows the **My Actions urgent count only**
(previously it fell back to the open AIL task count when urgent was zero),
and `README.md` is corrected to match — 16 sidebar entries with My Actions
described as a tab inside Tasks & AIL rather than a top-level view. (clasp
created version 135 and the deployment serves 135, build `45092cf`.)

`@134` is release @134: the org-seed branch merged to `integration`. The
seed organization hierarchy now follows the Division Head chain: **Fujita
(Division Head) is Level 0**, Horikawa (Engineering Manager) and Ronilo
(Quality Manager) report to him at Level 1, and **Panida is Quality Head**
at Level 2 under Ronilo, with the IPQC and IQC/SQE members reporting to
her at Level 3 (Saengtian and Teradech become Level 2 under Horikawa).
This seed only applies to fresh workspaces; an existing saved roster keeps
its stored roles and `reportsTo` until reassigned in the Team view, where
the tree display updates automatically. (clasp created version 134 and
the deployment serves 134, build `26d0553`.)

`@133` is release @133: the Gantt remaining-cleanup branch merged to
`integration`. **My Actions moved into Tasks & AIL** as a dedicated tab
(`ail` / `myActions` tabs); the top-level nav item is gone, the urgent
count rides the Tasks & AIL nav badge and the tab button, old `actions`
deep links land on the My Actions tab, task deep-links open the drawer in
the AIL tab, and a **My Actions button sits in the notification-bell
panel** header (guarded by `tools/test-gantt-task-meta.mjs` and the
rendered nav/i18n overflow probes). The **sidebar groups are always
expanded**, separated by a line — no more collapsible headers. The
**Team & Workload roster renders as an organization tree** from the
stored `reportsTo` chain (indentation plus a `Level N` label per row).
The Gantt deferred review minors are closed: predecessor depth preserves
unknown rows (legacy missing-depth path reachable), the draggable
milestone allowlist is one shared constant, and the summary/milestone
save-warning bounds are behavioural helpers tested end to end. (clasp
created version 133 and the deployment serves 133, build `f5dffc2`;
version 132 was created pre-push from older code and left unused.)

`@129` is release @128: the Gantt task-interaction branch merged to
`integration`. The **Days-scale column header shows the weekday letter**
(`M T W T F S S`) under the day number, with `w` for a working day and `h`
for a Master-Calendar holiday (guarded by
`tools/test-gantt-working-days.mjs`), and the **chart pane is a bounded
dual-scroll surface** so the column header row stays frozen while scrolling.
**Task bars and milestones are editable by click and drag**: clicking opens
one task modal (schedule dates, assignee defaulting to the project PL,
status, manual progress %, predecessor setup) instead of gate sign-off, and
milestones drag by their driving date. Per-row meta persists in the new
`ganttTaskMeta` workspace map (client-normalized, Code.js pass-through
slice); manual progress overrides gate-derived progress for that row, and a
stored predecessor draws a warn-only connection line — rose with badge and
toast when the successor starts before the predecessor finishes (guarded by
`tools/test-gantt-task-meta.mjs` and `tools/test-gantt-drag.mjs`). Riding
along on the same branch: pasted Google Drive links open on click in the
Internal FACA, feedback and gate-evidence fields, and section snapshots
retry through a data URI when the preview browser taints a blob-SVG canvas.
A whole-branch review fix pass corrected the custom-row identity routing,
per-kind save-warning dates, violated-connector geometry, assignee
clearing, milestone neighbour guards, and full-height Gantt snapshots.
(clasp created version 128 and the deployment then updated to 129 from the
same pushed code; the deployment serves 129, build `39f7949`.)

`@131` is release @130: the five deferred review minors on the Gantt task
modal, merged from `task/gantt-deferred-minors`. The **predecessor picker**
drops the row itself and its ancestors/descendants, suffixes duplicate
labels with their start date, and shows a `(missing predecessor)`
placeholder when the stored predecessor no longer exists instead of
blanking. **Milestone tasks** carry a note that edits apply to the first
contributing line only. **Program deletion** counts `ganttTaskMeta`
entries in the confirmation and the deleted toast. **Task-meta saves**
route through `normalizeGanttTaskMeta` at write time, and the **assignee**
controls have distinct, properly associated labels. All new text carries
en/th/ja keys (guarded by `tools/test-gantt-task-meta.mjs`). (clasp
created version 130 and the deployment then updated to 131 from the same
pushed code; the deployment serves 131, build `d69c2f0`.)

`@127` is release @126: nine commits merged from `task/subtasks-chip`.
**Stage checklists open from the Gantt hover cluster** — the Subtasks chip on
each timeline row is gone, and the row's hover actions open the stage panel
instead (guarded by `tools/test-stage-subtasks.mjs`). **Production Records
gains a Throughput tab**: records roll up per model × phase × config × side
through `computeProductionMetrics`, yields multiply across the selected
process range (clamped 0–100), an empty range reads as no data rather than
zero, count drift is reported beside the yield without being folded into it,
and every string exists in en/th/ja (guarded by
`tools/test-throughput-rollup.mjs`). The **Build Timeline groups preparation
under one `Preparation` phase row**: the six releases, BBR and BRR sit one
level deep beneath it, the six bars tile the preparation window end to end
without overlapping, and the row label is translated in every language
(guarded by `tools/test-model-phase-task-plan.mjs`). A code-review refactor
rides along: the roll-up reuses `computeProductionMetrics`, the throughput
summary cells and tab buttons are shared helpers, the drift badge uses the
`AlertTriangle` icon, and the orphaned `faca.logFor` key is removed
(guarded by `tools/test-faca-defect-modal.mjs`). (clasp created version 126
and the deployment then updated to 127 from the same pushed code; the
deployment serves 127, build `44ff2e6`.)

`@125` is release @124: three features merged from their task branches.
**Cpk import remembers its last bar selection** (model, phase, side, config,
import mode in `ffm-cpk-import-defaults` localStorage; invalid stored values
fall back to the seeded defaults) — guarded by
`tools/test-scope-defaults.mjs`. **Gantt stage bars drag to shift dates**:
dragging a stage or custom bar (or a summary bar, moving all its lines
together) shifts the build-span dates by the dragged working days, refusing
the whole move with a `timeline.dragConflict` toast (en/th/ja) when the
shift would collide with the previous stage — guarded by
`tools/test-gantt-drag.mjs`. **Build Matrix gate cells name their gate**: the
short form (`G4 MBO & OK2B`) sits above the status badge, the full label
remaining in the tooltip and accessible name — guarded by
`tools/test-build-matrix-parts.mjs`. (clasp created version 124 and the
deployment then created 125 from the same pushed code; the deployment
serves 125, build `6f3b2cd`.)

`@123` renames **Customer Feedback** to **Quality FACA** with two tabs: the
existing **Customer feedback** tab (FA / FB / Claim cases and 8D, unchanged)
and a new **Internal FACA** tab for in-plant failures (`IFACA-26-001` style
IDs; model, failure/defect, severity, risk level, root cause, corrective
action, responsibility, due and closed dates, verification note, linked
customer case, Google Drive evidence; statuses Open → In Progress → Pending
Verification → Closed, plus Blocked). Saving, editing or importing a
production record auto-registers each defect mode: repeat occurrences append
to the open case for that model + mode, and a new case opens (linked as a
recurrence) only after the previous one is Closed. A manual **+ FACA** action
on production defect rows and a second FACA action in the KPI deep dive open
the existing open case instead of duplicating, or prefill a new one. Cases
persist in the `internalFaca` workspace slice and mirror to the `InternalFACA`
Sheet tab; they never feed customer claims or customer KPIs, and the nav
badge counts open customer cases plus non-Closed internal cases. Guarded by
`tools/test-internal-faca-rules.mjs` and `tools/test-quality-faca.mjs`.

`@122` adds a **+** Add Project button immediately beside the program name in
each Build Timeline program header (`timeline-add-project`), opening the New
Project form modal like the @121 entries. Gantt bar colours now collapse gate
status into three groups: Approved / Conditional = **Done** (green), In Review
= **Ongoing** (yellow), Not signed off / Blocked / Rejected = **Pending**
(gray); the legend shows only these groups while per-status badges keep their
own colours. Guarded by `tools/test-timeline-add-project.mjs` and
`tools/test-status-tones.mjs`.

`@121` segments the Build Timeline line bars into their six build processes
(MBO 1d, Main build 1d, 200% 1d, OQC 2d, Data summary 1d, OK2S review 2d),
counted back from ETD in working days with chevron separators and per-segment
titles, and draws finish-to-start dependency arrows between rows
(BBR → BRR → 1st Build, line → OK2S → Shipment → PBR). A new **Master
Calendar** in Program Setup sets Mon–Fri as working days by default with
per-date Holiday / Working-day exceptions (persisted to the `Holidays` sheet);
schedules re-space around exceptions and the Gantt shades non-working days.
**+ Add Project** entries in the Projects tab bar and the Build Timeline
toolbar open the New Project form as a modal. Guarded by
`tools/test-gantt-working-days.mjs`.

`@120` makes the KPI deep dive's Pareto defect rows clickable: on the FPY, FY
and Claims tabs, clicking a failure mode (or claim issue) opens a **FACA**
modal for that defect across all products — per-product NG quantities in the
current scope, the FACA cases already logged for the defect, and a
**Log FACA** action per product that opens the Customer Feedback form
prefilled with the defect, model and quantity. The folded "Others" row stays
non-clickable. Guarded by `tools/test-faca-defect-modal.mjs`.

`@119` restructures the Build Timeline's build blocks per line: under each
**1st Build** / **2nd Build** parent (config chips kept), every line gets its
own row — `ME11-RHS`, `ME12-RHS`, `ME11-LHS`, … — spanning that line's main
build start to its data-summary finish, ordered side-major (RHS lines first,
config sequence within a side). Each build signs off on its own: its **OK2S**
milestone follows its last OQC finish and its **Shipment ETD - MIH** window
spans its lines' ETD to MIH. The aggregated program-level OK2S/shipment rows
and the per-station rows are gone. Guarded by
`tools/test-model-phase-task-plan.mjs`.

`@118` adds a transparent **Snapshot PNG** button at the top-right of every
section and card while the mouse hovers it (in dialogs too). Clicking captures
that section as a PNG named after its heading and downloads it; the app
serializes the section's computed styles into an SVG image, so exports match
the screen in light and dark mode. Guarded by
`tools/test-section-snapshot.mjs`.

`@117` makes the Build Timeline task plan editable like an outline: hovering a
row offers **Add task below** and **Add subtask** (a true child inserted after
the parent's last child, via an inline editor row), collapse triangles fold a
parent's subtree, and custom rows can be dragged by their grip handle to reorder
(standard rows are derived from the line schedules and keep their sequence).
Order and parent links persist in the `parallelTasks` slice. The outline freezes
only the ID and Task columns — Duration/Start/Finish/%/Edit now scroll with the
canvas — and the legend's milestone diamonds become small round dots (canvas
diamonds unchanged). Guarded by `tools/test-model-phase-task-plan.mjs` and
`tools/test-timeline-msproject-style.mjs`.

`@116` turns **Program Setup & Products** from a modal dialog into a full page
in the Record group: the Initialize NPI Program form and the product registry
now sit side by side as page sections (Cancel or a successful create returns to
Build Plan & Status), and products render as responsive cards — model, family,
NPI/MP badge, PL/PE owners and reference count — instead of a table. The product
edit and delete dialogs are unchanged.

`@115` replaces the Build Timeline's per-config line rows with a Model × phase
main-task plan: the six Preparation release tasks (Build matrix, production
requirement and schedule, DFM/DWG/BOM, Sample Request sheet, materials order
and delivery, equipment preparation and line setup) as bars inside the
preparation window, BBR and BRR milestones, then 1st Build and 2nd Build parent
rows carrying their config chips with the eight production stations (Rotor
assembly through Data summary, OQC on its real gate window) indented beneath,
followed by OK2S, the ETD → MIH shipment and PBR. Tasks are derived from the
per-line schedules (earliest start to latest finish per build), so Realign and
the schedule pencil still drive the dates; preparation rows open the existing
subtask checklists. Each program also gains an **Add parallel task** row for ad-hoc
tasks, stored in the new `parallelTasks` workspace slice. The Side/Config
grouping, Conversions toggle and drag-to-reschedule go away with the old rows.
Guarded by `tools/test-model-phase-task-plan.mjs`.

`@114` reverts the Gate Sign-Off and Build Timeline key-figure strips from
the `@113` stacked lists back to compact four-up cards
(`grid-cols-2 lg:grid-cols-4`), keeping each card's label, badge, value and
detail. The Build Timeline's amber `CONVERT LHS → RHS` rows are now hidden by
default and restored by a **Conversions** toolbar toggle, and the Line Sequence
Priority control is gone — the timeline always orders by Build Readiness (the
KPI card now reports that rule) — and zoom gains a **Month** scale beside Weeks
and Days. Each program header also carries an overall summary bar spanning its
earliest start to latest MIH. No schedule, gate or navigation behaviour changes.

`@113` moves Sign-off Ledger out of the nav rail's Record group into Build
Plan &amp; Status as its fifth tab, reading the same scoped gate records and
programs. The nav entry, `viewTitles.ledger` and its `case 'ledger'` branch are
gone; `switchView('ledger')` routes to the tab. The Gate Sign-Off and Build
Timeline KPI strips also change from four-up cards to stacked lists, with the
label, badge and detail on the left and the value aligned right. Guarded by
`tools/test-ledger-tab.mjs`; the rendered nav/i18n walks follow the tab.

`@112` moves Gate Sign-Off out of the nav rail into Build Plan &amp; Status
(formerly Projects &amp; Matrix) as its fourth tab, carrying the pending
sign-off badge. Gate cells in the Build Matrix, Timeline bars and milestone
diamonds, My Actions, and the MIH forecast's Gates button all land on that tab
with the dossier selected. The nav entry and its `case 'gates'` branch are gone;
`switchView('gates')` routes to the tab. Guarded by
`tools/test-gate-signoff-tab.mjs`; the rendered nav/i18n walks follow the tab.
The same release renames Projects &amp; Matrix to **Build Plan &amp; Status**
across the nav, README, user guide, SOP and slides.

`@111` restyles Build Timeline like Microsoft Project and gives the Portfolio
Dependency Matrix its own Projects &amp; Matrix tab. The Timeline now uses thin
flat bars with a `% complete` fill from each stage gate's decided approvers,
black milestone diamonds, dependency arrows (Preparation → MBO → Main → OQC →
ETD), a shaded today column, and a 400px outline pane with ID · Task · Duration
· Start · Finish · %. The dependency matrix leaves the collapsed Step 3 section
in Gate Sign-Off and becomes the third Projects &amp; Matrix tab, keeping the
same scope filter and gate-cell navigation. Guarded by
`tools/test-timeline-msproject-style.mjs` and
`tools/test-dependency-matrix-tab.mjs`.

`@110` moves Build Timeline (Gantt) into Projects &amp; Matrix as a dedicated tab:
the module leaves the nav rail and renders beside the Build Matrix tab, with
every prop intact (gate navigation, schedule editing, reschedule, Realign
schedules, stage-subtask chips). Anything still asking for the old `timeline`
view — the MIH forecast's Timeline button — is routed to Projects &amp; Matrix
with the Timeline tab selected. Guarded by `tools/test-timeline-tab.mjs`; the
rendered nav/i18n walk tests follow the tab inside Projects &amp; Matrix.

`@109` adds stage subtasks to the Build Timeline. Each program has a tickable
checklist per main task — Preparation opens seeded with the five release items
(Build matrix by Customer, production requirement and schedule by PL (Factory),
DFM/DWG/BOM by PM (MTCE), Sample Request sheet by PL, materials order and
delivery by PCMC), each showing its owner; Preparation also carries an optional
Equipment preparation section (design concept and review through SAT / OK2Use)
behind a per-program toggle, off until switched on. The bar shows a `✓ done/total`
chip; clicking it opens the checklist panel for that program and stage, where
items can be ticked, added ("Add more"), or removed. Ticks are kept once per
program, not per line, and persist in the Sheet store (`stageSubtasks`); MBO,
Main and OQC start empty and fill via Add more. Design:
`docs/superpowers/specs/2026-12-11-timeline-subtasks-design.md`. Guarded by
`tools/test-stage-subtasks.mjs`.

`@108` adds a one-click **Realign schedules** button to the Timeline toolbar.
Lines without a saved schedule already follow the standard spacing (Preparation
45 days ending at BBR, BBR one week before BRR, BRR one week before MBO, PBR one
week after Shipment), but a line whose schedule was edited and saved kept the old
spacing. The button re-spaces every stored override onto the standard rule —
anchored on its existing MBO start and Shipment dates — rewrites only the lines
that actually deviate, and reports how many moved; the normal autosave persists
the result. Guarded by `tools/test-preparation-milestones.mjs`.

`@107` blocks deleting the last row of a signed line in the form, instead of
refusing the save at sync. The `@102` duplicate fix kept a line's gate dossiers
while a twin remained, but removing the final row still dropped them — so the
Sheet refused the save for erasing a colleague's signature (Horikawa's G1
approval on X4151 ME12-RHS and 12 more) and the row came back on reload. The
client now mirrors the server rule (`decidedSignaturesByOthers` in
`Part1_Data.html`): when another signer has decided on the line, the delete is
refused up front, naming who must reset their own decision to Pending first;
the row modal shows the same warning at confirm time, and deleting a whole
program with decided signatures anywhere on it is blocked the same way. Only
the signed-in user's own decisions never block. Guarded by
`tools/test-build-matrix-duplicate-lines.mjs`.

`@106` restructures the head of the Timeline schedule. Preparation is now a
45-day task bar that ends at BBR, instead of the old six-day `Prep / BBR / BRR`
segment. BBR and BRR are milestones of their own — sky diamonds in the legend,
each opening its gate — with BBR one week before BRR and BRR one week before
MBO opens. Default schedules carry the new `bbr` date; lines saved with the old
eleven-field override keep their dates and gain BBR derived as `BRR − 7`, and
the schedule editor now offers a BBR date field. Guarded by
`tools/test-preparation-milestones.mjs`.

`@105` removes the days-to-MIH countdown chip (`T-33`, or `Late Nd` once the MIH
date has passed) from under each Timeline row's MIH date. The MIH date label
itself stays; only the chip and its colour computation are gone.

`@104` combines Shipment ETD and FATP MIH into one transit task on the Timeline:
the two diamonds are now joined by a gradient bar spanning the transit window
(clicking it still opens the Shipment gate), and the legend gains a
`Shipment → MIH` entry. The default PBR date also changes — from MIH + 4 days to
one week after Shipment (`ETD + 7`) — so PBR always lands a week after the
shipment leaves. Lines with a stored schedule override keep their
existing PBR date until the line is edited and re-saved.

`@103` removes the quantity/vendor sublabel under each build row label in the
Timeline (the "775.6 pcs · Anjie-CN Pillow …" line). It only repeated the vendor
sentence from the matrix; the row keeps its config label, side badge and MIH
chip.

`@102` makes duplicate build-matrix lines deletable. Deleting a row removed
every row with its Config × Side and the line's whole gate record with them;
the Sheet refused that save for erasing a colleague's signature (Ronilo's G2
approval on X4151 ME11-LHS, and five more), so the duplicates could neither be
removed nor saved around. Delete now removes exactly one row instance, and the
gate dossiers — signatures included — go only with the last row of a line. A
save that would land on a Config × Side another row already carries is refused
in the form instead of minting a new duplicate. Guarded by
`tools/test-build-matrix-duplicate-lines.mjs`.

`@101` stops the roster notice from crying wolf at page load. The roster is
seeded client-side before the sheet is read, and that seed carries no email
addresses, so the "N of N entries have no email" warning spoke on the first
render — naming the whole team as unable to save or sign even though the loaded
roster held their addresses — and then stayed on screen for its 20 seconds. The
notice now waits until the sheet load has finished; hydration replaces the
roster, which re-runs the check, so a roster that really is missing addresses
still says so. A guard test pins the ordering in
`tools/test-identity-authorization.mjs`.

`@100` corrects the `@99` record against the workbook and tidies supplier and
owner values it touched. Only the vendor sentences and three header fields
changed; no quantity, APN, 7E code or date moved. Supplier names are now spelled
the same way wherever they appear — `Anjie-CN` (was `Anjie CN` on the six X4152
Ka Shui / KHC lines) and `Hamanaka` (was `HMN` on six X4152 lines) — so the
matrix search finds them once. The X4152 lines carry no pull tab and no head
foam, and its ME11 / ME13 / ME15 lines carry no bushing; the X4151 and X4026
ME11 / ME13 lines do carry the recycled bushing, so the part set varies per line
rather than being uniform. X4026 ME11 and ME12 start at **120 FBU**; ME13 and
ME14 build 324 Main plus 94 REL and their production bucket. X4151's PM, leader
and owner go back to the pre-`@99` values (`Horikawa / Saengtian`, `Touchakorn`,
`Patcharapong, Phalita`): the workbook's X4151 sheet names Mr. Artur (MTCE) and
Mr. Touchakorn (program leader) and never names Stefan, and the owner change was
not asked for. The `2026-12-18` ETD stays, because that sheet's shipment column
does say `2026-12-18`.

`@99` rebuilds all 24 Build Matrix lines from the authoritative POM planning
workbook (`POM_NMB_NPI Build plan and Status update_20261204`): `X4151 EVT_BM &
REQ Rev03` (3 Dec), `X4152 EVT_BM & REQ` (4 Dec) and `X4026 EVT_BM & REQ Rev03`
(20 Nov), cross-checked against the `NPI` status sheet. Every line takes the
workbook's APN & revision, 7E code, part set (pillow, cover + insert, impeller
+ hub tape, FPC, screw, foam, seal tape, and the pull tab and bushing where the
sheet lists them) and its planned volumes, so each line's Total equals the
workbook's planned pcs (X4151 `8627.2`, X4152 `9758.4`, X4026 `2814.4`).
Shipment counts include the EE/EM/SC quantity in REL; SAT/MBO, IQC/IPQC, QA test
and DOE map to the production bucket, and the workbook's 20 % loss allowance
becomes `estYieldLoss`, the balancing quantity that lifts each line to its
planned total.
X4152 keeps its `12-15` MIH for ME11–ME13 and `2027-01-15` for ME14–ME16. This
supersedes the earlier document-derived edits: the POM workbook keeps the
ED-bake pillow notes, the Boyd thicker foam (X4151 ME14, X4026 ME14) and the
ME11 Lotes / ME12–ME13 Memtech / ME14 Anjie part split.

`@98` reverts the Config-pair merge: every line keeps its own row and the
Config · Side cell reads `ME11 · RHS` again. Everything else (`@96`) stays.
`@97` had printed the Config once per pair in a cell spanning both rows, with
the `LHS` and `RHS` labels stacked beneath it as that pair's edit buttons.

`@96` removes the always-empty **FDB** part column from the Build Matrix (nine
parts remain, and the row dialog now asks for nine fields), and orders the rows
**Left before Right, then Config** by default: every LHS line first, then every
RHS line, each block sorted by Config. The sort toggle still switches to
Config × Side. The Ship Req. breakdown also wraps between its `FBU` / `Main` /
`REL` segments so the column keeps its compact width, and the roster
"no email" reminder now arrives as a single toast instead of a permanent banner.

`@95` rebuilds the Build Matrix rows for **X4151**, **X4152** and **X4026**
from the NPI Fan Build Matrix Analysis: all 24 lines take their APN & revision,
7E code, vendor assignments (pillow, cover, insert, impeller, FPC, screw/bushing,
tape/foam, seal stock) and FBU / Main target volumes straight from the document,
X4152 ME12–ME16 FATP MIH moves from 2026-12-15 to 2026-12-29 / 2027-01-15, and
the thick-foam rows are replaced with the standard `875-14134` POR foam. The
document's yield table, FY/UPH/efficiency figures and process notes are
deliberately not applied — they belong to production records, not the seed
matrix.

`@94` shows the quantities behind the Build Matrix **Ship Req.** column: the
cell reads the total first, then `FBU … · Main … · REL …` beneath it, the header
carries a small `FBU · Main · REL` hint, and the totals row sums all three
alongside the total — in the same single cell, so the columns line up again. It
also folds the **FATP MIH** date and the **MIH Status** badge into one column
(date on the first line, badge beneath it) and drops the empty `MIH Status`
total cell left behind by the earlier fold.

`@93` adds **Gate Sign-Off row management**: Add Criterion opens a small named
dialog (Cancel / Save criterion) and appends the criterion unchecked to every
selected line; Delete Criterion removes that position from every selected line,
keeping the arrays aligned for the positional tick logic; Add Row appends a
sign-off role and Delete Row removes one. Both deletions are refused when the
gate is Approved, and deleting a checked criterion or a signed approver asks
first. It also folds the Build Matrix `FBU` / `Main` / `REL` columns into a
single **Ship Req.** column. All new text carries en/th/ja i18n keys.

`@92` adds **Build Matrix “Copy line”** (duplicate a line prefilled with all
fields — twin-first side, else next ME## — Save copy appends a new row with gate
records), **Projects & Matrix search + sort-by-side** (input filters programs and
lines by model/family/customer/vendor/config/side/APN/code7E/parts, clear button,
toggle Config×Side ↔ Side×Config, global freeze applies), and applies the
column-freeze toggle to the Projects matrix table. All new text carries en/th/ja
i18n keys.

`@90` labels each Cpk matrix column with its config and side as one token
(`MP11R`, not `MP11 × RHS`) and makes that header the delete control behind the
existing confirmation dialog. It also adds the matching row delete: clicking a
variable's label asks first, then removes every reading for that spec while the
Master Specification and its limits stay.

`@82` removes the hand-written utility fallback from the page shells: the
compiled `Styles.html` now ships every class the views name, so `Index.html` and
`build_local_preview.py` no longer carry a mirrored copy of those rules (the
utility-coverage test enforces it). It also turns Cpk column delete from a
hidden view state into a permanent delete behind a confirmation modal that names
how many readings will go; the Master Specs and their limits stay.

`@81` fixes a Cpk matrix render crash when readings produce family sections by
preserving each section's Model × Stage headings.

`@66` scopes hidden Cpk columns to the workbook that made them (with a restore-all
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
Before any live release, including a manual `clasp deploy`, run `npm run predeploy`
(`tools/predeploy-check.mjs`). It stops unless `.clasp.json` targets the project
above and `clasp deployments` lists only `@HEAD` and the live deployment at the
version and build in this file. `tools/deploy.sh` runs it before push.
Never `clasp deploy` a second web app: a new deployment means a new URL, and both
of the pins above would go stale.

As of 2026-12-08 the project also held eight version-pinned deployments
(`@83`–`@89`, plus a second `@82`), and `tools/deploy.sh` stopped at its
preflight until those were pruned. They are no longer listed: as of
2026-12-14 `clasp deployments` shows only `@HEAD` and the live deployment
(`@136`), so the `tools/deploy.sh` preflight passes again. Releases `@90`
onward shipped by deploying straight to the pinned deployment
(`clasp deploy --deploymentId … --versionNumber N`), which skips that
preflight.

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
