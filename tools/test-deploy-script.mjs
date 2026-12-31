/**
 * Deploy cleanup must be single-pass.
 *
 * `trap cleanup EXIT` is the only cleanup path. If the trap runs before ROOT is
 * defined it removes the wrong path (or nothing), and every manual `rm -rf`
 * outside it is a second copy of the same job that an early `exit` can skip.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(ROOT, 'tools/deploy.sh'), 'utf8');

const rootAt = src.indexOf('ROOT="$(cd');
const trapAt = src.indexOf('trap cleanup EXIT');
assert.ok(rootAt >= 0, 'ROOT is not defined');
assert.ok(trapAt >= 0, 'cleanup trap is missing');
assert.ok(rootAt < trapAt, 'ROOT must be defined before the trap runs');

assert.equal((src.match(/rm -rf/g) || []).length, 1, 'cleanup is repeated outside the trap');
assert.match(src, /rm -rf "\$ROOT\/\.tmp-deploy" "\$ROOT\/\.tmp-verify"/);

const scopeAt = src.indexOf('node tools/check-google-scopes.mjs');
const copyAt = src.indexOf('node tools/sheet-copy-test.mjs');
assert.ok(scopeAt >= 0, 'the Google scope preflight is missing from deploy.sh');
assert.ok(copyAt >= 0, 'the Sheet copy test call is missing from deploy.sh');
assert.ok(scopeAt < copyAt, 'the Google scope preflight must run before the Sheet copy test');

const listAt = src.indexOf('Checking deployment list...');
const unexpectedAt = src.indexOf('extra deployments exist beyond @HEAD and the live deployment.');
const undeployAt = src.indexOf('clasp undeploy $id');
assert.ok(listAt >= 0, 'the deployment list preflight is missing from deploy.sh');
assert.ok(unexpectedAt > listAt, 'the deployment list preflight does not fail on extra deployments');
assert.ok(undeployAt > unexpectedAt, 'the deployment list preflight does not print the clasp undeploy command');

console.log('deploy script checks passed');
