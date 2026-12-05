import fs from 'fs';
import assert from 'assert';

const html = fs.readFileSync('Part2_App.html', 'utf8');

// Slice from `const pushToGoogleSheet` to `pushRef.current = pushToGoogleSheet`
const start = html.indexOf('const pushToGoogleSheet =');
if (start === -1) throw new Error('pushToGoogleSheet not found');
const end = html.indexOf('pushRef.current = pushToGoogleSheet;');
if (end === -1) throw new Error('pushRef.current assignment not found');
const slice = html.slice(start, end + 'pushRef.current = pushToGoogleSheet;'.length);

// Isolate the success branch from `revisionRef.current = outcome.revision` to `.withFailureHandler`
const successStart = slice.indexOf('revisionRef.current = outcome.revision;');
if (successStart === -1) throw new Error('success branch start not found');
const failureStart = slice.indexOf('.withFailureHandler', successStart);
if (failureStart === -1) throw new Error('.withFailureHandler not found');
const successBranch = slice.slice(successStart, failureStart);

console.log('--- Success branch extracted ---');
console.log(successBranch);
console.log('--- End ---');

// Assertions
assert.match(successBranch, /status: 'synced'/);
assert.match(successBranch, /errorMsg: null/);
assert.match(successBranch, /showToast\(outcome\.warnings\.join\(' '\), 'warning'/);
assert.doesNotMatch(successBranch, /outcome\.warnings\[0\], 'error'/);
assert.doesNotMatch(successBranch, /errorMsg: outcome\.warnings/);

console.log('All assertions passed.');