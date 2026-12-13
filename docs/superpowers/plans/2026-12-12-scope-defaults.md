# Scope Defaults Remember Last Selection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Cpk import modal's Default Fallback Scope bar (Model/Phase/Side/Config) and Pipeline Mode start from the user's last-used values, persisted per browser in `localStorage`, instead of reseeding on every open.

**Architecture:** In `CpkImportPipelineModal` (`Part4_ViewsB.html`), lazy-init the existing `defaults`/`importMode` state from a `ffm-cpk-import-defaults` localStorage JSON entry (validated against the known option lists, falling back to today's prop seeding), and save on every state change via a `try/catch`-wrapped effect — the same pattern as `ffm-theme`/`ffm-freeze-first-column` in `Part2_App.html`.

**Tech Stack:** Vanilla JSX-in-HTML parts (`Part4_ViewsB.html`), esbuild bundle, Node guard tests (`tools/test-*.mjs`), LocalPreview via `python -m http.server`.

**Spec:** `docs/superpowers/specs/2026-12-12-scope-defaults-design.md`

## Global Constraints

- Work only in worktree `D:\@DEV Projects\GAS_FFM_CLONE_scope-defaults`, branch `task/scope-defaults`; precise `git add` of named files only, never `-A`.
- After any source change: `npm run build`, then `npm run preview`, then `npm test` (AGENTS.md build order). Generated artifacts (`Bundle.html`, `LocalPreview.html`, `Styles.html` if it changes) travel with the source change.
- No new user-visible strings, therefore no i18n edits. No server/workspace changes. Global header scope is out of scope.
- Deploy (@124) only if the user asks after the commit.

## Review Focus

- **Stored phase no longer in `PHASE_ORDER`** — a stale value would leave the Phase select showing the wrong/blank option. Expected: fall back to prop seeding. Pinned by guard-test validation assertion + browser check.
- **`localStorage` unavailable** (GAS sandbox, private mode, quota) — modal must still open and work. Expected: all access inside `try/catch`, same as `ffm-theme`. Pinned by guard-test assertions on the wrapped access.
- **Corrupt/non-JSON stored value** — `JSON.parse` throw. Expected: reader returns `{}` and seeding proceeds as first run. Pinned by guard-test assertion on the parse guard.
- **Stored `importMode: 'replace'` restored on next open** — the destructive mode persists by design ("latest changing"); it stays visible in the dropdown, and first-run default remains `'upsert'`. Pinned by guard-test validation assertion.
- **Memory overrides a since-changed global scope** — intended semantics; the bar shows the values and any edit overwrites memory. Browser check confirms the edit path still saves.

---

### Task 1: Remember last Cpk import defaults

**Files:**
- Modify: `Part4_ViewsB.html` (helper above line 4297; state lines 4307–4313)
- Create: `tools/test-scope-defaults.mjs`
- Artifact: `Bundle.html`, `LocalPreview.html` (regenerated; `Styles.html` only if it changes)

**Interfaces:**
- Consumes: existing props `defaultModel`/`defaultPhase`/`defaultSide` on `CpkImportPipelineModal`, global `PHASE_ORDER`, `handleDefaultChange(key, value)` (unchanged).
- Produces: const `CPK_IMPORT_DEFAULTS_KEY = 'ffm-cpk-import-defaults'`; helper `readStoredCpkImportDefaults()` returning a plain object (`{}` on any failure).

- [ ] **Step 1: Write the failing guard test**

Create `tools/test-scope-defaults.mjs`:

```js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(ROOT, 'Part4_ViewsB.html'), 'utf8').replace(/\r\n/g, '\n');
const modal = src.slice(src.indexOf('function CpkImportPipelineModal('));

// Storage key + reader with parse guard and try/catch
assert.match(src, /CPK_IMPORT_DEFAULTS_KEY\s*=\s*'ffm-cpk-import-defaults'/);
assert.match(modal, /localStorage\.getItem\(CPK_IMPORT_DEFAULTS_KEY\)/);
assert.match(modal, /JSON\.parse\(/);
assert.match(modal, /try\s*\{[^}]*localStorage\.getItem/s);

// Lazy-init reads storage into both states
assert.match(modal, /const \[defaults, setDefaults\] = useState\(\(\) => \{/);
assert.match(modal, /const \[importMode, setImportMode\] = useState\(\(\) => \{/);

// Validation of stored values against the known option lists
assert.match(modal, /PHASE_ORDER\.includes\(stored\.phase\)/);
assert.match(modal, /\['RHS', 'LHS', 'Single'\]\.includes\(stored\.side\)/);
assert.match(modal, /\['upsert', 'replace'\]\.includes\(stored\.importMode\)/);

// First-run prop seeding retained as fallback
assert.match(modal, /defaultModel \|\| 'X4151'/);
assert.match(modal, /defaultPhase \|\| 'EVT'/);
assert.match(modal, /defaultSide \|\| 'RHS'/);
assert.match(modal, /: 'ME11'/);
assert.match(modal, /: 'upsert'/);

// Save effect writes both slices, storage-guarded
assert.match(modal, /localStorage\.setItem\(CPK_IMPORT_DEFAULTS_KEY,/);
assert.match(modal, /\}, \[defaults, importMode\]\);/);

console.log('PASS scope defaults source invariants');
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `node tools/test-scope-defaults.mjs`
Expected: FAIL (assertion on `CPK_IMPORT_DEFAULTS_KEY` — nothing implemented yet).

- [ ] **Step 3: Implement in `Part4_ViewsB.html`**

Immediately above `function CpkImportPipelineModal({` (line 4297), add:

```js
// Cpk import bar defaults are a per-browser preference, like the theme: the
// last Model/Phase/Side/Config + Pipeline Mode used wins over the prop seeding
// from the global scope, so the next import opens where the last one left off.
const CPK_IMPORT_DEFAULTS_KEY = 'ffm-cpk-import-defaults';

const readStoredCpkImportDefaults = () => {
  try {
    const raw = localStorage.getItem(CPK_IMPORT_DEFAULTS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    return {};
  }
};
```

Replace the two state declarations (lines 4307–4313) with lazy initializers + save effect:

```js
  const [defaults, setDefaults] = useState(() => {
    const stored = readStoredCpkImportDefaults();
    return {
      model: typeof stored.model === 'string' && stored.model.trim() ? stored.model : defaultModel || 'X4151',
      phase: PHASE_ORDER.includes(stored.phase) ? stored.phase : defaultPhase || 'EVT',
      side: ['RHS', 'LHS', 'Single'].includes(stored.side) ? stored.side : defaultSide || 'RHS',
      config: typeof stored.config === 'string' && stored.config.trim() ? stored.config : 'ME11'
    };
  });
  const [importMode, setImportMode] = useState(() => {
    const stored = readStoredCpkImportDefaults();
    return ['upsert', 'replace'].includes(stored.importMode) ? stored.importMode : 'upsert';
  });

  useEffect(() => {
    try {
      localStorage.setItem(CPK_IMPORT_DEFAULTS_KEY, JSON.stringify({ ...defaults, importMode }));
    } catch (e) {}
  }, [defaults, importMode]);
```

Do not touch `handleDefaultChange`, the bar JSX, or props. Note the effect also fires on mount, persisting the seeded values — desired: seeding becomes the first memory.

- [ ] **Step 4: Run the guard test, build, preview, full suite**

Run: `node tools/test-scope-defaults.mjs`
Expected: PASS (`PASS scope defaults source invariants`).

Run: `npm run build`, then `npm run preview`, then `npm test`
Expected: all green (68 test files now; digest changes).

- [ ] **Step 5: Browser-verify in LocalPreview (worktree)**

Serve the worktree: `python -m http.server 8772 --bind 127.0.0.1` in the worktree (background), open `http://127.0.0.1:8772/LocalPreview.html`, navigate to the Cpk view and open the import modal:
1. Change Model to `X3082`, Phase to `DVT`, Side to `LHS`, Config to `ME13`, Pipeline Mode to `Replace uploaded scope`. Close the modal.
2. Reopen → all five values restored. (Screenshot.)
3. Reload the page, reopen the modal → still restored (proves `localStorage`, not just state).
4. Clear `ffm-cpk-import-defaults` via evaluate, reopen → first-run seeding from global scope/fallbacks returns.
5. Stop the server, close the tab.

- [ ] **Step 6: Commit**

```bash
git add Part4_ViewsB.html Bundle.html LocalPreview.html tools/test-scope-defaults.mjs docs/superpowers/specs/2026-12-12-scope-defaults-design.md docs/superpowers/plans/2026-12-12-scope-defaults.md
git commit -m "feat: remember last Cpk import defaults"
```

(Add `Styles.html` to the add list only if `git status` shows it modified.)
