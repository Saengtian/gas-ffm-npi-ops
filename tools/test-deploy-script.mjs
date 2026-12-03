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

console.log('deploy script checks passed');
