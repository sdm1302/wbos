import { createRequire } from 'node:module';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.WBOS_PLAYWRIGHT || 'playwright-core');
const browser = await chromium.launch({channel:'chrome',headless:true});
const page = await browser.newPage();
const base = 'http://127.0.0.1:8764';
const address = 'wbos-'+randomUUID()+'@example.invalid';
const password = 'Sample!'+randomUUID();
const mailbox = process.env.WBOS_TEST_MAIL_DIR;
async function emailLink(purpose) {
  for(const file of await readdir(mailbox)) {
    if(!file.includes('-'+purpose+'-')) continue;
    const message=await readFile(join(mailbox,file),'utf8');
    if(message.includes('To: '+address+'\n')) return message.match(/^http:\/\/127\.0\.0\.1:8764\/auth\/local-link\?[^\s]+$/m)[0];
  }
  throw Error('Expected a '+purpose+' message for the test account');
}
async function login(pass) {
  await page.goto(base+'/login');
  await page.locator('#email').fill(address);
  await page.locator('#password').fill(pass);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
}
try {
  await page.goto(base+'/signup');
  await page.locator('#name').fill('WBOS UI test');
  await page.locator('#business').fill('Example studio');
  await page.locator('#email').fill(address);
  await page.locator('#password').fill(password);
  await page.getByRole('button',{name:'Create account'}).click();
  await page.getByRole('status').waitFor();
  await login(password);
  await page.getByRole('alert').filter({hasText:'Unable to sign in'}).waitFor();
  await page.goto(await emailLink('confirm'));
  await page.waitForURL('**/login?confirmed=1');
  await login(password);
  await page.waitForURL('**/connect-whatsapp');
  await page.goto(base+'/workspace');
  await page.waitForURL('**/connect-whatsapp');
  await page.getByRole('button',{name:'Sign out of WBOS'}).click();
  await page.waitForURL('**/login');
  await page.goto(base+'/connect-whatsapp');
  await page.waitForURL('**/login');
  await page.goto(base+'/forgot-password');
  await page.locator('#email').fill(address);
  await page.getByRole('button',{name:'Send reset link'}).click();
  await page.getByRole('status').waitFor();
  await page.goto(await emailLink('reset'));
  await page.locator('#password').fill(password+'2');
  await page.locator('#confirm').fill(password+'2');
  await page.getByRole('button',{name:'Update password'}).click();
  await page.waitForURL('**/login?updated=1');
  await login(password);
  await page.getByRole('alert').filter({hasText:'Unable to sign in'}).waitFor();
  await login(password+'2');
  await page.waitForURL('**/connect-whatsapp');
  assert.equal(new URL(page.url()).pathname,'/connect-whatsapp');
  console.log('Registration, confirmation, session, workspace gate, logout and password recovery passed.');
} finally { await browser.close(); }
