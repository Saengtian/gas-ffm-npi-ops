import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(ROOT, 'Part4_ViewsB.html'), 'utf8').replace(/\r\n/g, '\n');
const modal = src.slice(src.indexOf('function CpkImportPipelineModal('));

// Storage key + reader with parse guard and try/catch (helper sits above the modal)
assert.match(src, /CPK_IMPORT_DEFAULTS_KEY\s*=\s*'ffm-cpk-import-defaults'/);
assert.match(src, /const readStoredCpkImportDefaults = \(\) => \{/);
assert.match(src, /localStorage\.getItem\(CPK_IMPORT_DEFAULTS_KEY\)/);
assert.match(src, /JSON\.parse\(/);
assert.match(src, /try\s*\{[^}]*localStorage\.getItem/s);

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
