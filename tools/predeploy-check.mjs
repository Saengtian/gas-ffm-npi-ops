/**
 * Pre-deploy check for a live Apps Script release.
 *
 * Run this before any `clasp deploy` (and it runs inside tools/deploy.sh before
 * the push). It refuses to pass unless:
 *   - .clasp.json targets the Apps Script project recorded in docs/deployment.md;
 *   - `clasp deployments` lists the live deployment ID from docs/deployment.md
 *     at the recorded version and build;
 *   - only @HEAD and that live deployment exist (a bare `clasp deploy` that
 *     makes another deployment, or a wrong target, stops the release here).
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

function docValue(markdown, label) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = markdown.match(new RegExp(`^\\|\\s*${escaped}\\s*\\|\\s*` + '`([^`]+)`', 'm'));
  return match ? match[1].trim() : '';
}

const docPath = join(ROOT, 'docs', 'deployment.md');
let doc;
try {
  doc = readFileSync(docPath, 'utf8');
} catch (error) {
  fail(`cannot read docs/deployment.md: ${error.message}`);
}
const expected = {
  deploymentId: docValue(doc, 'Deployment ID'),
  scriptId: docValue(doc, 'Apps Script project'),
  version: (doc.match(/^\|\s*Version\s*\|\s*`@(\d+)`[^|\n]*build\s*`([0-9a-f]+)`/m) || [])[1] || '',
  build: (doc.match(/^\|\s*Version\s*\|\s*`@(\d+)`[^|\n]*build\s*`([0-9a-f]+)`/m) || [])[2] || ''
};
if (!expected.deploymentId || !expected.scriptId || !expected.version || !expected.build) {
  fail(
    'docs/deployment.md must have Deployment ID and Apps Script project rows and a Version row with `@N` and `build `<digest>``.'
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

// Run clasp through the shell on Windows so clasp.cmd is resolved like it is in a terminal.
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
  if (!match) {
    fail(`cannot read clasp deployments line: ${line}`);
  }
  const [, id, version, description = ''] = match;
  if (version !== 'HEAD' && !/^\d+$/.test(version)) {
    fail(`unexpected deployment version @${version} for ${id} in clasp deployments.`);
  }
  deployments.push({ id, version, description, line });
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
if (!/^\d+$/.test(live.version)) {
  fail(`live deployment ${expected.deploymentId} is at @${live.version}, not a released version.`);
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
console.log('Pre-deploy checks passed. Use clasp deploy --deploymentId with the live deployment ID.');
