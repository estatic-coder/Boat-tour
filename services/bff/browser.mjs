import { chromium } from '@playwright/test';
import { createServer } from '../../apps/mfe-guide-checkin/node_modules/vite/dist/node/index.js';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';

test('390px guide with real V2 client and offline Web Crypto', async () => {
  process.env.VITE_API_MODE = 'real';
  const root = fileURLToPath(new URL('../../apps/mfe-guide-checkin/', import.meta.url));
  process.chdir(root);
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'error',
    server: {
      host: '127.0.0.1',
      port: 0,
      proxy: { '/api': new URL(process.env.API_BASE).origin },
    },
    plugins: [
      {
        name: 'guide-test',
        configureServer(vite) {
          vite.middlewares.use('/guide-test', (_req, res) => {
            res.setHeader('Content-Type', 'text/html');
            res.end(
              '<meta name="viewport" content="width=device-width"><div id="root"></div><script type="module" src="/guide-entry.js"></script>',
            );
          });
        },
        resolveId(id) {
          if (id === '/guide-entry.js') return root + 'guide-entry.js';
        },
        load(id) {
          if (id === root + 'guide-entry.js')
            return `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import './src/index.css';
      import Guide from './src/GuideCheckinApp';
      import {createApiClient} from '@excursions/ui-kit';
      window.client=token=>createApiClient('/api/v1',token);
      window.mount=token=>createRoot(document.getElementById('root')).render(React.createElement(Guide,{token,userRole:'ADMIN',bffUrl:'/api/v1'}));
    `;
        },
      },
    ],
  });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(10000);
    page.on('pageerror', (e) => console.log('Browser error', e.name, e.message.slice(0, 120)));
    await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/guide-test');
    await page.waitForFunction(() => window.client !== undefined);
    const { dep, pass, role } = await page.evaluate(async (password) => {
      const tourist = await window.client().login('tourist@demo.test', password);
      const admin = await window.client().login('admin@demo.test', password);
      const api = window.client(tourist.accessToken);
      const date = new Date(Date.now() + 86400000 + 19800000).toISOString().slice(0, 10);
      const { tours } = await api.listTours({ date, availableOnly: true });
      const dep = tours[0].departures[0].id;
      const booking = await api.createBooking(
        { departureId: dep, seats: 1, paymentMethod: 'MOCK_CARD' },
        crypto.randomUUID(),
      );
      const saved = (await api.listBookings()).find((b) => b.id === booking.id);
      if (!saved?.ticket?.qrPayload || !saved.tourTitle || !(await api.getPickup(dep)).pickupPoint.label)
        throw Error('Booking view incomplete');
      window.mount(admin.accessToken);
      return { dep, pass: saved.ticket.qrPayload, role: admin.user.role };
    }, process.env.DEMO_PASSWORD);
    assert.equal(role, 'ADMIN');
    await page.getByLabel('Select assigned departure').selectOption(dep);
    await page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith('ke_guide_offline_bundle_')));
    await page.context().setOffline(true);
    await page.getByText('OFFLINE SCAN MODE').waitFor();
    const scan = async (value, expected) => {
      await page.getByLabel('QR payload token').fill(value);
      await page.getByRole('button', { name: 'Verify & Check In' }).click();
      await page.getByTestId('checkin-verify-result').filter({ hasText: expected }).waitFor();
    };
    const bad = JSON.parse(Buffer.from(pass, 'base64url'));
    bad.exp += 10;
    await scan(Buffer.from(JSON.stringify(bad)).toString('base64url'), /invalid/i);
    await scan(pass, /Board Guest/i);
    await scan(pass, /already/i);
    await page.getByText('Queued: 1', { exact: true }).waitFor();
    await page.context().setOffline(false);
    await page.getByTestId('f8-sync-btn').click();
    await page.getByTestId('f8-sync-summary').filter({ hasText: '1 accepted' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    console.log('390px Chromium real login, booking, pickup, offline tamper rejection, replay and sync passed');
  } finally {
    await browser?.close();
    await server.close();
  }
});
