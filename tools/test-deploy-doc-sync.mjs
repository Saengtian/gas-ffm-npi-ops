/**
 * tools/deploy.sh doc sync and mismatch checks.
 *
 * Runs the real tools/deploy.sh in a throwaway git project with a fake `clasp`
 * on PATH, so no Apps Script project is touched:
 *   - a doc deployment ID, version or build mismatch stops before push;
 *   - a failed live web app URL check rolls the deployment back to the
 *     previous version;
 *   - --rollback <version> puts the chosen earlier version back on the live
 *     deployment and updates the doc;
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
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEPLOY_SRC = readFileSync(join(ROOT, 'tools/deploy.sh'), 'utf8');
const DEPLOY_ID = DEPLOY_SRC.match(/^DEPLOY_ID="([^"]+)"/m)[1];
const HEAD_ID = DEPLOY_SRC.match(/^HEAD_DEPLOY_ID="([^"]+)"/m)[1];
const CHECK_SCRIPTS = [...DEPLOY_SRC.matchAll(/"[^|"]+\|(tools\/test-[\w-]+\.mjs)"/g)].map(
  (match) => match[1]
);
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
  versions)
    echo "Found 2 versions."
    while IFS= read -r line; do echo "$line"; done < "$STATE/versions"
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
    shift || true
    desc=""
    while [ $# -gt 0 ]; do
      case "$1" in
        --versionNumber) echo "$2" > "$STATE/version" ;;
        --description) desc="$2" ;;
      esac
      shift 2
    done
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

const FAKE_CURL = `#!/usr/bin/env bash
set -euo pipefail
url=""
for arg in "$@"; do url="$arg"; done
printf '%s\\n' "$url" >> "$FAKE_CLASP_STATE/checked_urls"
case "\${FAKE_CURL_MODE:-ok}" in
  ok)
    printf '%s' "302 https://www.google.com/a/minebea.co.th/ServiceLogin?passive=1209600&continue=https%3A%2F%2Fscript.google.com%2Fs%2F\${FAKE_CLASP_ID}%2Fexec"
    ;;
  404)
    printf '%s' "404 "
    ;;
  *)
    echo "fake curl: unexpected mode \$FAKE_CURL_MODE" >&2
    exit 2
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

// Windows has no `bash` on the default PATH and spells the PATH variable
// `Path`. Git Bash also prepends /mingw64/bin (with its own curl.exe) ahead
// of the inherited PATH, so on Windows the fake bin dir must be prepended
// inside bash, after Git Bash has finished initialising PATH.
function gitBashDir() {
  if (process.platform !== 'win32') return '';
  const candidates = [
    join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin'),
    join(process.env.LOCALAPPDATA || '', 'Programs', 'Git', 'bin')
  ];
  return candidates.find((dir) => existsSync(join(dir, 'bash.exe'))) || '';
}

function bashPathOf(path) {
  const slashed = slash(path);
  return process.platform === 'win32'
    ? slashed.replace(/^([A-Za-z]):/, (_, drive) => `/${drive.toLowerCase()}`)
    : slashed;
}

function prependPath(env, dirs) {
  const key = Object.keys(env).find((name) => name.toLowerCase() === 'path') || 'PATH';
  env[key] = [...dirs, env[key]].filter(Boolean).join(delimiter);
}

// Git exports GIT_DIR (and friends) to hook processes like pre-push. The
// throwaway project creates its own git repo, so those must not leak in.
function childEnv() {
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (name.startsWith('GIT_')) delete env[name];
  }
  return env;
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
  const result = spawnSync('git', args, { cwd, env: childEnv(), encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')} failed: ${result.stderr}`);
}

function makeProject(options = {}) {
  const {
    docId = DEPLOY_ID,
    docVersion = '184',
    docBuild = 'c4fe7b4',
    liveVersion = '184',
    liveBuild = 'c4fe7b4',
    failingCheck = null,
    curlMode = 'ok'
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
  assert.ok(CHECK_SCRIPTS.length > 0, 'deploy.sh lists no pre-deploy check scripts');
  for (const script of CHECK_SCRIPTS) {
    mkdirSync(dirname(join(repo, script)), { recursive: true });
    writeFileSync(
      join(repo, script),
      script === failingCheck
        ? "console.error('FAIL stub check failed');\nprocess.exitCode = 1;\n"
        : "console.log('PASS stub check');\n"
    );
  }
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
  writeFileSync(
    join(stateDir, 'versions'),
    `185 - Deployed from committed build — Build ${DIGEST}\n184 - Deployed from committed build — Build c4fe7b4\n`
  );
  writeFileSync(join(stateDir, 'calls'), '');
  writeFileSync(join(stateDir, 'checked_urls'), '');
  const claspPath = join(binDir, 'clasp');
  writeFileSync(claspPath, FAKE_CLASP);
  chmodSync(claspPath, 0o755);
  const curlPath = join(binDir, 'curl');
  writeFileSync(curlPath, FAKE_CURL);
  chmodSync(curlPath, 0o755);
  git(repo, 'init', '-q');
  git(repo, 'config', 'user.email', 'test@example.invalid');
  git(repo, 'config', 'user.name', 'Test');
  git(repo, 'config', 'core.autocrlf', 'false');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'init');
  return { container, repo, binDir, stateDir, curlMode };
}

function withProject(options, fn) {
  const project = makeProject(options);
  try {
    fn(project);
  } finally {
    rmSync(project.container, { recursive: true, force: true });
  }
}

function runDeploy(project, args = ['Test deploy']) {
  const env = childEnv();
  const gitBin = gitBashDir();
  prependPath(env, [project.binDir, ...(gitBin ? [gitBin] : [])]);
  env.FAKE_CLASP_STATE = slash(project.stateDir);
  env.FAKE_CLASP_ID = DEPLOY_ID;
  env.FAKE_CLASP_BUNDLE = slash(join(project.repo, 'Bundle.html'));
  env.FAKE_CURL_MODE = project.curlMode;
  const bash = gitBin ? join(gitBin, 'bash.exe') : 'bash';
  const command = gitBin
    ? `PATH='${bashPathOf(project.binDir)}':"$PATH"; export PATH; exec bash tools/deploy.sh "$@"`
    : 'exec bash tools/deploy.sh "$@"';
  const result = spawnSync(bash, ['-c', command, 'deploy', ...args], {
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

function stateOf(project, name) {
  return readFileSync(join(project.stateDir, name), 'utf8').trim();
}

function checkedUrls(project) {
  return stateOf(project, 'checked_urls').split(/\r?\n/).filter(Boolean);
}

function assertDocVersion(project, version, build) {
  const doc = docOf(project);
  assert.ok(
    doc.includes('| Version | `@' + version + '` (as of ') && doc.includes(', build `' + build + '`) |'),
    `doc Version row read: ${doc}`
  );
  assert.ok(doc.includes('| Deployment ID | `' + DEPLOY_ID + '` |'), `doc Deployment ID row read: ${doc}`);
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

test('deploy stops before any clasp call when a pre-deploy check fails', () => {
  const failingCheck = CHECK_SCRIPTS[0];
  withProject({ failingCheck }, (project) => {
    const result = runDeploy(project);
    assert.notEqual(result.status, 0, 'deploy should fail when a check fails');
    assert.ok(
      result.output.includes(`ERROR: pre-deploy check failed — `) && result.output.includes(failingCheck),
      `expected the failing check name in output:\n${result.output}`
    );
    assert.ok(result.output.includes('FAIL stub check failed'), 'the failing check output was not shown');
    assert.deepEqual(callsOf(project), [], 'clasp must not run when a pre-deploy check fails');
  });
});

test('deploy rolls back to the previous version when the live URL check fails', () => {
  withProject({ curlMode: '404' }, (project) => {
    const result = runDeploy(project);
    assert.notEqual(result.status, 0, 'deploy should fail when the live URL check fails');
    assert.ok(
      result.output.includes('ERROR: live web app check failed — rolling back to @184'),
      `expected the live check failure in output:\n${result.output}`
    );
    assert.ok(result.output.includes('HTTP 404'), `expected the HTTP status in output:\n${result.output}`);
    assert.ok(result.output.includes('rolled back to @184'), `expected the rollback in output:\n${result.output}`);
    assert.deepEqual(
      callsOf(project),
      ['deployments', 'push', 'version', 'deploy', 'deploy'],
      'expected the deploy and one rollback deploy'
    );
    assert.equal(stateOf(project, 'version'), '184', 'the rollback did not redeploy the previous version 184');
    assert.equal(stateOf(project, 'build'), 'c4fe7b4', 'the rollback did not restore the previous build');
    assert.match(stateOf(project, 'desc'), /^Rollback to @184 — Build c4fe7b4/);
    assert.ok(!docOf(project).includes('@185'), 'the doc was updated after a failed live check');
    const urls = checkedUrls(project);
    assert.equal(urls.length, 1, 'the live URL was not checked exactly once');
    assert.ok(urls[0].includes(`${DEPLOY_ID}/exec`), `checked URL read: ${urls[0]}`);
  });
});

test('--rollback puts the chosen earlier version back on the live deployment', () => {
  withProject(
    { docVersion: '185', docBuild: DIGEST, liveVersion: '185', liveBuild: DIGEST },
    (project) => {
      const result = runDeploy(project, ['--rollback', '184']);
      assert.equal(result.status, 0, `rollback should succeed:\n${result.output}`);
      assert.ok(result.output.includes('rollback complete — @184 (Build c4fe7b4)'), `unexpected output:\n${result.output}`);
      assert.deepEqual(callsOf(project), ['versions', 'deploy', 'deployments']);
      assert.equal(stateOf(project, 'version'), '184');
      assert.equal(stateOf(project, 'build'), 'c4fe7b4');
      assert.match(stateOf(project, 'desc'), /^Rollback to @184 — Build c4fe7b4/);
      assertDocVersion(project, '184', 'c4fe7b4');
      const urls = checkedUrls(project);
      assert.equal(urls.length, 1, 'the live URL was not checked exactly once');
      assert.ok(urls[0].includes(`${DEPLOY_ID}/exec`), `checked URL read: ${urls[0]}`);
    }
  );
});

test('--rollback dry run reports the version without deploying', () => {
  withProject({}, (project) => {
    const result = runDeploy(project, ['--dry-run', '--rollback', '184']);
    assert.equal(result.status, 0, `rollback dry run should succeed:\n${result.output}`);
    assert.ok(
      result.output.includes('DRY RUN: would roll back the live deployment to @184 (build c4fe7b4)'),
      `unexpected output:\n${result.output}`
    );
    assert.deepEqual(callsOf(project), ['versions'], 'dry run must not deploy');
  });
});

test('--rollback fails clearly when the version does not exist', () => {
  withProject({}, (project) => {
    const result = runDeploy(project, ['--rollback', '999']);
    assert.notEqual(result.status, 0, 'rollback to a missing version should fail');
    assert.ok(result.output.includes('ERROR: version @999 not found in clasp versions.'), `unexpected output:\n${result.output}`);
    assert.deepEqual(callsOf(project), ['versions'], 'deploy must not run for a missing version');
  });
});

test('deploy writes the new version, build and date into the doc', () => {
  withProject({}, (project) => {
    const result = runDeploy(project);
    assert.equal(result.status, 0, `deploy should succeed:\n${result.output}`);
    assert.ok(result.output.includes('✓ live web app URL answers'), 'the live URL check did not run or pass');
    const urls = checkedUrls(project);
    assert.equal(urls.length, 1, 'the live URL was not checked exactly once');
    assert.ok(urls[0].includes(`${DEPLOY_ID}/exec`), `checked URL read: ${urls[0]}`);
    assertDocVersion(project, '185', DIGEST);
  });
});

test('fake git repos are isolated from GIT_DIR exported to hook processes', () => {
  const previous = process.env.GIT_DIR;
  process.env.GIT_DIR = join(ROOT, '.git');
  try {
    withProject({}, (project) => {
      const result = runDeploy(project);
      assert.equal(result.status, 0, `deploy should succeed with inherited GIT_DIR:\n${result.output}`);
      assertDocVersion(project, '185', DIGEST);
    });
  } finally {
    if (previous === undefined) delete process.env.GIT_DIR;
    else process.env.GIT_DIR = previous;
  }
});
