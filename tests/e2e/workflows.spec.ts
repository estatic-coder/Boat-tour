import { mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const SCREENSHOTS_DIR = join(process.cwd(), 'docs', 'screenshots');
const RECORDINGS_DIR = join(process.cwd(), 'docs', 'recordings');

mkdirSync(SCREENSHOTS_DIR, { recursive: true });
mkdirSync(RECORDINGS_DIR, { recursive: true });

test.describe('Antigravity Frontend Verification (VITE_API_MODE=mock)', () => {
  test('Workflow 1 (Desktop 1280px & Mobile 390px): Search -> Book -> QR Ticket + Axe Audit', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      recordVideo: { dir: RECORDINGS_DIR, size: { width: 1280, height: 800 } },
    });
    const page = await context.newPage();

    await page.goto('/');
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Tourist · Ananya Nair/i }).click();

    await page.getByLabel('Search destination or tour').fill('Alleppey');
    const card = page.getByTestId('tour-card-alleppey-sunrise-backwater-boat');
    await expect(card).toBeVisible();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf1-search.png'), fullPage: true });

    // Axe check 1: Explore Tours
    const axeTours = await new AxeBuilder({ page }).disableRules(['color-contrast-enhanced']).analyze();
    const seriousTours = axeTours.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(seriousTours, JSON.stringify(seriousTours, null, 2)).toEqual([]);

    await card.getByRole('button', { name: 'Book' }).first().click();
    await page.getByRole('button', { name: /Pay ₹/i }).click();
    await expect(page.getByTestId('qr-ticket-card')).toBeVisible();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf1-qr-ticket.png'), fullPage: true });

    // Axe check 2: QR Ticket
    const axeQr = await new AxeBuilder({ page }).analyze();
    const seriousQr = axeQr.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(seriousQr, JSON.stringify(seriousQr, null, 2)).toEqual([]);

    // Mobile 390px usability check
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('navigation', { name: 'Mobile bottom navigation' })).toBeVisible();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf1-mobile-390.png') });

    const videoPath = await page.video()?.path();
    await context.close();
    if (videoPath) {
      copyFileSync(videoPath, join(RECORDINGS_DIR, 'wf1-walkthrough.webm'));
    }
  });

  test('Workflow 2: Live Pickup Map, Simulated GPS & MapFallback + Axe Audit', async ({ page }) => {
    // Provide lightweight 1x1 PNG tile stub so Leaflet renders in offline sandbox before testing tile fallback
    const blankPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    await page.route('**/*openstreetmap.org/**', (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: blankPng }),
    );

    await page.goto('/');
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Admin · Priya Varma/i }).click();

    await page.getByRole('button', { name: /Start GPS/i }).click();
    await page.getByRole('button', { name: 'Minimize' }).click();
    await page.getByRole('button', { name: 'Live Pickup', exact: true }).click();
    await expect(page.getByTestId('leaflet-map')).toBeVisible();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf2-pickup-map.png'), fullPage: true });

    // Axe check 3: Live Pickup
    const axePickup = await new AxeBuilder({ page }).analyze();
    const seriousPickup = axePickup.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(seriousPickup, JSON.stringify(seriousPickup, null, 2)).toEqual([]);

    await page.getByRole('button', { name: 'Simulate Tile Failure' }).click();
    await expect(page.getByTestId('pickup-fallback-card')).toBeVisible();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf2-map-fallback.png'), fullPage: true });
  });

  test('Workflow 3: Inject Rain -> Notification -> One-Tap Reschedule -> Booking Updated + Axe Audit', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Tourist · Ananya Nair/i }).click();

    // Tourist books Alleppey morning boat first
    const card = page.getByTestId('tour-card-alleppey-sunrise-backwater-boat');
    await card.getByRole('button', { name: 'Book' }).first().click();
    await page.getByRole('button', { name: /Pay ₹/i }).click();
    await expect(page.getByTestId('qr-ticket-card')).toBeVisible();

    // Admin injects RAIN & inspects Weather AI Ops
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Admin · Priya Varma/i }).click();
    await page.getByRole('button', { name: 'Inject RAIN' }).click();
    await expect(page.getByTestId('ai-mode-badge').first()).toBeVisible();
    await page.getByRole('button', { name: 'Minimize' }).click();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf3-admin-weather.png'), fullPage: true });

    // Axe check 4: Admin Weather Ops
    const axeAdmin = await new AxeBuilder({ page }).analyze();
    const seriousAdmin = axeAdmin.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(seriousAdmin, JSON.stringify(seriousAdmin, null, 2)).toEqual([]);

    // Switch back to Tourist -> see cancellation notice -> 1-tap reschedule
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Tourist · Ananya Nair/i }).click();

    const cancelCard = page.getByTestId('cancellation-alert-card').first();
    await expect(cancelCard).toBeVisible();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf3-cancellation-notice.png'), fullPage: true });

    await cancelCard.getByRole('button', { name: /Reschedule to/i }).click();
    await expect(page.getByText(/Rescheduled in one tap/i)).toBeVisible();
    await expect(page.getByTestId('qr-ticket-card')).toBeVisible();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf3-one-tap-rescheduled.png'), fullPage: true });
  });

  test('Role Guard & Guide Check-In Screen + Axe Audit', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Tourist · Ananya Nair/i }).click();

    // Tourist blocked from admin route via client guard
    await page.goto('/admin/weather');
    await expect(page.getByTestId('rbac-forbidden')).toBeVisible();

    // Guide signs in -> Guide Gate screen + Axe check 5
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Guide · Arjun Menon/i }).click();
    await expect(page.getByRole('heading', { name: /Camera & Manual QR Check-In/i })).toBeVisible();

    const axeGuide = await new AxeBuilder({ page }).analyze();
    const seriousGuide = axeGuide.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(seriousGuide, JSON.stringify(seriousGuide, null, 2)).toEqual([]);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf4-guide-gate.png'), fullPage: true });
  });
});
