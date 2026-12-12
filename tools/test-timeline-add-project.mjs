import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const part3Src = readFileSync(ROOT + '/Part3_ViewsA.html', 'utf8').replace(/\r\n/g, '\n');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${label}`);
}

// The Build Timeline program header: start at its comment so the phaseLabel
// occurrences in other views do not confuse the placement checks.
const headerStart = part3Src.indexOf('Program Header Row');
assert.ok(headerStart !== -1, 'Build Timeline program header row not found');
const headerBlock = part3Src.slice(headerStart, headerStart + 4000);

check('the timeline header carries an Add Project button beside the program name', () => {
  assert.ok(headerBlock.includes('data-testid="timeline-add-project"'), 'no timeline-add-project button in the program header');
  assert.ok(part3Src.includes('data-testid="timeline-add-project"'), 'timeline-add-project button missing from Part3');
});

check('the button sits immediately after the program-name span and before the customer', () => {
  const nameIdx = headerBlock.indexOf('{project.model} · {phaseLabel(project.phase)}');
  const btnIdx = headerBlock.indexOf('data-testid="timeline-add-project"');
  const customerIdx = headerBlock.indexOf('{project.customer}');
  assert.ok(nameIdx !== -1, 'program-name span not found in the header');
  assert.ok(btnIdx !== -1, 'Add Project button not found in the header');
  assert.ok(customerIdx !== -1, 'customer span not found in the header');
  assert.ok(btnIdx > nameIdx, 'button is not after the program name');
  assert.ok(btnIdx < customerIdx, 'button is not before the customer');
});

check('the button opens the Add Project flow through onAddProject', () => {
  const btnIdx = headerBlock.indexOf('data-testid="timeline-add-project"');
  const snippet = headerBlock.slice(Math.max(0, btnIdx - 200), btnIdx + 600);
  assert.ok(snippet.includes('onClick={onAddProject}'), 'button does not call onAddProject');
});

check('the button only renders when an Add Project handler is available', () => {
  const btnIdx = headerBlock.indexOf('data-testid="timeline-add-project"');
  const snippet = headerBlock.slice(Math.max(0, btnIdx - 200), btnIdx);
  assert.ok(snippet.includes('{onAddProject && ('), 'button is not gated on onAddProject');
});

check('BuildTimelineGanttView receives the onAddProject prop', () => {
  assert.ok(part3Src.includes('onAddProject={onAddProject}'), 'internal mount does not forward onAddProject');
});

console.log(`\ntest-timeline-add-project: ${passed} checks passed`);
