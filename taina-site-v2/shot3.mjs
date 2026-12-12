import { chromium } from 'playwright';
const browser = await chromium.launch();
for (const [name, width, height] of [['desk',1440,1100],['mob',390,900]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto('http://127.0.0.1:4321/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.locator('#packages').scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `../../../../screens/packages-${name}.png` });
  await page.close();
}
await browser.close();
console.log('shots');

