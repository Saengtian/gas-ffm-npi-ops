import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('Code.js', 'utf8');
const start = src.indexOf('  const writeTable = function(tabName, headers, dataRows) {');
assert.ok(start >= 0, 'writeTable exists in syncMirrorSheets_');
const endMarker = '\n  };';
const end = src.indexOf(endMarker, start);
assert.ok(end >= 0, 'writeTable has a closing brace');
const writeTableSource = src.slice(start, end + endMarker.length);

const warning = 'DERIVED VIEW — test banner';
const headers = ['ID', 'Family'];

function fakeSheet() {
  const calls = [];
  const sheet = {
    clearContents: function() { calls.push({ kind: 'clear' }); },
    getRange: function(row, column, numRows, numCols) {
      const cols = numCols || 1;
      const rows = numRows || 1;
      const call = { kind: 'range', row: row, column: column, numRows: rows, numCols: cols, values: null, styles: {} };
      calls.push(call);
      const chain = {
        setValues: function(values) {
          if (values.length !== rows || (values[0] && values[0].length !== cols)) {
            throw new Error(`setValues dimension mismatch: values are ${values.length}x${values[0] ? values[0].length : 0}, expected ${rows}x${cols}`);
          }
          call.values = values;
          return chain;
        },
        setValue: function(value) {
          if (rows !== 1 || cols !== 1) {
            throw new Error(`setValue can only be used on a 1x1 range, got ${rows}x${cols}`);
          }
          call.values = [[value]];
          return chain;
        },
        setFontWeight: function(value) { call.styles.weight = value; return chain; },
        setBackground: function(value) { call.styles.background = value; return chain; },
        setFontColor: function(value) { call.styles.color = value; return chain; }
      };
      return chain;
    },
    setFrozenRows: function(rows) { calls.push({ kind: 'freeze', rows: rows }); }
  };
  return { sheet: sheet, calls: calls };
}

function makeWriteTable(sheet) {
  return new Function(
    'ss',
    'MIRROR_WARNING_TEXT',
    'getOrCreateSheet_',
    'safeSheetRow_',
    'checkBudget',
    'ROW_BATCH',
    writeTableSource + '\nreturn writeTable;'
  )(
    {},
    warning,
    function() { return sheet; },
    function(row) { return row.map(function(value) { return 'safe:' + value; }); },
    function() {},
    2
  );
}

function rangeAt(calls, row) {
  return calls.filter(function(call) { return call.kind === 'range' && call.row === row; })[0];
}

function styleAt(calls, row) {
  return calls.filter(function(call) {
    return call.kind === 'range' && call.row === row && Object.keys(call.styles).length > 0;
  })[0];
}

const populated = fakeSheet();
makeWriteTable(populated.sheet)('Projects', headers, [['P1', 'F1'], ['P2', 'F2']]);
const populatedRanges = populated.calls.filter(function(call) { return call.kind === 'range'; });
const banner = rangeAt(populated.calls, 1);
const headerRow = rangeAt(populated.calls, 2);
const firstData = rangeAt(populated.calls, 3);
const freeze = populated.calls.filter(function(call) { return call.kind === 'freeze'; })[0];

assert.equal(banner.numRows, 1, 'the warning is written as a single cell');
assert.equal(banner.numCols, 1, 'the warning is written as a single cell');

assert.deepEqual(banner.values, [[warning]], 'row 1 holds the warning, not the headers');
assert.equal(styleAt(populated.calls, 1).styles.background, '#fef3c7', 'row 1 is amber');
assert.equal(styleAt(populated.calls, 1).styles.weight, 'bold', 'row 1 is bold');
assert.deepEqual(headerRow.values, [headers], 'row 2 holds the real headers');
assert.equal(styleAt(populated.calls, 2).styles.background, '#1e293b', 'row 2 keeps the dark header style');
assert.deepEqual(firstData.values, [['safe:P1', 'safe:F1'], ['safe:P2', 'safe:F2']], 'data starts at row 3 via safeSheetRow_');
assert.equal(populatedRanges.length, 5, 'two header ranges plus one data batch are written');
assert.deepEqual(freeze, { kind: 'freeze', rows: 2 }, 'two rows are frozen');

const empty = fakeSheet();
makeWriteTable(empty.sheet)('Tasks', headers, []);
const emptyRanges = empty.calls.filter(function(call) { return call.kind === 'range'; });
assert.deepEqual(rangeAt(empty.calls, 1).values, [[warning]], 'an empty tab still has the banner');
assert.deepEqual(rangeAt(empty.calls, 2).values, [headers], 'an empty tab still has headers');
assert.equal(emptyRanges.filter(function(call) { return call.values !== null; }).length, 2, 'an empty tab writes only banner and header values');
assert.deepEqual(
  empty.calls.filter(function(call) { return call.kind === 'freeze'; })[0],
  { kind: 'freeze', rows: 2 },
  'an empty tab still freezes two rows'
);

console.log('PASS mirror write-table layout behavior');
