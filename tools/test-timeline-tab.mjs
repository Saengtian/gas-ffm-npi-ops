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

// The `case 'projects':` branch of the app's view switch.
const caseStart = appSrc.indexOf("case 'projects':");
const caseEnd = appSrc.indexOf("case 'tasks':", caseStart);
assert.ok(caseStart !== -1 && caseEnd > caseStart, "case 'projects' slice not found");
const projectsCaseSrc = appSrc.slice(caseStart, caseEnd);

check('the rail no longer carries a standalone timeline entry', () => {
  assert.ok(!/id: 'timeline', label: t\('nav\.timeline'\)/.test(appSrc), 'nav still lists Build Timeline');
  assert.ok(!appSrc.includes("case 'timeline':"), "the switch still has a 'timeline' case");
});

check("switchView('timeline') lands on Projects & Matrix, Timeline tab", () => {
  assert.ok(appSrc.includes("view === 'timeline'"), 'switchView does not special-case the timeline');
  assert.ok(appSrc.includes("setActiveView('projects')"), 'switchView does not route to projects');
  assert.ok(appSrc.includes('onSwitchView={switchView}'), 'views still receive the raw setActiveView');
});

check("case 'projects' hands the embedded Gantt its props", () => {
  for (const prop of [
    'activeTab={projectsTab}',
    'onTabChange={setProjectsTab}',
    'onOpenTask={handleOpenTask}',
    'onReschedule',
    'onRealignSchedules={handleRealignSchedules}'
  ]) {
    assert.ok(projectsCaseSrc.includes(prop), `case 'projects' no longer passes ${prop}`);
  }
  assert.ok(!projectsCaseSrc.includes('stageSubtasks'), "case 'projects' still passes stageSubtasks");
  assert.ok(!projectsCaseSrc.includes('onOpenSubtasks'), "case 'projects' still passes onOpenSubtasks");
});

check('ProjectsMatrixView renders the Gantt behind its Timeline tab', () => {
  assert.ok(matrixSrc.includes('<BuildTimelineGanttView'), 'the matrix view never renders the Gantt');
  assert.ok(matrixSrc.includes('nav.buildMatrix'), 'the Build Matrix tab label is missing');
  assert.ok(matrixSrc.includes('nav.timeline'), 'the Timeline tab label is missing');
  assert.ok(matrixSrc.includes("projectsTab === 'timeline'"), 'the tab switch is not wired');
});

check('nav.buildMatrix is translated in all three languages', () => {
  const count = dataSrc.split("'nav.buildMatrix'").length - 1;
  assert.equal(count, 3, `expected 3 locale entries for nav.buildMatrix, found ${count}`);
});

console.log(`${passed} checks passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
