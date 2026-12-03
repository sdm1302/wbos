const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');

async function check() {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    for (const width of [390, 1366]) {
      const page = await browser.newPage({viewport:{width,height:850}});
      const button = name => page.getByRole('button',{name,exact:true});
      const title = name => page.getByRole('heading',{name,exact:true}).waitFor();
      await page.goto('http://127.0.0.1:3000/demo/workspace.html?story&side=phone#Inbox');
      await page.waitForURL('**/preview/connect');
      const practice=page.getByRole('link',{name:'Try a practice conversation'});
      assert.equal(await practice.count(),0);
      await button('Review number setup').click();
      await title('Choose your number');
      await page.getByRole('radio',{name:/already use/}).check();
      await page.getByRole('combobox').selectOption('business');
      await page.getByText('Keep your current account active.').waitFor();
      assert.equal(await practice.count(),0);
      await button('Finish setup review').click();
      await practice.waitFor();
      await button('Review setup again').click();
      await page.getByRole('radio',{name:/new WhatsApp/}).check();
      await button('Continue').click();
      await title('Get ready to connect');
      assert.equal(await page.locator('#pin').count(),0);
      await button('Continue').click();
      await title('Continue with Meta');
      await button('← Back').click();
      await button('Continue').click();
      assert.equal(await practice.count(),0);
      await button('View final step').click();
      await title('Preview complete');
      await page.getByText('No number was connected.').waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await practice.click();
      await page.getByRole('heading',{name:'Mira’s enquiry'}).waitFor();
      await page.close();
    }
  } finally { await browser.close(); }
}
check().catch(error=>{console.error(error);process.exitCode=1});
