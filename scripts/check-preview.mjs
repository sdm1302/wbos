import assert from 'node:assert/strict';

const origin = 'http://localhost:3000';
const pages = ['/login','/signup','/forgot-password','/reset-password','/preview/connect','/about-access','/business-workspace.html?preview'];
for (const path of pages) {
  const response = await fetch(origin + path);
  assert.equal(response.status, 200, path);
  assert.match(await response.text(), /wbos-theme\.css/, path);
}
for (const name of ['regular','semibold','bold']) {
  const response = await fetch(origin + '/fonts/manrope-' + name + '.ttf');
  assert.equal(response.status, 200);
}
const directory = await (await fetch(origin + '/preview-directory.html')).text();
assert.equal((directory.match(/<tbody>/g) || []).length, 2);
assert.equal((directory.match(/<td><strong><a href=/g) || []).length, 18);
console.log('Six original screens, workspace, shared fonts and eighteen preview links verified.');
