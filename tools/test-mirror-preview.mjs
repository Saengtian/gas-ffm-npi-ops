import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('Code.js', 'utf8');
const start = src.indexOf('function buildCostSheetPreview_(');
assert.ok(start >= 0, 'buildCostSheetPreview_ exists');
const endMatch = /\r?\n}\r?\n/.exec(src.slice(start));
assert.ok(endMatch, 'buildCostSheetPreview_ has a closing brace');
const previewSource = src.slice(start, start + endMatch.index + endMatch[0].length);

const mapHeaders = function(headers) {
  return (headers || []).map(function(header, index) {
    const label = String(header === null || header === undefined ? '' : header);
    const field = label === 'Title' ? 'title' : label === 'Stage' ? 'stage' : '';
    return { index: index, header: label, field: field, used: !!field, label: label, note: '' };
  });
};

const mapRow = function(cells, columns) {
  const provided = {};
  (columns || []).forEach(function(column) {
    if (column.used) provided[column.field] = cells[column.index];
  });
  return { provided: provided, errors: [] };
};

const buildCostSheetPreview_ = new Function(
  'mapCostSheetHeaders_',
  'mapCostSheetRow_',
  previewSource + '\nreturn buildCostSheetPreview_;'
)(mapHeaders, mapRow);

const warning = 'DERIVED VIEW — test banner';

const plain = buildCostSheetPreview_([['Title', 'Stage'], ['P1', 'Go']], 'Plain');
assert.deepEqual(plain.headers, ['Title', 'Stage']);
assert.equal(plain.rows.length, 1);
assert.equal(plain.rows[0].row, 2, 'a normal sheet numbers its first data row 2');

const bannered = buildCostSheetPreview_([[warning], ['Title', 'Stage'], ['P1', 'Go']], 'CostProjects');
assert.deepEqual(bannered.headers, ['Title', 'Stage']);
assert.equal(bannered.rows.length, 1);
assert.equal(bannered.rows[0].row, 3, 'a banner shifts the first data row to 3');

const blankBeforeData = buildCostSheetPreview_(
  [[warning], ['Title', 'Stage'], ['', ''], ['P1', 'Go']],
  'CostProjects'
);
assert.equal(blankBeforeData.rows.length, 1);
assert.equal(blankBeforeData.rows[0].row, 4, 'blank rows keep their physical Sheet row number');

const bannerOnly = buildCostSheetPreview_([[warning]], 'CostProjects');
assert.deepEqual(bannerOnly.headers, [], 'a banner-only sheet has no headers');
assert.equal(bannerOnly.rows.length, 0, 'a banner-only sheet has no data rows');
assert.equal(bannerOnly.refused.length, 0, 'a banner-only sheet is not a refused data row');

console.log('PASS cost-sheet preview banner behavior');
