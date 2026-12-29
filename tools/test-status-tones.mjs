/**
 * One palette, one status table, and no status without a colour.
 *
 * Status colour used to live in four independent tables — STATUS_BADGE_CLASSES, the
 * Gantt gate tones, feasibilityStyle and the Cpk tones — so a status could be added
 * to the engine and reach only one surface, which is how `Partial` arrived with no
 * badge colour at all. Every one of them now reads STATUS_TONES, and every status the
 * engine can emit is listed in STATUS_TONE_BY_STATUS.
 *
 * These tests hold the seam in place:
 *   - the palette is the only place a colour string exists, every variant it defines
 *     is actually compiled into Styles.html (a tone cannot name a utility that does
 *     not render), and asking for an undefined variant throws;
 *   - every status in every engine vocabulary resolves to a soft chip that is not the
 *     neutral fallback, so "no status" and "a status nobody styled" cannot look alike;
 *   - the Gantt tones read their fills from the palette, collapse bar colours into
 *     the Done (green) / Ongoing (yellow) / Pending (gray) task-status groups, stay
 *     in best-to-worst order, cover every line-dossier status — including Rejected,
 *     which paints Pending gray but keeps its own status — and deliberately
 *     exclude `Partial`, which no bar can receive;
 *   - feasibility and the Cpk tones read the same palette.
 */
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ESBUILD_LOCAL = join(ROOT, 'node_modules', 'esbuild', 'lib', 'main.js');
if (!existsSync(ESBUILD_LOCAL)) {
  throw new Error('esbuild is missing. Run `npm install` in the project root, then re-run this test.');
}
const esbuild = await import(pathToFileURL(ESBUILD_LOCAL).href);

const scriptBody = (file) => {
  const source = readFileSync(join(ROOT, file), 'utf8');
  return source.match(/<script[^>]*>([\s\S]*)<\/script>/)[1];
};

const { code } = esbuild.transformSync(scriptBody('Part1_Data.html'), {
  loader: 'jsx',
  format: 'cjs',
  target: 'es2019'
});

const wanted = [
  'STATUS_TONES',
  'statusToneClasses',
  'STATUS_TONE_BY_STATUS',
  'STATUS_BADGE_CLASSES',
  'STATUS_BADGE_FALLBACK',
  'GANTT_BAR_GROUPS',
  'GANTT_GATE_TONES',
  'GANTT_GATE_UNSIGNED_TONE',
  'ganttGateTone',
  'ganttStageGateDriver',
  'GATE_STATUSES',
  'TASK_STATUS_OPTIONS',
  'TASK_PRIORITY_OPTIONS',
  'PROGRAM_STATUS_OPTIONS',
  'FEASIBILITY_STATUSES',
  'FEASIBILITY_TONE_BY_STATUS',
  'SIGN_OFF_LEDGER_DECISIONS',
  'feasibilityStyle',
  'getCpkTone',
  'getProvisionalLimitTone',
  'getReferenceCpkTone',
  'getCpkNoResultTone'
];

const moduleObj = { exports: {} };
new Function(
  'module',
  'exports',
  code +
    '\nObject.assign(module.exports, {' +
    wanted.map((name) => `${name}: typeof ${name} !== "undefined" ? ${name} : undefined`).join(',') +
    '});'
)(moduleObj, moduleObj.exports);

const api = moduleObj.exports;
for (const name of wanted) {
  assert.notEqual(api[name], undefined, `${name} must exist in Part1_Data.html`);
}
const {
  STATUS_TONES,
  statusToneClasses,
  STATUS_TONE_BY_STATUS,
  STATUS_BADGE_CLASSES,
  STATUS_BADGE_FALLBACK,
  GANTT_BAR_GROUPS,
  GANTT_GATE_TONES,
  GANTT_GATE_UNSIGNED_TONE,
  ganttGateTone,
  ganttStageGateDriver,
  GATE_STATUSES,
  TASK_STATUS_OPTIONS,
  TASK_PRIORITY_OPTIONS,
  PROGRAM_STATUS_OPTIONS,
  FEASIBILITY_STATUSES,
  SIGN_OFF_LEDGER_DECISIONS,
  feasibilityStyle,
  getCpkTone,
  getProvisionalLimitTone,
  getReferenceCpkTone,
  getCpkNoResultTone
} = api;

let checks = 0;
const check = (label, fn) => {
  fn();
  checks += 1;
  console.log(`PASS ${label}`);
};

/** Every class string the palette defines, as one flat list of tokens. */
const paletteClassStrings = () =>
  Object.keys(STATUS_TONES).flatMap((toneKey) =>
    Object.keys(STATUS_TONES[toneKey]).map((variant) => STATUS_TONES[toneKey][variant])
  );

// --- the palette is the only colour table -----------------------------------

check('palette: every tone defines non-empty class strings', () => {
  const toneKeys = Object.keys(STATUS_TONES);
  assert.ok(toneKeys.length > 0);
  for (const toneKey of toneKeys) {
    const variants = STATUS_TONES[toneKey];
    const names = Object.keys(variants);
    assert.ok(names.length > 0, `${toneKey} defines no variants`);
    for (const name of names) {
      assert.equal(typeof variants[name], 'string', `${toneKey}.${name} must be a string`);
      assert.ok(variants[name].trim().length > 0, `${toneKey}.${name} is empty`);
      assert.equal(variants[name], variants[name].trim(), `${toneKey}.${name} has stray spaces`);
    }
  }
});

check('palette: every class it names is compiled into Styles.html', () => {
  const css = readFileSync(join(ROOT, 'Styles.html'), 'utf8');
  const missing = [];
  for (const cls of paletteClassStrings()) {
    for (const token of cls.split(' ')) {
      // Styles.html carries the literal Tailwind escape (`.dark\:bg-x`), so the
      // variant prefixes need a real backslash in the selector, not just a colon.
      const escaped = token.replace(/:/g, '\\\\:');
      // Tailwind emits `.bg-x{`, `.dark\:bg-x:is(.dark *){` and grouped selectors
      // ending in a comma, so the selector has to end on one of those boundaries.
      const selector = new RegExp(`\\.${escaped}(?=[{,:> ])`);
      if (!selector.test(css)) missing.push(token);
    }
  }
  assert.deepEqual(
    [...new Set(missing)].sort(),
    [],
    'these palette classes are not in the precompiled Styles.html, so they would render as nothing'
  );
});

check('palette: an undefined tone or variant throws instead of emitting no classes', () => {
  assert.throws(() => statusToneClasses('notATone', 'soft'), /has no "soft" classes/);
  assert.throws(() => statusToneClasses('emerald', 'notAVariant'), /has no "notAVariant" classes/);
  assert.equal(statusToneClasses('emerald', 'soft'), STATUS_TONES.emerald.soft);
});

// --- every status the engine can emit has a colour --------------------------

const engineStatuses = () => {
  const groups = {
    gate: GATE_STATUSES,
    programme: PROGRAM_STATUS_OPTIONS,
    task: TASK_STATUS_OPTIONS,
    priority: TASK_PRIORITY_OPTIONS,
    feasibility: FEASIBILITY_STATUSES,
    ledger: SIGN_OFF_LEDGER_DECISIONS
  };
  return groups;
};

check('every vocabulary member has a tone, and its soft variant exists', () => {
  const groups = engineStatuses();
  for (const [group, statuses] of Object.entries(groups)) {
    assert.ok(statuses.length > 0, `${group} vocabulary is empty`);
    for (const status of statuses) {
      const toneKey = STATUS_TONE_BY_STATUS[status];
      assert.ok(
        toneKey,
        `${group} status "${status}" has no STATUS_TONE_BY_STATUS entry and would render in the fallback`
      );
      assert.ok(STATUS_TONES[toneKey], `${status} points at undefined tone "${toneKey}"`);
      assert.equal(
        typeof STATUS_TONES[toneKey].soft,
        'string',
        `${status} needs tone "${toneKey}".soft to render as a chip`
      );
    }
  }
});

check('state colours are reserved for state, not selection or category', () => {
  assert.ok(STATUS_TONES.graphite, 'graphite tone is missing');
  assert.notEqual(STATUS_TONES.graphite.soft, STATUS_TONES.quiet.soft);
  assert.notEqual(STATUS_TONES.graphite.soft, STATUS_TONES.slate.soft);
  assert.equal(STATUS_TONE_BY_STATUS.Partial, 'graphite');
  assert.equal(STATUS_TONE_BY_STATUS['In Progress'], 'graphite');
  assert.equal(STATUS_TONE_BY_STATUS.Completed, 'emerald');
  assert.equal(STATUS_TONE_BY_STATUS['OK2S Complete'], 'emerald');
});

check('no known status wears the fallback, so "unknown" stays distinguishable', () => {
  for (const status of Object.keys(STATUS_TONE_BY_STATUS)) {
    assert.notEqual(
      STATUS_BADGE_CLASSES[status],
      STATUS_BADGE_FALLBACK,
      `${status} resolves to the neutral fallback`
    );
  }
});

check('badge classes are derived from the palette, not written out again', () => {
  assert.deepEqual(Object.keys(STATUS_BADGE_CLASSES).sort(), Object.keys(STATUS_TONE_BY_STATUS).sort());
  for (const status of Object.keys(STATUS_TONE_BY_STATUS)) {
    assert.equal(
      STATUS_BADGE_CLASSES[status],
      STATUS_TONES[STATUS_TONE_BY_STATUS[status]].soft,
      `${status} badge must be its tone's soft variant`
    );
  }
  assert.equal(STATUS_BADGE_FALLBACK, STATUS_TONES.slate.soft);
  assert.equal(STATUS_BADGE_CLASSES['Not a status'], undefined);
});

// --- Gantt bars -------------------------------------------------------------

check('Gantt: every entry reads its fill from the palette', () => {
  for (const entry of GANTT_GATE_TONES) {
    const tone = STATUS_TONES[entry.tone];
    assert.ok(tone, `${entry.status} points at undefined tone "${entry.tone}"`);
    assert.equal(entry.barClass, tone.solid, `${entry.status} bar must be ${entry.tone}.solid`);
    assert.equal(entry.swatchClass, undefined, `${entry.status} must not keep an unused swatch class`);
  }
});

check('Gantt: non-step bar colours collapse into Done (green), Ongoing (yellow), Pending (gray)', () => {
  assert.deepEqual(
    GANTT_BAR_GROUPS.map((g) => g.group),
    ['Done', 'Ongoing', 'Pending'],
    'status groups must cover the three non-step bar colours'
  );
  const byStatus = (status) => GANTT_GATE_TONES.find((entry) => entry.status === status);
  assert.equal(byStatus('Approved').barClass, STATUS_TONES.emerald.solid, 'Approved is Done green');
  assert.equal(byStatus('Conditional').barClass, STATUS_TONES.emerald.solid, 'Conditional is Done green');
  assert.equal(byStatus('In Review').barClass, STATUS_TONES.yellow.solid, 'In Review is Ongoing yellow');
  for (const status of ['Pending', 'Blocked', 'Rejected']) {
    assert.equal(byStatus(status).barClass, STATUS_TONES.slate.solid, `${status} is Pending gray`);
    assert.equal(byStatus(status).group, 'Pending');
  }
  assert.equal(byStatus('Approved').group, 'Done');
  assert.equal(byStatus('Conditional').group, 'Done');
  assert.equal(byStatus('In Review').group, 'Ongoing');
  const bars = GANTT_GATE_TONES.map((entry) => entry.barClass);
  assert.equal(new Set(bars).size, 3, 'bars show exactly three colours');
  const statuses = GANTT_GATE_TONES.map((entry) => entry.status);
  assert.equal(new Set(statuses).size, statuses.length, 'a gate status is listed twice');
});

check('Gantt: covers every status a line dossier can hold, Rejected included', () => {
  const toned = GANTT_GATE_TONES.map((entry) => entry.status);
  for (const status of GATE_STATUSES) {
    if (status === 'Partial') continue;
    assert.ok(toned.includes(status), `line dossiers can be "${status}" but no bar tone exists`);
  }
  assert.ok(toned.includes('Rejected'), 'a rejected line keeps its own status entry');
  assert.equal(ganttGateTone('Rejected').status, 'Rejected');
  assert.equal(
    ganttGateTone('Rejected').barClass,
    GANTT_GATE_UNSIGNED_TONE.barClass,
    'Rejected paints Pending gray like the unsigned tone'
  );
});

check('Gantt: Partial is deliberately absent and still resolves to unsigned', () => {
  assert.equal(
    GANTT_GATE_TONES.some((entry) => entry.status === 'Partial'),
    false,
    'Partial never reaches a bar (ganttStageGateDriver reads per-line dossiers)'
  );
  assert.equal(ganttGateTone('Partial'), GANTT_GATE_UNSIGNED_TONE);
  assert.equal(ganttGateTone(undefined), GANTT_GATE_UNSIGNED_TONE);
  assert.equal(ganttGateTone('Not a status'), GANTT_GATE_UNSIGNED_TONE);
});

check('Gantt: the list stays in best-to-worst order so severity compares by index', () => {
  assert.equal(GANTT_GATE_TONES[0].status, 'Approved');
  assert.equal(GANTT_GATE_TONES[GANTT_GATE_TONES.length - 1].status, 'Rejected');
  const index = (status) => GANTT_GATE_TONES.findIndex((entry) => entry.status === status);
  assert.ok(index('Conditional') > index('Approved'));
  assert.ok(index('In Review') > index('Conditional'));
  assert.ok(index('Pending') > index('In Review'));
  assert.ok(index('Blocked') > index('Pending'));
  assert.ok(index('Rejected') > index('Blocked'), 'Rejected must outrank Blocked');
});

check('Gantt driver: the weakest line decides the bar, and names itself', () => {
  const lines = {
    'ME11-RHS': { MBO: { status: 'Approved' } },
    'ME12-RHS': { MBO: { status: 'Rejected' } },
    'ME13-RHS': { MBO: { status: 'Blocked' } }
  };
  const driven = ganttStageGateDriver(lines, ['ME11-RHS', 'ME12-RHS', 'ME13-RHS'], 'MBO');
  assert.equal(driven.tone.status, 'Rejected');
  assert.equal(driven.lineKey, 'ME12-RHS');
  assert.equal(driven.differs, true);

  const agreed = ganttStageGateDriver(
    { 'ME11-RHS': { MBO: { status: 'Blocked' } }, 'ME12-RHS': { MBO: { status: 'Blocked' } } },
    ['ME11-RHS', 'ME12-RHS'],
    'MBO'
  );
  assert.equal(agreed.tone.status, 'Blocked');
  assert.equal(agreed.differs, false);

  const none = ganttStageGateDriver({}, [], 'MBO');
  assert.equal(none.tone, GANTT_GATE_UNSIGNED_TONE);
  assert.equal(none.lineKey, null);
});

// --- feasibility ------------------------------------------------------------

check('feasibility: every option reads the palette and the three states differ', () => {
  const styles = FEASIBILITY_STATUSES.map((status) => feasibilityStyle(status));
  for (const [index, status] of FEASIBILITY_STATUSES.entries()) {
    assert.ok(styles[index] && styles[index].length > 0, `${status} has no feasibility style`);
  }
  assert.equal(new Set(styles).size, FEASIBILITY_STATUSES.length, 'two feasibility states look alike');
  assert.equal(feasibilityStyle('Go'), STATUS_TONES.emerald.soft);
  assert.equal(feasibilityStyle('No-go'), STATUS_TONES.rose.soft);
  assert.equal(feasibilityStyle('Pending'), STATUS_TONES.amber.soft);
});

check('feasibility: an unknown value falls back to the caution tone, not to nothing', () => {
  assert.equal(feasibilityStyle('Maybe'), STATUS_TONES.amber.soft);
  assert.equal(feasibilityStyle(undefined), STATUS_TONES.amber.soft);
});

// --- Cpk tones --------------------------------------------------------------

check('Cpk: the three bands come from the palette and stay distinct', () => {
  const capable = getCpkTone(1.67, 1.33);
  const marginal = getCpkTone(1.2, 1.33);
  const incapable = getCpkTone(0.9, 1.33);
  assert.deepEqual([capable.key, marginal.key, incapable.key], ['green', 'yellow', 'orange']);
  for (const [tone, toneKey] of [[capable, 'emerald'], [marginal, 'yellow'], [incapable, 'orange']]) {
    const palette = STATUS_TONES[toneKey];
    assert.ok(tone.cellClass.startsWith(palette.cell), `${tone.key} cell must start from ${toneKey}.cell`);
    assert.ok(tone.cellClass.includes(palette.hover), `${tone.key} cell must keep ${toneKey}.hover`);
    assert.equal(tone.badgeClass, palette.cell, `${tone.key} badge must be ${toneKey}.cell`);
  }
  assert.equal(
    new Set([capable.cellClass, marginal.cellClass, incapable.cellClass]).size,
    3,
    'two capability bands share a cell colour'
  );
});

check('Cpk: reference, provisional and skipped read slate and never a capability colour', () => {
  const tones = [getReferenceCpkTone(), getProvisionalLimitTone(), getCpkNoResultTone()];
  for (const tone of tones) {
    assert.ok(tone.cellClass.startsWith('bg-slate'), `${tone.key} must not borrow a capability colour`);
  }
  assert.equal(
    new Set(tones.map((tone) => tone.cellClass)).size,
    3,
    'reference, provisional and skipped must be three different cells'
  );
  const skipped = getCpkNoResultTone();
  assert.ok(skipped.cellClass.includes('border-dashed'));
  assert.equal(skipped.badgeClass.includes('border-dashed'), false, 'a badge has no dashed border');
  assert.equal(skipped.badgeClass.includes('hover:'), false, 'a badge takes no hover state');
});

check('Cpk: every tone the charts can receive has a chart colour', () => {
  const view = readFileSync(join(ROOT, 'Part4_ViewsB.html'), 'utf8');
  const block = view.match(/const CPK_CHART_COLORS = \{([\s\S]*?)\n\};/);
  assert.ok(block, 'CPK_CHART_COLORS must exist in Part4_ViewsB.html');
  const colours = new Set(
    [...block[1].matchAll(/\n\s*([A-Za-z_$][\w$]*):\s*\{/g)].map((match) => match[1])
  );
  const toneKeys = new Set([
    getCpkTone(1.67, 1.33).key,
    getCpkTone(1, 1.33).key,
    getCpkTone(0.5, 1.33).key,
    getReferenceCpkTone().key,
    getProvisionalLimitTone().key,
    getCpkNoResultTone().key
  ]);
  const missing = [...toneKeys].filter((key) => !colours.has(key));
  assert.deepEqual(missing, [], `CPK_CHART_COLORS is missing ${missing.join(', ')}`);
});

check('Cpk: the badge is the cell without hover or dashed, so the two cannot drift', () => {
  for (const tone of [
    getCpkTone(1.67, 1.33),
    getReferenceCpkTone(),
    getProvisionalLimitTone(),
    getCpkNoResultTone()
  ]) {
    const expected = tone.cellClass
      .split(' ')
      .filter((cls) => cls !== 'border-dashed' && !cls.includes('hover:'))
      .join(' ');
    assert.equal(tone.badgeClass, expected, `${tone.key} badge drifted from its cell`);
  }
});

console.log(`\n${checks} checks passed`);
