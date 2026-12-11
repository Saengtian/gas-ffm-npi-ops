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

const matrixStart = viewsSrc.indexOf('function ProjectsMatrixView(');
const ganttStart = viewsSrc.indexOf('function BuildTimelineGanttView(');
assert.ok(matrixStart !== -1 && ganttStart > matrixStart, 'view slices not found');
const matrixSrc = viewsSrc.slice(matrixStart, ganttStart);

const switchStart = appSrc.indexOf('const switchView = (view) => {');
assert.ok(switchStart !== -1, 'switchView not found');
const switchSrc = appSrc.slice(switchStart, switchStart + 400);

const navStart = appSrc.indexOf('const navigateToGate = (');
assert.ok(navStart !== -1, 'navigateToGate not found');
const navSrc = appSrc.slice(navStart, navStart + 500);

const gateViewStart = appSrc.indexOf('const gateDossierView =');
const gateViewEnd = appSrc.indexOf('\n  return (', gateViewStart);
assert.ok(gateViewStart !== -1 && gateViewEnd > gateViewStart, 'gateDossierView slice not found');
const gateViewSrc = appSrc.slice(gateViewStart, gateViewEnd);

const caseStart = appSrc.indexOf("case 'projects':");
const caseEnd = appSrc.indexOf("case 'tasks':", caseStart);
assert.ok(caseStart !== -1 && caseEnd > caseStart, "case 'projects' slice not found");
const projectsCaseSrc = appSrc.slice(caseStart, caseEnd);

const groupsStart = appSrc.indexOf('const navGroups = [');
const groupsEnd = appSrc.indexOf('];', groupsStart);
assert.ok(groupsStart !== -1 && groupsEnd > groupsStart, 'navGroups slice not found');
const navGroupsSrc = appSrc.slice(groupsStart, groupsEnd);

const titlesStart = appSrc.indexOf('const viewTitles = {');
const titlesEnd = appSrc.indexOf('};', titlesStart);
assert.ok(titlesStart !== -1 && titlesEnd > titlesStart, 'viewTitles slice not found');
const viewTitlesSrc = appSrc.slice(titlesStart, titlesEnd);

check('Gate Sign-Off renders as the fourth Build Plan & Status tab', () => {
  assert.ok(matrixSrc.includes('gateView'), 'the view does not accept a gate dossier');
  assert.ok(matrixSrc.includes("projectsTab === 'gate'"), 'the gate tab is not wired');
  assert.ok(matrixSrc.includes("tr('nav.gates')"), 'the tab does not reuse the Gate Sign-Off label');
  assert.ok(matrixSrc.includes('gateBadge'), 'the tab does not show the pending sign-off count');
  assert.ok(
    matrixSrc.includes("activeTab === 'gate'") ||
      matrixSrc.includes("activeTab === 'timeline' || activeTab === 'dependency'"),
    'an active gate tab would fall back to Build Matrix'
  );
});

check('the Gate Sign-Off workspace keeps its full dossier wiring', () => {
  assert.ok(gateViewSrc.includes('<GateSignOffView'), 'the gate dossier is not built');
  assert.ok(gateViewSrc.includes('projects={scopedProjects}'), 'the dossier lost the scoped projects');
  assert.ok(gateViewSrc.includes('onOpenGate={navigateToGate}'), 'gate cells no longer re-open the dossier');
  assert.ok(gateViewSrc.includes('onSelectTask='), 'the dossier lost task selection');
  assert.ok(projectsCaseSrc.includes('gateView={gateDossierView}'), 'the tab is not handed the dossier');
  assert.ok(projectsCaseSrc.includes('gateBadge={globalStats.pendingSignOffs}'), 'the badge count is not passed');
});

check('every gate entry point lands on the tab instead of a nav view', () => {
  assert.ok(switchSrc.includes("view === 'gates'"), "switchView('gates') is not rerouted");
  assert.ok(switchSrc.includes("view === 'gates' ? 'gate'"), 'switchView does not select the gate tab');
  assert.ok(navSrc.includes("setProjectsTab('gate')"), 'navigateToGate does not select the gate tab');
  assert.ok(navSrc.includes("setActiveView('projects')"), 'navigateToGate does not open Build Plan & Status');
});

check('Gate Sign-Off is gone from the navigation rail', () => {
  assert.ok(!appSrc.includes("id: 'gates'"), 'the gates nav item still exists');
  assert.ok(
    navGroupsSrc.includes("ids: ['actions', 'tasks', 'feedback']"),
    'the Decide group still lists Gate Sign-Off'
  );
  assert.ok(!viewTitlesSrc.includes('gates:'), 'viewTitles still has a gates title');
  assert.ok(!appSrc.includes("case 'gates':"), "the old case 'gates' branch still exists");
});

check('the tab label is translated in all three locales', () => {
  const count = dataSrc.split("'nav.gates':").length - 1;
  assert.equal(count, 3, `expected 3 locale entries for nav.gates, found ${count}`);
});

console.log(`${passed} checks passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
