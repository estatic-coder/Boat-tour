import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

test('Federated real shell at 390px signs in and loads admin, guide and tours', async () => {
  const browser = await chromium.launch();
  try {
    for (const role of ['Admin', 'Guide', 'Tourist']) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.name));
      page.setDefaultTimeout(12000);
      await page.goto(process.env.WEB_ORIGIN);
      await page.getByRole('button', { name: 'Demo Sign In' }).click();
      await page.getByLabel('Demo password').fill(process.env.DEMO_PASSWORD);
      await page.getByRole('button', { name: new RegExp(role + ' ·') }).click();
      await page.getByRole('button', { name: 'Sign out' }).waitFor();
      if (role === 'Admin') await page.getByText('Tool-Call Timeline', { exact: false }).first().waitFor();
      if (role === 'Guide') await page.getByLabel('Select assigned departure').waitFor();
      if (role === 'Tourist') await page.getByText('Connected to booking service').first().waitFor();
      assert.deepEqual(errors, []);
      console.log(role, 'document width', await page.evaluate(() => document.documentElement.scrollWidth));
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
