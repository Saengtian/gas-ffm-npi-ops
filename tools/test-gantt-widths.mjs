/**
 * Keeps the Gantt JS width constants in sync with the Tailwind column widths.
 *
 * GANTT_OUTLINE_W, GANTT_META_COMPACT_W and GANTT_CHART_LEFT_PX drive the chart
 * offset, dependency line left edge and Today landing. The outline and meta
 * cells take their widths from Tailwind classes. If one side changes alone,
 * the board columns and the drawn chart drift apart.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(ROOT, 'Part3_ViewsA.html'), 'utf8').replace(/\r\n/g, '\n');

function numberConst(name) {
  const match = src.match(new RegExp(`const ${name} = (\\d+);`));
  assert.ok(match, `${name} constant is missing`);
  return Number(match[1]);
}

// Only the Gantt view owns these column widths, not other views in Part 3.
const ganttStart = src.indexOf('function BuildTimelineGanttView(');
assert.ok(ganttStart !== -1, 'BuildTimelineGanttView was not found');
const nextFunction = src.indexOf('\nfunction ', ganttStart + 1);
const ganttSrc = src.slice(ganttStart, nextFunction === -1 ? src.length : nextFunction);

const outlineW = numberConst('GANTT_OUTLINE_W');
const metaCompactW = numberConst('GANTT_META_COMPACT_W');
const chartLeftW = numberConst('GANTT_CHART_LEFT_PX');

const classTokens = [...ganttSrc.matchAll(/className="([^"]*)"/g)].map((match) =>
  match[1].split(/\s+/).filter(Boolean)
);
const widthOf = (tokens, pattern) => {
  const token = tokens.find((entry) => pattern.test(entry));
  return token ? Number(token.match(/\[(\d+)px\]/)[1]) : null;
};

const outlineColumns = [];
const metaColumns = [];
for (const tokens of classTokens) {
  if (!tokens.includes('shrink-0') || !tokens.includes('border-r')) continue;
  const compact = widthOf(tokens, /^w-\[\d+px\]$/);
  if (compact === null) continue;
  const full = widthOf(tokens, /^xl:w-\[\d+px\]$/);
  if (full === null) outlineColumns.push(compact);
  else metaColumns.push({ compact, full });
}

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`PASS ${label}`);
}

try {
  check('Gantt outline cells match GANTT_OUTLINE_W', () => {
    assert.ok(outlineColumns.length >= 3, `expected at least 3 outline cells, found ${outlineColumns.length}`);
    for (const width of outlineColumns) {
      assert.equal(width, outlineW, `outline cell is ${width} px but GANTT_OUTLINE_W is ${outlineW}`);
    }
  });

  check('Gantt meta cells match GANTT_META_COMPACT_W and GANTT_CHART_LEFT_PX', () => {
    assert.ok(metaColumns.length >= 2, `expected at least 2 meta cells, found ${metaColumns.length}`);
    const fullMetaW = chartLeftW - outlineW;
    assert.ok(fullMetaW > metaCompactW, 'full meta width must be wider than the compact Dates cell');
    for (const column of metaColumns) {
      assert.equal(column.compact, metaCompactW, `compact meta cell is ${column.compact} px but GANTT_META_COMPACT_W is ${metaCompactW}`);
      assert.equal(column.full, fullMetaW, `full meta cell is ${column.full} px but GANTT_CHART_LEFT_PX - GANTT_OUTLINE_W is ${fullMetaW}`);
    }
  });

  check('the Gantt chart offset derives from the width constants', () => {
    assert.ok(
      ganttSrc.includes('const chartLeftPx = isXlLayout ? GANTT_CHART_LEFT_PX : GANTT_OUTLINE_W + GANTT_META_COMPACT_W;'),
      'chartLeftPx does not use the width constants'
    );
    assert.ok(
      ganttSrc.includes('Math.min(maxLeft, chartLeftPx + getOffsetPx(iso) - stickyPx - padPx)'),
      'the Today scroll helper does not use chartLeftPx'
    );
  });

  console.log(`Gantt widths: ${passed} checks passed.`);
} catch (error) {
  console.error(`Gantt widths: FAIL ${error.message}`);
  process.exitCode = 1;
}
