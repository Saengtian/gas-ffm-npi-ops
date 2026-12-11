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

// The Gate Sign-Off view, from its signature to the next top-level function.
const gateStart = viewsSrc.indexOf('function GateSignOffView(');
const gateEnd = viewsSrc.indexOf('\nfunction ', gateStart + 1);
assert.ok(gateStart !== -1 && gateEnd > gateStart, 'GateSignOffView slice not found');
const gateSrc = viewsSrc.slice(gateStart, gateEnd);

// The `case 'projects':` branch of the app's view switch.
const caseStart = appSrc.indexOf("case 'projects':");
const caseEnd = appSrc.indexOf("case 'tasks':", caseStart);
assert.ok(caseStart !== -1 && caseEnd > caseStart, "case 'projects' slice not found");
const projectsCaseSrc = appSrc.slice(caseStart, caseEnd);

check('the dependency matrix is a Projects & Matrix tab, not a Gate Sign-Off section', () => {
  assert.ok(matrixSrc.includes('<GateWorkstreamMatrix'), 'the matrix view never renders the dependency matrix');
  assert.ok(matrixSrc.includes("projectsTab === 'dependency'"), 'the dependency tab is not wired');
  assert.ok(!gateSrc.includes('<GateWorkstreamMatrix'), 'Gate Sign-Off still renders the dependency matrix');
  assert.ok(!gateSrc.includes('showMatrix'), 'Gate Sign-Off still keeps the collapsible matrix state');
});

check('the dependency tab uses the translated Portfolio Dependency Matrix title', () => {
  assert.ok(matrixSrc.includes("tr('gate.matrixTitle')"), 'the tab label is not translated');
  const count = dataSrc.split("'gate.matrixTitle'").length - 1;
  assert.equal(count, 3, `expected 3 locale entries for gate.matrixTitle, found ${count}`);
});

check('the embedded matrix receives the same scope and gate data as the Gantt', () => {
  for (const prop of [
    'projects={projects}',
    'gateRecords={gateRecords}',
    'globalSide={globalSide}',
    'scheduleOverrides={scheduleOverrides}',
    'onOpenGate={onOpenGate}'
  ]) {
    assert.ok(matrixSrc.includes(prop), `the dependency tab no longer passes ${prop}`);
  }
  for (const prop of ['activeTab={projectsTab}', 'onTabChange={setProjectsTab}']) {
    assert.ok(projectsCaseSrc.includes(prop), `case 'projects' no longer passes ${prop}`);
  }
});

check('the app maps the active tab through to dependency', () => {
  assert.ok(projectsCaseSrc.includes('activeTab={projectsTab}'), 'the active tab is no longer controlled');
  assert.ok(
    matrixSrc.includes("activeTab === 'dependency'"),
    'an active dependency tab would fall back to Build Matrix'
  );
});

console.log(`${passed} checks passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
