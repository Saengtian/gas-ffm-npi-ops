import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataSrc = readFileSync(ROOT + '/Part1_Data.html', 'utf8').replace(/\r\n/g, '\n');
const viewsSrc = readFileSync(ROOT + '/Part3_ViewsA.html', 'utf8').replace(/\r\n/g, '\n');
const appSrc = readFileSync(ROOT + '/Part2_App.html', 'utf8').replace(/\r\n/g, '\n');

let passed = 0;
let failed = 0;
function check(label, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok - ${label}`);
  } catch (error) {
    failed += 1;
    console.log(`not ok - ${label}: ${error.message}`);
  }
}

// The Projects & Matrix view, from its signature to the Gantt's.
const matrixStart = viewsSrc.indexOf('function ProjectsMatrixView(');
const ganttStart = viewsSrc.indexOf('function BuildTimelineGanttView(');
assert.ok(matrixStart !== -1 && ganttStart > matrixStart, 'view slices not found');
const matrixSrc = viewsSrc.slice(matrixStart, ganttStart);

// `switchView` is a small block near the top of the app component.
const switchStart = appSrc.indexOf('const switchView = (view) =>');
const switchSrc = appSrc.slice(switchStart, switchStart + 600);
assert.ok(switchStart !== -1, 'switchView was not found');

// The `case 'projects':` branch of the app's view switch.
const caseStart = appSrc.indexOf("case 'projects':");
const caseEnd = appSrc.indexOf("case 'tasks':", caseStart);
assert.ok(caseStart !== -1 && caseEnd > caseStart, "case 'projects' slice not found");
const projectsCaseSrc = appSrc.slice(caseStart, caseEnd);

// The rail's Record group.
const navStart = appSrc.indexOf('const navGroups = [');
const navSrc = appSrc.slice(navStart, appSrc.indexOf('];', navStart) + 2);
assert.ok(navStart !== -1, 'navGroups was not found');

check('the ledger is a Projects & Matrix tab, not a nav view', () => {
  assert.ok(matrixSrc.includes('<SignOffLedgerView'), 'Projects & Matrix never renders the ledger');
  assert.ok(matrixSrc.includes("projectsTab === 'ledger'"), 'the ledger tab is not wired');
  assert.ok(!appSrc.includes('case \'ledger\':'), "the app still has a case 'ledger'");
  assert.ok(!navSrc.includes("'ledger'"), 'the rail still exposes the ledger');
  assert.ok(!appSrc.includes('ledger: t(\'nav.ledger\')'), 'viewTitles still lists the ledger');
});

check('the ledger tab uses the translated Sign-off Ledger label', () => {
  assert.ok(matrixSrc.includes("tr('nav.ledger')"), 'the tab label is not translated');
  const count = dataSrc.split("'nav.ledger':").length - 1;
  assert.equal(count, 3, `expected 3 locale entries for nav.ledger, found ${count}`);
});

check('the ledger tab receives the scoped gate records and programs', () => {
  assert.ok(matrixSrc.includes('gateRecords={gateRecords}'), 'the tab no longer passes gate records');
  assert.ok(matrixSrc.includes('projects={projects}'), 'the tab no longer passes programs');
  assert.ok(projectsCaseSrc.includes('gateRecords={scopedGateRecords}'), 'the app no longer scopes gate records');
  assert.ok(projectsCaseSrc.includes('projects={scopedProjects}'), 'the app no longer scopes programs');
});

check('an active ledger tab survives the tab fallback and the view switch', () => {
  assert.ok(matrixSrc.includes("activeTab === 'ledger'"), 'an active ledger tab would fall back to Build Matrix');
  assert.ok(switchSrc.includes("view === 'ledger'"), "switchView does not accept 'ledger'");
  assert.ok(switchSrc.includes("'ledger'"), 'switchView never selects the ledger tab');
});

check('the Record group keeps only Program Setup, Cpk and Costs', () => {
  assert.ok(
    navSrc.includes("ids: ['setup', 'cpk', 'costs']"),
    'the Record group ids were not updated'
  );
});

console.log(`${passed} checks passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
