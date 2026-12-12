# Scope defaults remember last selection — design (2026-12-12)

## Intent

In the Cpk import modal (`CpkImportPipelineModal`, `Part4_ViewsB.html`), the
**Default Fallback Scope** bar (Default Model / Phase / Side / Config) and the
**Pipeline Mode** selector reseed on every open from the global header scope
(or hard-coded `X4151 / EVT / RHS / ME11 / upsert`). Values the user just typed
are lost when the modal closes. User request: "Default value is the latest
changing" — the next open should start from the last values used.

## Goals

- Remember the last-used `model`, `phase`, `side`, `config`, and `importMode`
  of the Cpk import modal **in the current browser**, and seed the bar from
  them on the next open (including after a page reload).
- First run (nothing stored) behaves exactly as today: seed from the existing
  props (`defaultModel`/`defaultPhase`/`defaultSide`) and fallbacks
  (`X4151`, `EVT`, `RHS`, `ME11`, `upsert`).

## Non-goals

- The global header scope (Portfolio/Family/Model/Phase/Process/Side +
  period) is **not** persisted — explicitly out of scope per user pick.
- No server-side storage, no per-user preferences, no workspace slice.
  Preferences are per-browser, like theme/language.
- No new UI strings; therefore no i18n changes.

## Approaches considered

- **A. `localStorage` per browser (chosen).** Lazy-init modal state from a
  `ffm-cpk-import-defaults` JSON entry; save on change via effect. Matches the
  existing `ffm-theme` / `ffm-language` / `ffm-freeze-first-column` pattern
  (persists in both GAS and preview). User picked this.
- **B. Server workspace slice.** Rejected: the workspace is shared by all
  users, so one person's last Cpk defaults would silently become everyone's.
- **C. Per-user server preferences.** Rejected: no per-user store exists;
  building one for two dropdowns is overkill.

## Design

Component: `CpkImportPipelineModal` in `Part4_ViewsB.html` (state at
lines 4307–4313, bar UI at 4478–4535).

- Storage key: `ffm-cpk-import-defaults`, JSON
  `{ model, phase, side, config, importMode }`.
- **Lazy init:** `defaults` initial state = stored values merged over the
  current prop seeding; `importMode` initial state = stored value when valid,
  else `'upsert'`.
- **Validation on read:** `phase` must be in `PHASE_ORDER`; `side` in
  `{RHS, LHS, Single}`; `importMode` in `{upsert, replace}`; `model`/`config`
  non-empty strings. Invalid/missing fields fall back to today's seeding.
  Stale-but-valid values (e.g. a phase that no longer exists upstream) are
  handled by this same check — the two selects only offer known values, and
  free-text fields accept any string.
- **Save:** a `useEffect` on `[defaults, importMode]` writes the JSON,
  wrapped in `try/catch` (storage may be unavailable). Because
  `handleDefaultChange` already routes every bar edit through `setDefaults`,
  saving on state change covers all five fields with no new handlers.
- **Precedence:** stored values win over prop seeds. Props remain the
  first-run fallback only. This is the literal meaning of "default value is
  the latest changing": after first use, the bar's own history is the default.
- Behavior with a parsed payload is unchanged: `handleDefaultChange` still
  re-runs analysis with the new defaults; persistence is orthogonal.

## Verification

- New guard test `tools/test-scope-defaults.mjs` (source-string assertions in
  the house style): storage key read in a lazy initializer and written in an
  effect; validation lists present; prop-seed fallbacks retained.
- `npm run build` → `npm run preview` → `npm test` (full suite green).
- Browser (LocalPreview): open Cpk import modal, change Model/Phase/Side/
  Config/Pipeline Mode, close, reopen → values restored; reload page, reopen
  → still restored; clear storage → first-run seeding back to global scope.
- Commit on `task/scope-defaults` with generated artifacts travelling
  (`Bundle.html`, `Styles.html` if changed, `LocalPreview.html` if drift
  requires). Deploy (@124) only when the user asks.
