/**
 * tools/deploy.sh doc sync and mismatch checks.
 *
 * Runs the real tools/deploy.sh in a throwaway git project with a fake `clasp`
 * on PATH, so no Apps Script project is touched:
 *   - the doc's deployment ID, version and build must match the live deployment;
 *   - a mismatch stops the deploy before any push or deploy call;
 *   - a successful deploy writes the new version, build and date into the doc.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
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
const DEPLOY_SRC = readFileSync(join(ROOT, 'tools/deploy.sh'), 'utf8');
const DEPLOY_ID = DEPLOY_SRC.match(/^DEPLOY_ID="([^"]+)"/m)[1];
const HEAD_ID = DEPLOY_SRC.match(/^HEAD_DEPLOY_ID="([^"]+)"/m)[1];
const DIGEST = 'a1b2c3d';
const OLD_ID = 'AKfycbzTp5BNGBn0o2COnV7iUAPu2xCATosfYdUUqCCgEnzdBqzOianAzlJUfmnAENcMg8FylA';

const FAKE_CLASP = `#!/usr/bin/env bash
set -euo pipefail
STATE="$FAKE_CLASP_STATE"
cmd="\${1:-}"
printf '%s\\n' "$cmd" >> "$STATE/calls"
case "$cmd" in
  deployments)
    version="$(cat "$STATE/version")"
    build="$(cat "$STATE/build")"
    desc="$(cat "$STATE/desc")"
    echo "Found 2 deployments."
    echo "- ${HEAD_ID} @HEAD "
    echo "- $FAKE_CLASP_ID @$version - $desc — Build $build"
    ;;
  push)
    echo "Pushed 6 files."
    ;;
  version)
    version="$(cat "$STATE/version")"
    version=$((version + 1))
    echo "$version" > "$STATE/version"
    echo "Created version $version"
    ;;
  deploy)
    shift
    desc=""
    while [ "$#" -gt 0 ]; do
      case "$1" in
        --deploymentId) shift 2 ;;
        --description) desc="$2"; shift 2 ;;
        *) shift ;;
      esac
    done
    echo "$desc" > "$STATE/desc"
    build="$(printf '%s' "$desc" | sed -n 's/.*Build \\([0-9a-f]*\\).*/\\1/p')"
    if [ -n "$build" ]; then echo "$build" > "$STATE/build"; fi
    ;;
  pull)
    cp "$FAKE_CLASP_BUNDLE" ./Bundle.html
    ;;
  undeploy)
    echo "Undeployed $2"
    ;;
  *)
    echo "fake clasp: unexpected command $cmd" >&2
    exit 1
    ;;
esac
`;

const BUILD_SCRIPT = `import { writeFileSync } from 'node:fs';
writeFileSync('Bundle.html', 'bundle-body\\n');
console.log('Bundle.html 1 KB compiled bundle (build ${DIGEST})');
`;

function slash(path) {
  return path.replace(/\\/g, '/');
}

function docText({ id, version, build }) {
  return `# Live deployment

| | |
|---|---|
| Deployment ID | \`${id}\` |
| Version | \`@${version}\` (as of 2026-12-21, build \`${build}\`) |
| Web app URL | \`https://script.google.com/a/macros/minebea.co.th/s/${id}/exec\` |
`;
}

function git(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')} failed: ${result.stderr}`);
}

function makeProject(options = {}) {
  const {
    docId = DEPLOY_ID,
    docVersion = '184',
    docBuild = 'c4fe7b4',
    liveVersion = '184',
    liveBuild = 'c4fe7b4'
  } = options;
  const container = mkdtempSync(join(tmpdir(), 'ffm-deploy-test-'));
  const repo = join(container, 'repo');
  const binDir = join(container, 'bin');
  const stateDir = join(container, 'state');
  mkdirSync(join(repo, 'tools'), { recursive: true });
  mkdirSync(join(repo, 'docs'), { recursive: true });
  mkdirSync(binDir);
  mkdirSync(stateDir);
  copyFileSync(join(ROOT, 'tools', 'deploy.sh'), join(repo, 'tools', 'deploy.sh'));
  writeFileSync(join(repo, 'tools', 'build.mjs'), BUILD_SCRIPT);
  writeFileSync(join(repo, 'Bundle.html'), 'bundle-body\n');
  writeFileSync(join(repo, '.clasp.json'), '{"scriptId":"test"}\n');
  writeFileSync(
    join(repo, 'docs', 'deployment.md'),
    docText({ id: docId, version: docVersion, build: docBuild })
  );
  writeFileSync(join(stateDir, 'version'), `${liveVersion}\n`);
  writeFileSync(join(stateDir, 'build'), `${liveBuild}\n`);
  writeFileSync(join(stateDir, 'desc'), 'Previous deploy');
  writeFileSync(join(stateDir, 'calls'), '');
  const claspPath = join(binDir, 'clasp');
  writeFileSync(claspPath, FAKE_CLASP);
  chmodSync(claspPath, 0o755);
  git(repo, 'init', '-q');
  git(repo, 'config', 'user.email', 'test@example.invalid');
  git(repo, 'config', 'user.name', 'Test');
  git(repo, 'config', 'core.autocrlf', 'false');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'init');
  return { container, repo, binDir, stateDir };
}

function runDeploy(project) {
  const env = { ...process.env };
  env.PATH = `${slash(project.binDir)}:${env.PATH}`;
  env.FAKE_CLASP_STATE = slash(project.stateDir);
  env.FAKE_CLASP_ID = DEPLOY_ID;
  env.FAKE_CLASP_BUNDLE = slash(join(project.repo, 'Bundle.html'));
  const result = spawnSync('bash', ['tools/deploy.sh', 'Test deploy'], {
    cwd: project.repo,
    env,
    encoding: 'utf8'
  });
  return {
    status: result.status,
    output: `${result.stdout || ''}${result.stderr || ''}`
  };
}

function callsOf(project) {
  return readFileSync(join(project.stateDir, 'calls'), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function docOf(project) {
  return readFileSync(join(project.repo, 'docs', 'deployment.md'), 'utf8');
}

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

test('deploy fails before push when the doc deployment ID differs from the live deployment', () => {
  const project = makeProject({ docId: OLD_ID });
  try {
    const before = docOf(project);
    const result = runDeploy(project);
    assert.notEqual(result.status, 0, 'deploy should fail');
    assert.match(result.output, /docs\/deployment\.md names deployment/);
    assert.match(result.output, new RegExp(OLD_ID));
    assert.ok(
      !callsOf(project).some((cmd) => ['push', 'version', 'deploy'].includes(cmd)),
      'deploy must not push or deploy on a mismatch'
    );
    assert.equal(docOf(project), before, 'the doc must stay unchanged');
  } finally {
    rmSync(project.container, { recursive: true, force: true });
  }
});

test('deploy fails before push when the doc version differs from the live deployment', () => {
  const project = makeProject({ docVersion: '183' });
  try {
    const result = runDeploy(project);
    assert.notEqual(result.status, 0, 'deploy should fail');
    assert.match(result.output, /says @183 \(build c4fe7b4\) but the live deployment is @184/);
    assert.ok(
      !callsOf(project).some((cmd) => ['push', 'version', 'deploy'].includes(cmd)),
      'deploy must not push or deploy on a mismatch'
    );
  } finally {
    rmSync(project.container, { recursive: true, force: true });
  }
});

test('deploy fails before push when the doc build differs from the live deployment', () => {
  const project = makeProject({ docBuild: 'fffffff' });
  try {
    const result = runDeploy(project);
    assert.notEqual(result.status, 0, 'deploy should fail');
    assert.match(result.output, /says @184 \(build fffffff\) but the live deployment is @184/);
    assert.ok(
      !callsOf(project).some((cmd) => ['push', 'version', 'deploy'].includes(cmd)),
      'deploy must not push or deploy on a mismatch'
    );
  } finally {
    rmSync(project.container, { recursive: true, force: true });
  }
});

test('deploy updates the doc version, build and date after a successful deploy', () => {
  const project = makeProject();
  try {
    const result = runDeploy(project);
    assert.equal(result.status, 0, `deploy should succeed:\n${result.output}`);
    const doc = docOf(project);
    assert.match(
      doc,
      new RegExp(`^\\| Version \\| \`@185\` \\(as of \\d{4}-\\d{2}-\\d{2}, build \`${DIGEST}\`\\) \\|$`, 'm'),
      'the Version row must show the new live version and build'
    );
    assert.match(
      doc,
      new RegExp(`^\\| Deployment ID \\| \`${DEPLOY_ID}\` \\|$`, 'm'),
      'the Deployment ID row must stay on the live deployment'
    );
    const calls = callsOf(project);
    for (const cmd of ['push', 'version', 'deploy', 'pull']) {
      assert.ok(calls.includes(cmd), `expected clasp ${cmd} to run`);
    }
    assert.ok(!existsSync(join(project.repo, '.tmp-deploy')), '.tmp-deploy must be removed');
    assert.ok(!existsSync(join(project.repo, '.tmp-verify')), '.tmp-verify must be removed');
  } finally {
    rmSync(project.container, { recursive: true, force: true });
  }
});
