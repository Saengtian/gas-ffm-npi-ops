/**
 * tools/predeploy-check.mjs target and live deployment checks.
 *
 * Runs the real script in a throwaway project with a fake `clasp` on PATH, so
 * no Apps Script project is touched. A wrong clasp target, a live deployment
 * version/build mismatch, a missing deployment, an extra deployment, or a
 * failed `clasp deployments` must stop the release before any push or deploy.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT_SRC = readFileSync(join(ROOT, 'tools', 'predeploy-check.mjs'), 'utf8');
const DEPLOY_SH = readFileSync(join(ROOT, 'tools', 'deploy.sh'), 'utf8');
const DEPLOY_ID = 'AKfycbxLiveDeploymentIdForTest0000000000000000000000000000000';
const HEAD_ID = 'AKfycbHeadDeploymentIdForTest00000000000000000000000000000000';
const SCRIPT_ID = '1P6bU0XMzVJUglNiq5CmfUgiIQ7qQizjYlDhmiFcKH41jAreRiB1dYMME';

const FAKE_CLASP_SH = `#!/usr/bin/env bash
state="\${FAKE_CLASP_STATE:-}"
if [ -n "$state" ]; then printf '%s\\n' "$*" >> "$state/calls"; fi
cat "$state/out.txt"
if [ -f "$state/fail" ]; then exit 1; fi
`;

const FAKE_CLASP_CMD = `@echo off
if not "%FAKE_CLASP_STATE%"=="" echo %*>> "%FAKE_CLASP_STATE%\\calls"
type "%FAKE_CLASP_STATE%\\out.txt"
if exist "%FAKE_CLASP_STATE%\\fail" exit /b 1
`;

function deploymentsText({ liveVersion = '190', liveBuild = 'f7775b6', liveId = DEPLOY_ID, extra = '' } = {}) {
  const live = liveId === 'HEAD_ONLY' ? '' : `- ${liveId} @${liveVersion} - Release — Build ${liveBuild}\n`;
  return `Found ${extra ? 3 : 2} deployments.\n- ${HEAD_ID} @HEAD \n${live}${extra}`;
}

function docText({ deployId = DEPLOY_ID, scriptId = SCRIPT_ID, version = '190', build = 'f7775b6' } = {}) {
  return `# Live deployment

| | |
|---|---|
| Deployment ID | \`${deployId}\` |
| Version | \`@${version}\` (as of 2026-12-24, build \`${build}\`) |
| Apps Script project | \`${scriptId}\` |
`;
}

function makeProject(options = {}) {
  const {
    claspScriptId = SCRIPT_ID,
    deployments = deploymentsText(),
    claspFails = false,
    doc = docText(),
    claspJson = JSON.stringify({ scriptId: claspScriptId, rootDir: '' }) + '\n'
  } = options;
  const container = mkdtempSync(join(tmpdir(), 'ffm-predeploy-test-'));
  const repo = join(container, 'repo');
  const binDir = join(container, 'bin');
  const stateDir = join(container, 'state');
  mkdirSync(join(repo, 'tools'), { recursive: true });
  mkdirSync(join(repo, 'docs'), { recursive: true });
  mkdirSync(binDir);
  mkdirSync(stateDir);
  copyFileSync(join(ROOT, 'tools', 'predeploy-check.mjs'), join(repo, 'tools', 'predeploy-check.mjs'));
  writeFileSync(join(repo, '.clasp.json'), claspJson);
  writeFileSync(join(repo, 'docs', 'deployment.md'), doc);
  writeFileSync(join(stateDir, 'out.txt'), deployments);
  writeFileSync(join(stateDir, 'calls'), '');
  if (claspFails) writeFileSync(join(stateDir, 'fail'), '');
  const shPath = join(binDir, 'clasp');
  writeFileSync(shPath, FAKE_CLASP_SH);
  chmodSync(shPath, 0o755);
  writeFileSync(join(binDir, 'clasp.cmd'), FAKE_CLASP_CMD);
  return { container, repo, binDir, stateDir };
}

function runCheck(project) {
  const env = { ...process.env };
  env.PATH = `${project.binDir}${process.platform === 'win32' ? ';' : ':'}${env.PATH}`;
  env.FAKE_CLASP_STATE = project.stateDir;
  const result = spawnSync(process.execPath, ['tools/predeploy-check.mjs'], {
    cwd: project.repo,
    env,
    encoding: 'utf8'
  });
  return {
    status: result.status,
    output: `${result.stdout || ''}${result.stderr || ''}`,
    calls: readFileSync(join(project.stateDir, 'calls'), 'utf8').trim().split(/\r?\n/).filter(Boolean)
  };
}

function withProject(options, fn) {
  const project = makeProject(options);
  try {
    fn(project);
  } finally {
    rmSync(project.container, { recursive: true, force: true });
  }
}

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

test('the deploy script runs the pre-deploy check before push and deploy', () => {
  assert.match(DEPLOY_SH, /"clasp target and deployment version\|tools\/predeploy-check\.mjs"/);
  const checkAt = DEPLOY_SH.indexOf('node "$script"');
  const pushAt = DEPLOY_SH.indexOf('clasp push -f');
  assert.ok(checkAt >= 0 && pushAt > checkAt, 'pre-deploy checks must run before clasp push');
  assert.ok(
    DEPLOY_SH.indexOf('clasp deploy --deploymentId "$DEPLOY_ID" --description "$FULL_DESC"') > checkAt,
    'the release deploy must name the live deployment ID'
  );
});

test('a correct target and live version pass', () => {
  withProject({}, (project) => {
    const result = runCheck(project);
    assert.equal(result.status, 0, `expected pass:\n${result.output}`);
    assert.ok(result.output.includes(`clasp target matches docs/deployment.md`), result.output);
    assert.ok(result.output.includes(`live deployment ${DEPLOY_ID} is @190 (build f7775b6)`), result.output);
    assert.ok(result.output.includes('no unexpected deployments'), result.output);
    assert.deepEqual(result.calls, ['deployments'], 'the script must inspect clasp deployments');
  });
});

test('a wrong .clasp.json target fails before any clasp call', () => {
  withProject({ claspScriptId: '1WrongScriptId0000000000000000000000000000000000000000' }, (project) => {
    const result = runCheck(project);
    assert.notEqual(result.status, 0, 'a wrong scriptId must fail');
    assert.ok(result.output.includes('.clasp.json targets Apps Script project'), result.output);
    assert.ok(result.output.includes(SCRIPT_ID), result.output);
    assert.deepEqual(result.calls, [], 'clasp must not run when the target is wrong');
  });
});

test('a live deployment version that differs from docs/deployment.md fails', () => {
  withProject({ deployments: deploymentsText({ liveVersion: '189' }) }, (project) => {
    const result = runCheck(project);
    assert.notEqual(result.status, 0, 'a live version mismatch must fail');
    assert.ok(result.output.includes('serves @189') && result.output.includes('records @190'), result.output);
  });
});

test('a live deployment build that differs from docs/deployment.md fails', () => {
  withProject({ deployments: deploymentsText({ liveBuild: 'aaaaaaa' }) }, (project) => {
    const result = runCheck(project);
    assert.notEqual(result.status, 0, 'a live build mismatch must fail');
    assert.ok(result.output.includes('serves build aaaaaaa') && result.output.includes('records build f7775b6'), result.output);
  });
});

test('a missing live deployment fails', () => {
  withProject({ deployments: deploymentsText({ liveId: 'HEAD_ONLY' }) }, (project) => {
    const result = runCheck(project);
    assert.notEqual(result.status, 0, 'a missing live deployment must fail');
    assert.ok(result.output.includes(`live deployment ${DEPLOY_ID}`) && result.output.includes('is not in clasp deployments'), result.output);
  });
});

test('a live deployment without a Build digest fails', () => {
  withProject(
    { deployments: `Found 2 deployments.\n- ${HEAD_ID} @HEAD \n- ${DEPLOY_ID} @190 - Release\n` },
    (project) => {
      const result = runCheck(project);
      assert.notEqual(result.status, 0, 'a missing build digest must fail');
      assert.ok(result.output.includes('has no Build digest'), result.output);
    }
  );
});

test('an unexpected extra deployment fails', () => {
  const extra = `- AKfycbSomeOtherDeployment000000000000000000000000000000000000 @42 - Old\n`;
  withProject({ deployments: deploymentsText({ extra }) }, (project) => {
    const result = runCheck(project);
    assert.notEqual(result.status, 0, 'an extra deployment must fail');
    assert.ok(result.output.includes('unexpected deployment(s)') && result.output.includes('@42'), result.output);
  });
});

test('a missing @HEAD deployment fails', () => {
  withProject(
    { deployments: `Found 1 deployments.\n- ${DEPLOY_ID} @190 - Release — Build f7775b6\n` },
    (project) => {
      const result = runCheck(project);
      assert.notEqual(result.status, 0, 'a missing @HEAD deployment must fail');
      assert.ok(result.output.includes('exactly one @HEAD deployment'), result.output);
    }
  );
});

test('a failed clasp deployments command fails loudly', () => {
  withProject({ claspFails: true }, (project) => {
    const result = runCheck(project);
    assert.notEqual(result.status, 0, 'a failed clasp command must fail');
    assert.ok(result.output.includes(`'clasp deployments' failed`), result.output);
  });
});

test('malformed docs/deployment.md fails before any clasp call', () => {
  withProject({ doc: '# Live deployment\n\nNo table here.\n' }, (project) => {
    const result = runCheck(project);
    assert.notEqual(result.status, 0, 'missing doc fields must fail');
    assert.ok(result.output.includes('docs/deployment.md must have Deployment ID'), result.output);
    assert.deepEqual(result.calls, [], 'clasp must not run for an incomplete doc');
  });
});
