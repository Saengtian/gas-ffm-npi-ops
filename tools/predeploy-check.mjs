/**
 * Pre-deploy check for a live Apps Script release.
 *
 * Run this before any `clasp deploy` (tools/deploy.sh runs it before push).
 * It fails unless:
 *   - .clasp.json targets the Apps Script project in docs/deployment.md;
 *   - `clasp deployments` lists the live deployment at the recorded version
 *     and build from docs/deployment.md;
 *   - only @HEAD and that live deployment exist.
 *
 * Usage: node tools/predeploy-check.mjs   (or: npm run predeploy)
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function fail(message) {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

function docCell(markdown, label) {
  const row = markdown.split(/\r?\n/).find((line) => line.startsWith(`| ${label} |`));
  return row ? (row.match(/`([^`]+)`/) || [])[1] || '' : '';
}

let doc;
try {
  doc = readFileSync(join(ROOT, 'docs', 'deployment.md'), 'utf8');
} catch (error) {
  fail(`cannot read docs/deployment.md: ${error.message}`);
}
const versionRow = doc.match(/^\|\s*Version\s*\|\s*`@(\d+)`[^|\n]*build\s*`([0-9a-f]+)`/m);
const expected = {
  deploymentId: docCell(doc, 'Deployment ID'),
  scriptId: docCell(doc, 'Apps Script project'),
  version: versionRow ? versionRow[1] : '',
  build: versionRow ? versionRow[2] : ''
};
if (!expected.deploymentId || !expected.scriptId || !expected.version || !expected.build) {
  fail(
    'docs/deployment.md must have Deployment ID and Apps Script project rows and a Version row with `@N` and build `<digest>`.'
  );
}

let claspConfig;
try {
  claspConfig = JSON.parse(readFileSync(join(ROOT, '.clasp.json'), 'utf8'));
} catch (error) {
  fail(`cannot read .clasp.json: ${error.message}`);
}
if (claspConfig.scriptId !== expected.scriptId) {
  fail(
    `.clasp.json targets Apps Script project ${claspConfig.scriptId || '(none)'}, but docs/deployment.md names ${expected.scriptId}. Refusing to continue.`
  );
}
console.log(`PASS clasp target matches docs/deployment.md (Apps Script project ${expected.scriptId})`);

// Use the shell on Windows so clasp.cmd is found the way a terminal finds it.
const result = spawnSync('clasp', ['deployments'], {
  cwd: ROOT,
  encoding: 'utf8',
  shell: process.platform === 'win32'
});
const claspOutput = `${result.stdout || ''}${result.stderr || ''}`;
if (result.error || result.status !== 0) {
  fail(
    `'clasp deployments' failed${result.error ? `: ${result.error.message}` : ''}.` +
      (claspOutput.trim() ? `\n${claspOutput.trim()}` : '')
  );
}

const deployments = [];
for (const rawLine of claspOutput.split(/\r?\n/)) {
  const line = rawLine.trim();
  if (!line.startsWith('- ')) continue;
  const match = line.match(/^-\s+(\S+)\s+@(\S+)(?:\s+-\s+(.*))?$/);
  if (!match) fail(`cannot read clasp deployments line: ${line}`);
  deployments.push({ id: match[1], version: match[2], description: match[3] || '', line });
}
if (deployments.length === 0) {
  fail(`'clasp deployments' listed no deployments.\n${claspOutput.trim()}`);
}

const live = deployments.find((entry) => entry.id === expected.deploymentId);
if (!live) {
  fail(
    `live deployment ${expected.deploymentId} (from docs/deployment.md) is not in clasp deployments; found: ${deployments
      .map((entry) => `${entry.id} (@${entry.version})`)
      .join(', ')}`
  );
}
if (live.version !== expected.version) {
  fail(
    `live deployment ${expected.deploymentId} serves @${live.version}, but docs/deployment.md records @${expected.version}.`
  );
}
const liveBuild = (live.description.match(/Build\s+([0-9a-f]+)\b/i) || [])[1] || '';
if (!liveBuild) {
  fail(`live deployment ${expected.deploymentId} has no Build digest in its description: ${live.line}`);
}
if (liveBuild !== expected.build) {
  fail(
    `live deployment ${expected.deploymentId} serves build ${liveBuild}, but docs/deployment.md records build ${expected.build}.`
  );
}
const heads = deployments.filter((entry) => entry.version === 'HEAD');
if (heads.length !== 1) {
  fail(`clasp deployments must list exactly one @HEAD deployment; found ${heads.length}.`);
}
const unexpected = deployments.filter((entry) => entry.id !== expected.deploymentId && entry.version !== 'HEAD');
if (unexpected.length > 0) {
  fail(
    `unexpected deployment(s) in clasp deployments: ${unexpected
      .map((entry) => `${entry.id} (@${entry.version})`)
      .join(', ')}. Only @HEAD and the live deployment ${expected.deploymentId} are allowed.`
  );
}

console.log(`PASS clasp deployments reachable (${deployments.length} deployment(s))`);
console.log(
  `PASS live deployment ${expected.deploymentId} is @${expected.version} (build ${expected.build}) and matches docs/deployment.md`
);
console.log('PASS no unexpected deployments');
console.log(`Pre-deploy checks passed for live deployment ${expected.deploymentId}.`);
