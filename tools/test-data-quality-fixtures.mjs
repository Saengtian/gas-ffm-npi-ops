/**
 * Guards the Data Quality view against regressing into a silent no-op.
 *
 * The Local Mode fixtures are expected to produce an EMPTY queue, which is why
 * the view shows its "No data-quality issues in this scope." empty state. That
 * empty state is only trustworthy if the checks themselves still work, so this
 * test also feeds deliberately broken data through the same function and
 * requires the expected issues back.
 *
 * dataQualityQueue lives inside Part1_Data.html (a GAS HTML file with a JSX
 * block), so the source is transpiled with the project's own esbuild and run in
 * a vm with the fixtures it defines.
 *
 * Run: node tools/test-data-quality-fixtures.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { transformSync } = require(join(ROOT, 'node_modules', 'esbuild'));

function loadDataModule() {
  const html = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8');
  const match = html.match(/<script[^>]*>([\s\S]*)<\/script>/);
  assert.ok(match, 'Part1_Data.html has a script block');
  const js = transformSync(match[1], { loader: 'jsx', jsx: 'transform' }).code;

  const context = vm.createContext({
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    Intl,
    isNaN,
    parseFloat,
    parseInt,
    window: {},
    document: { createElement: () => ({ style: {} }) }
  });
  vm.runInContext(js, context, { filename: 'Part1_Data.js' });
  return {
    pick: (name) => vm.runInContext(name, context),
    run: (workspace, options) => {
      context.__workspace = workspace;
      context.__options = options;
      return vm.runInContext('dataQualityQueue(__workspace, __options)', context);
    }
  };
}

const { pick, run } = loadDataModule();

const fixtures = {
  projects: pick('INITIAL_PROJECTS'),
  productionRecords: pick('INITIAL_PRODUCTION_RECORDS'),
  cpkRecords: pick('INITIAL_CPK_RECORDS'),
  masterSpecs: pick('INITIAL_MASTER_SPECS'),
  tasks: pick('INITIAL_TASKS'),
  gateRecords: {},
  customerFeedback: pick('INITIAL_CUSTOMER_FEEDBACK'),
  costProjects: pick('INITIAL_COST_PROJECTS'),
  products: pick('INITIAL_PRODUCTS')
};

const day = (iso) => new Date(`${iso}T00:00:00Z`);
const isoDay = (date) => date.toISOString().slice(0, 10);
const shift = (iso, days) => isoDay(new Date(day(iso).getTime() + days * 86400000));
const latest = (rows, field) =>
  rows.map((row) => row && row[field]).filter(Boolean).sort().pop() || '';
// Fixtures and results come from another vm realm, so compare plain copies.
const plain = (value) => JSON.parse(JSON.stringify(value));
const titles = (queue) => plain(queue.issues.map((issue) => issue.title));

// Staleness is measured against "today", so the clean case is pinned one day
// past the newest fixture entry: the fixtures are then asserted to be
// internally consistent, without failing simply because the demo data ages.
const newestFixtureDay = [
  latest(fixtures.productionRecords, 'date'),
  latest(fixtures.customerFeedback, 'feedbackDate'),
  latest(fixtures.cpkRecords, 'date')
]
  .filter(Boolean)
  .sort()
  .pop();
assert.ok(newestFixtureDay, 'the fixtures carry at least one dated record');

function test(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

test('Local Mode fixtures produce an empty data-quality queue', () => {
  const queue = run(fixtures, { today: shift(newestFixtureDay, 1) });
  assert.deepEqual(
    titles(queue),
    [],
    'the fixtures are expected to be clean; the Data Quality view is empty only for this reason'
  );
  assert.deepEqual(plain(queue.summary), { total: 0, blocker: 0, inconsistent: 0, missing: 0, stale: 0 });
  assert.deepEqual(plain(queue.byArea), {});
  assert.ok(Array.isArray(queue.issues), 'the queue always returns an issues array');
});

test('a production row for an unregistered model is reported', () => {
  const queue = run(
    { ...fixtures, products: fixtures.products, productionRecords: fixtures.productionRecords },
    { today: shift(newestFixtureDay, 1) }
  );
  assert.equal(queue.issues.length, 0, 'baseline stays clean before the row is injected');

  const withModel = run(
    {
      ...fixtures,
      productionRecords: [
        ...fixtures.productionRecords,
        {
          id: 'TEST-DQ-UNREGISTERED',
          model: 'ZZZ-NOT-REGISTERED',
          date: newestFixtureDay,
          station: 'Fan Assembly',
          config: 'TEST',
          side: 'RHS',
          input: 10,
          fallout: 1,
          plannedTimeHr: 1,
          downtimeHr: 0
        }
      ]
    },
    { today: shift(newestFixtureDay, 1) }
  );

  const issue = withModel.issues.find((entry) => entry.area === 'products');
  assert.ok(issue, 'an unregistered model raises a Product Master issue');
  assert.equal(issue.severity, 'inconsistent');
  assert.match(issue.title, /ZZZ-NOT-REGISTERED is not in Product Master/);
  assert.ok(
    !withModel.issues.some((entry) => entry.area === 'production' && entry.severity === 'blocker'),
    'the injected row is otherwise valid, so no blocker is raised'
  );
});

test('a production row dated after today is reported', () => {
  const today = shift(newestFixtureDay, 1);
  const future = shift(today, 30);
  const queue = run(
    {
      ...fixtures,
      productionRecords: [
        ...fixtures.productionRecords,
        {
          id: 'TEST-DQ-FUTURE',
          model: fixtures.productionRecords[0].model,
          date: future,
          station: 'Fan Assembly',
          config: 'TEST',
          side: 'RHS',
          input: 10,
          fallout: 0,
          plannedTimeHr: 1,
          downtimeHr: 0
        }
      ]
    },
    { today }
  );

  const issue = queue.issues.find((entry) => entry.area === 'production' && entry.severity === 'inconsistent');
  assert.ok(issue, 'a future-dated row raises a production issue');
  assert.match(issue.title, /Production records include 1 date after today/);
  const [year, month, dayOfMonth] = future.split('-');
  assert.match(issue.detail, new RegExp(`${month}/${dayOfMonth}`), 'the detail names the offending date');
  assert.match(issue.detail, new RegExp(`${year}|${Number(month)}/${dayOfMonth}`));
});

test('the injected row raises exactly the two expected issues', () => {
  const today = shift(newestFixtureDay, 1);
  const queue = run(
    {
      ...fixtures,
      productionRecords: [
        ...fixtures.productionRecords,
        {
          id: 'TEST-DQ-BOTH',
          model: 'ZZZ-NOT-REGISTERED',
          date: shift(today, 30),
          station: 'Fan Assembly',
          config: 'TEST',
          side: 'RHS',
          input: 10,
          fallout: 0,
          plannedTimeHr: 1,
          downtimeHr: 0
        }
      ]
    },
    { today }
  );

  assert.deepEqual(
    plain(queue.issues.map((entry) => `${entry.severity}/${entry.area}`)).sort(),
    ['inconsistent/production', 'inconsistent/products'],
    `unexpected issue set: ${JSON.stringify(titles(queue))}`
  );
  assert.equal(queue.summary.total, 2);
  assert.equal(queue.summary.inconsistent, 2);
  assert.equal(queue.summary.blocker, 0, 'an unknown model is inconsistent, not a blocker');
});

test('the staleness check is live when the source ages past the threshold', () => {
  const agingDays = pick('DATA_TRUST_AGING_DAYS');
  const queue = run(fixtures, { today: shift(newestFixtureDay, agingDays + 30) });
  const stale = queue.issues.filter((entry) => entry.severity === 'stale');
  assert.ok(stale.length > 0, 'an old production/feedback source must raise a stale issue');
  assert.ok(
    stale.some((entry) => entry.area === 'production'),
    'the production source is the one that aged out'
  );
});

// A queue that silently stopped computing would also "look empty"; require the
// shape the view depends on before trusting any of the assertions above.
test('the queue keeps the shape the Data Quality view renders', () => {
  const queue = run(fixtures, { today: shift(newestFixtureDay, 1) });
  assert.ok(queue.summary && typeof queue.summary.total === 'number');
  for (const key of ['blocker', 'inconsistent', 'missing', 'stale']) {
    assert.equal(typeof queue.summary[key], 'number', `summary.${key} is a number`);
  }
  assert.ok(Array.isArray(queue.issues));
});
