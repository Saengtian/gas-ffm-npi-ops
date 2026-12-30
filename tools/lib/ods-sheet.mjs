/**
 * Reads one sheet of an OpenDocument spreadsheet (.ods) byte buffer as rows.
 *
 * Used by tools/read-state-slice.mjs when the workbook comes from the Drive API
 * export. Only cell text and numbers matter here, so this reads the zipped
 * content.xml, picks the named table and returns the cell values per column.
 */
import { inflateRawSync } from 'node:zlib';

/** One file's bytes from a zip archive (stored or deflated). */
export function zipEntry(buffer, wanted) {
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 65535); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('The workbook export is not a readable zip archive.');
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('The workbook export has a broken zip directory.');
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLen);
    offset += 46 + nameLen + extraLen + commentLen;
    if (name !== wanted) continue;
    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('The workbook export has a broken zip entry.');
    const localNameLen = buffer.readUInt16LE(localOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    const data = buffer.subarray(start, start + compressedSize);
    if (method === 0) return data;
    if (method === 8) return inflateRawSync(data);
    throw new Error(`The workbook export uses an unsupported zip method (${method}).`);
  }
  throw new Error(`The workbook export has no ${wanted}.`);
}

function decodeXml(text) {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (match, name) => {
    if (name === 'amp') return '&';
    if (name === 'lt') return '<';
    if (name === 'gt') return '>';
    if (name === 'quot') return '"';
    if (name === 'apos') return "'";
    const value = name[1] === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return Number.isFinite(value) ? String.fromCodePoint(value) : match;
  });
}

function attribute(attrs, name) {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(attrs);
  return match ? decodeXml(match[1]) : '';
}

function attributeNumber(attrs, name) {
  const value = Number(attribute(attrs, name));
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 1;
}

/** Text of one ODS cell: paragraphs joined by a newline. */
function cellText(inner) {
  const paragraphs = [];
  const re = /<text:p\b[^>]*?\/>|<text:p\b[^>]*>([\s\S]*?)<\/text:p>/g;
  let match;
  while ((match = re.exec(inner))) {
    let paragraph = match[1] || '';
    paragraph = paragraph.replace(/<text:s\b[^>]*\/>/g, (tag) => {
      const count = /\btext:c="(\d+)"/.exec(tag);
      return ' '.repeat(count ? Number(count[1]) : 1);
    });
    paragraph = paragraph.replace(/<text:(tab|line-break)\b[^>]*\/>/g, (tag, name) => (name === 'tab' ? '\t' : '\n'));
    paragraph = paragraph.replace(/<[^>]*>/g, '');
    paragraphs.push(decodeXml(paragraph));
  }
  return paragraphs.join('\n');
}

/** Rows of one sheet from an OpenDocument workbook export, or null when absent. */
export function odsSheetRows(buffer, sheetName) {
  const xml = zipEntry(buffer, 'content.xml').toString('utf8');
  const tableRe = /<table:table\b[^>]*>/g;
  let tableStart = -1;
  let match;
  while ((match = tableRe.exec(xml))) {
    if (attribute(match[0], 'table:name') === sheetName) {
      tableStart = tableRe.lastIndex;
      break;
    }
  }
  if (tableStart < 0) return null;
  const tableEnd = xml.indexOf('</table:table>', tableStart);
  if (tableEnd < 0) throw new Error(`The exported sheet "${sheetName}" is incomplete.`);
  const body = xml.slice(tableStart, tableEnd);
  const rows = [];
  const rowRe = /<table:table-row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:table-row>)/g;
  while ((match = rowRe.exec(body))) {
    const repeat = attributeNumber(match[1], 'table:number-rows-repeated');
    const inner = match[2];
    if (!inner) continue;
    const cells = [];
    const cellRe = /<table:(table-cell|covered-table-cell)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:\1>)/g;
    let cell;
    while ((cell = cellRe.exec(inner))) {
      const columnRepeat = attributeNumber(cell[2], 'table:number-columns-repeated');
      const content = cell[3];
      const text = content ? cellText(content) : '';
      const value = text !== '' ? text : attribute(cell[2], 'office:value');
      for (let n = 0; n < columnRepeat && cells.length < 6; n++) cells.push(value);
      if (cells.length >= 6) break;
    }
    if (!cells.some((value) => String(value).trim() !== '')) continue;
    const copies = repeat > 1 && rows.length < 5000 ? Math.min(repeat, 10) : 1;
    for (let n = 0; n < copies; n++) rows.push(cells.slice());
  }
  return rows;
}
