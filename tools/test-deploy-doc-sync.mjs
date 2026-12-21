/**
 * tools/deploy.sh doc sync and mismatch checks.
 *
 * Runs the real tools/deploy.sh in a throwaway git project with a fake `clasp`
 * on PATH, so no Apps Script project is touched:
 *   - a doc deployment ID, version or build mismatch stops before push;
 *   - a successful deploy writes the new version, build and date into the doc.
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
    echo "Found 2 deployments."
    echo "- ${HEAD_ID} @HEAD "
    echo "- $FAKE_CLASP_ID @$(cat "$STATE/version") - $(cat "$STATE/desc") — Build $(cat "$STATE/build")"
    ;;
  push)
    echo "Pushed."
    ;;
  version)
    next=$(( $(cat "$STATE/version") + 1 ))
    echo "$next" > "$STATE/version"
    echo "Created version $next"
    ;;
  deploy)
    for arg in "$@"; do desc="$arg"; done
    echo "$desc" > "$STATE/desc"
    build="$(printf '%s' "$desc" | sed -n 's/.*Build \\([0-9a-f]*\\).*/\\1/p')"
    if [ -n "$build" ]; then echo "$build" > "$STATE/build"; fi
    ;;
  pull)
    cp "$FAKE_CLASP_BUNDLE" ./Bundle.html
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

function withProject(options, fn) {
  const project = makeProject(options);
  try {
    fn(project);
  } finally {
    rmSync(project.container, { recursive: true, force: true });
  }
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

test('deploy stops before push when the doc disagrees with the live deployment', () => {
  const cases = [
    { options: { docId: OLD_ID }, message: `says deployment ${OLD_ID}` },
    { options: { docVersion: '183' }, message: 'at @183 (build c4fe7b4)' },
    { options: { docBuild: 'fffffff' }, message: 'at @184 (build fffffff)' }
  ];
  for (const { options, message } of cases) {
    withProject(options, (project) => {
      const result = runDeploy(project);
      assert.notEqual(result.status, 0, `deploy should fail for ${message}`);
      assert.ok(result.output.includes(message), `expected "${message}" in output:\n${result.output}`);
      const calls = callsOf(project);
      assert.ok(!calls.includes('push') && !calls.includes('deploy'), 'deploy must not push or deploy on a mismatch');
    });
  }
});

test('deploy writes the new version, build and date into the doc', () => {
  withProject({}, (project) => {
    const result = runDeploy(project);
    assert.equal(result.status, 0, `deploy should succeed:\n${result.output}`);
    const doc = docOf(project);
    assert.match(
      doc,
      new RegExp(`^\\| Version \\| \`@185\` \\(as of \\d{4}-\\d{2}-\\d{2}, build \`${DIGEST}\`\\) \\|$`, 'm')
    );
    assert.match(doc, new RegExp(`^\\| Deployment ID \\| \`${DEPLOY_ID}\` \\|$`, 'm'));
  });
});
