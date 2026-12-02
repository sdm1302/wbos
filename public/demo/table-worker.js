/* Runs locally in a dedicated worker. No file contents leave the browser. */
importScripts('vendor/xlsx.full.min.js');

let workbook;
const maxRows = 5001;
const maxColumns = 256;
const delimited = new Set(['csv','tsv','tab','txt','psv']);

function textContent(bytes) {
  const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le' :
    bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : 'utf-8';
  const text = new TextDecoder(encoding).decode(bytes);
  if (text.includes('\u0000') || text.startsWith('PK\u0003')) throw Error('The file contains binary data. Choose the original spreadsheet with its correct extension.');
  return text;
}

function delimiter(header, ext) {
  if (ext === 'tsv' || ext === 'tab') return '\t';
  if (ext === 'psv') return '|';
  const counts = new Map([[',',0],[';',0],['\t',0],['|',0]]);
  let quoted = false;
  for (const ch of header) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && /[\r\n]/.test(ch)) break;
    if (!quoted && counts.has(ch)) counts.set(ch, counts.get(ch) + 1);
  }
  return [...counts].sort((a,b) => b[1]-a[1])[0][0];
}

function validateDelimited(text, separator) {
  let quoted = false;
  let atStart = true;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i+1] === '"') i++;
        else quoted = false;
      }
    } else if (atStart && ch === '"') {
      quoted = true;
      atStart = false;
    } else {
      atStart = ch === separator || ch === '\n' || ch === '\r';
    }
  }
  if (quoted) throw Error('A quoted field is missing its closing quotation mark.');
}

function jsonRows(text) {
  const input = JSON.parse(text);
  if (!Array.isArray(input) || !input.length) throw Error('Use a JSON array of records or rows.');
  if (input.every(Array.isArray)) return input;
  if (!input.every(r => r && typeof r === 'object' && !Array.isArray(r))) throw Error('Each JSON record needs named columns.');
  const names = [...new Set(input.flatMap(Object.keys))];
  return [names,...input.map(row => names.map(key => Object.hasOwn(row,key) ? row[key] : ''))];
}

function sendRows(rows) {
  if (rows.some(row => row.length > maxColumns)) throw Error('Use up to 256 columns per table.');
  rows = rows.map(row => Array.from(row, value => {
    if (value && typeof value === 'object') throw Error('Use plain values in each cell.');
    return String(value ?? '').trim();
  })).filter(row => row.some(Boolean));
  if (rows.length < 2 || rows.length > maxRows) throw Error('Use one header row and 1–5,000 contact rows.');
  postMessage({rows});
}

function readSheet(name) {
  const sheet = workbook.Sheets[name];
  if (!sheet || !sheet['!ref']) throw Error('This sheet is empty. Choose a sheet containing contacts.');
  const range = XLSX.utils.decode_range(sheet['!fullref'] || sheet['!ref']);
  if (range.e.r - range.s.r >= maxRows || range.e.c - range.s.c >= maxColumns) throw Error('Use one header row, up to 5,000 contacts and at most 256 columns.');
  // Excel can display an intact numeric phone in scientific notation.
  for (const address of Object.keys(sheet)) {
    const cell = sheet[address];
    if (cell?.t === 'n' && Number.isSafeInteger(cell.v) && /e[+-]\d+$/i.test(cell.w || '')) cell.w = String(cell.v);
  }
  sendRows(XLSX.utils.sheet_to_json(sheet,{header:1,raw:false,blankrows:false,defval:''}));
}

onmessage = ({data}) => {
  try {
    if (data.sheet !== undefined) return readSheet(data.sheet);
    const bytes = new Uint8Array(data.buffer);
    const ext = data.extension;
    const options = {type:'array',raw:true,sheetRows:5002,cellHTML:false,cellFormula:false};
    if (ext === 'json') return sendRows(jsonRows(textContent(bytes)));
    if (delimited.has(ext)) {
      let text = textContent(bytes);
      const separator = /^sep=(.)\r?\n/i.exec(text);
      if (separator) text = text.slice(separator[0].length);
      const fieldSeparator = separator?.[1] || delimiter(text,ext);
      validateDelimited(text,fieldSeparator);
      workbook = XLSX.read(text,{...options,type:'string',FS:fieldSeparator});
    } else {
      if (['xlsx','xlsm','xlsb','ods','numbers'].includes(ext) && (bytes[0] !== 80 || bytes[1] !== 75)) throw Error('This workbook is damaged, encrypted or has the wrong extension.');
      workbook = XLSX.read(bytes,options);
    }
    const names = workbook.SheetNames.filter((_,i) => !workbook.Workbook?.Sheets?.[i]?.Hidden);
    if (!names.length) throw Error('The workbook has no visible sheets.');
    postMessage({sheets:names});
    readSheet(names[0]);
  } catch (error) {
    postMessage({error: error.message || 'This file could not be read.'});
  }
};
