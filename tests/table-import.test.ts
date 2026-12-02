import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createRequire} from 'node:module';
import test from 'node:test';

const requireFile = createRequire(process.cwd() + '/package.json');
const XLSX = requireFile('./public/demo/vendor/xlsx.full.min.js');
const worker = readFileSync('public/demo/table-worker.js','utf8');

function read(extension:string, buffer:Uint8Array, sheet?:string) {
  const messages: {rows?:string[][]; sheets?:string[]; error?:string}[] = [];
  const context = {XLSX, TextDecoder, importScripts(){}, postMessage(message:object){messages.push(message)}, onmessage:(_message:object)=>{}};
  runInNewContext(worker,context);
  context.onmessage({data:{extension,buffer}});
  if (sheet) context.onmessage({data:{sheet}});
  return JSON.parse(JSON.stringify(messages.at(-1)));
}

const rows = [['Customer name','Phone'],['Mira Shah','919876543210']];
for (const type of ['xlsx','xls','xlsm','xlsb','ods','fods','html','dif','sylk','dbf']) {
  test('reads a '+type+' contact table',()=>{
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),'Customers');
    const result = read(type,XLSX.write(book,{type:'buffer',bookType:type}));
    assert.deepEqual(result.rows?.[1],rows[1],JSON.stringify(result));
  });
}

test('selects another worksheet, including after an empty first sheet',()=>{
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([]),'Instructions');
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),'Contacts');
  assert.deepEqual(read('xlsx',XLSX.write(book,{type:'buffer',bookType:'xlsx'}),'Contacts').rows,rows);
});

test('reads delimited and JSON exports without converting phone strings',()=>{
  for (const sep of [',',';','\t','|']) {
    assert.deepEqual(read('csv',Buffer.from(rows.map(r=>r.join(sep)).join('\r\n'))).rows, rows);
  }
  assert.equal(read('json',Buffer.from('[{"name":"Mira","phone":"0012345678"}]')).rows[1][1],'0012345678');
});

test('rejects binary data disguised as text and overlong imports',()=>{
  assert.ok(read('csv',Buffer.from('name,phone\n"Mira,919876543210')).error);
  assert.ok(read('csv',Buffer.from('PK\x03\x04binary')).error);
  assert.ok(read('csv',Buffer.from('name,phone\n'+'Mira,919876543210\n'.repeat(5001))).error);
});
