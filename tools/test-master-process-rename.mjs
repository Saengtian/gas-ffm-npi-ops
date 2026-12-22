/**
 * Renaming a master process carries both production records and master specs
 * with it, so no row keeps the old station name.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(ROOT, 'Part1_Data.html'), 'utf8').replace(/\r\n/g, '\n');
const app = readFileSync(join(ROOT, 'Part2_App.html'), 'utf8').replace(/\r\n/g, '\n');

const start = source.indexOf('function renameMasterProcessStation(');
assert.ok(start !== -1, 'renameMasterProcessStation not found');
const end = source.indexOf('\n}\n', start);
assert.ok(end !== -1, 'renameMasterProcessStation has no closing brace');
const renameMasterProcessStation = new Function(
  `${source.slice(start, end + 2)}\nreturn renameMasterProcessStation;`
)();

const records = [
  { id: 'R1', station: 'Fan Assembly', input: 10 },
  { id: 'R2', station: 'Bearing Assy (FDB)', input: 20 }
];
const specs = [
  { id: 'S1', code: 'A1', station: 'Fan Assembly' },
  { id: 'S2', code: 'B2', station: 'Bearing Assy (FDB)' }
];

const renamedRecords = renameMasterProcessStation(records, 'Fan Assembly', 'Fan Sub-Assy');
const renamedSpecs = renameMasterProcessStation(specs, 'Fan Assembly', 'Fan Sub-Assy');
assert.deepEqual(renamedRecords, [
  { id: 'R1', station: 'Fan Sub-Assy', input: 10 },
  { id: 'R2', station: 'Bearing Assy (FDB)', input: 20 }
], 'records with the old name get the new station name');
assert.deepEqual(renamedSpecs, [
  { id: 'S1', code: 'A1', station: 'Fan Sub-Assy' },
  { id: 'S2', code: 'B2', station: 'Bearing Assy (FDB)' }
], 'master specs with the old name get the new station name');
assert.notEqual(renamedRecords, records, 'changed records return a new array');
assert.notEqual(renamedSpecs, specs, 'changed specs return a new array');
assert.equal(renameMasterProcessStation(records, 'Not A Process', 'X'), records, 'no match keeps the same array');
assert.equal(renameMasterProcessStation(records, 'Fan Assembly', 'Fan Assembly'), records, 'same name keeps the same array');
assert.deepEqual(renameMasterProcessStation([{ id: 'S3', model: 'X1' }], 'Fan Assembly', 'Fan Sub-Assy'), [{ id: 'S3', model: 'X1' }], 'rows without a matching station stay intact');

const handlerStart = app.indexOf('const handleSaveMasterProcess =');
const handlerEnd = app.indexOf('const handleDeleteMasterProcess =', handlerStart);
assert.ok(handlerStart !== -1 && handlerEnd !== -1, 'handleSaveMasterProcess not found');
const handler = app.slice(handlerStart, handlerEnd);
assert.match(handler, /setProductionRecords\(\(prev\) => renameMasterProcessStation\(prev, old\.name, clean\)\)/, 'rename updates production records');
assert.match(handler, /setMasterSpecs\(\(prev\) => renameMasterProcessStation\(prev, old\.name, clean\)\)/, 'rename updates master specs');

const deleteStart = app.indexOf('const handleDeleteMasterProcess =');
const deleteEnd = app.indexOf('const handleSaveMasterSpec =', deleteStart);
assert.ok(deleteStart !== -1 && deleteEnd !== -1, 'handleDeleteMasterProcess not found');
const deleteHandler = app.slice(deleteStart, deleteEnd);
assert.match(deleteHandler, /masterSpecs\.filter\(\(s\) => s && s\.station === target\.name\)/, 'delete counts master specs that use the process');
assert.match(deleteHandler, /production\.masterProcessesInUseSpecs/, 'delete refuses a process used by a master spec');
assert.match(app, /<MasterProcessesModal[\s\S]{0,200}specs=\{masterSpecs\}/, 'modal receives master specs');

console.log('PASS master process rename updates production records and master specs');
