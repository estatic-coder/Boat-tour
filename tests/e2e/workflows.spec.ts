import { mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const SCREENSHOTS_DIR = join(process.cwd(), 'docs', 'screenshots');
const RECORDINGS_DIR = join(process.cwd(), 'docs', 'recordings');
const TMP_VIDEO_DIR = join('/tmp', 'ke-playwright-videos');

mkdirSync(SCREENSHOTS_DIR, { recursive: true });
mkdirSync(RECORDINGS_DIR, { recursive: true });
mkdirSync(TMP_VIDEO_DIR, { recursive: true });

test.describe('Antigravity Frontend Verification (VITE_API_MODE=mock)', () => {
  test('Workflow 1 (Desktop 1280px & Mobile 390px): Search -> Book -> QR Ticket + Axe Audit', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      recordVideo: { dir: TMP_VIDEO_DIR, size: { width: 1280, height: 800 } },
    });
    await context.addInitScript(() => sessionStorage.setItem('ke_v3_loader_seen', '1'));
    const page = await context.newPage();

    await page.goto('/');
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Tourist · Ananya Nair/i }).click();

    await page.getByLabel('Search destination or tour').fill('Alleppey');
    const card = page.getByTestId('tour-card-alleppey-sunrise-backwater-boat');
    await expect(card).toBeVisible();

    // F5 Read-Only AI Concierge check
    await page.getByTestId('f5-concierge-input').fill('Boat tour in Alleppey');
    await page.getByRole('button', { name: /Ask AI Concierge/i }).click();
    await expect(page.getByTestId('f5-concierge-result')).toBeVisible();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf1-search.png'), fullPage: true });

    // Axe check 1: Explore Tours
    const axeTours = await new AxeBuilder({ page }).disableRules(['color-contrast-enhanced']).analyze();
    const seriousTours = axeTours.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(seriousTours, JSON.stringify(seriousTours, null, 2)).toEqual([]);

    // Key Screen 2: Tour Detail Modal (F1 Health + 48h WeatherSkyCard) + Axe check 2
    await card.getByRole('button', { name: /Details & 48h Weather/i }).click();
    await expect(page.getByText(/Monsoon & Backwater Outlook/i)).toBeVisible();
    const axeDetail = await new AxeBuilder({ page }).analyze();
    expect(axeDetail.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v2-detail-desktop.png') });
    await page.getByRole('button', { name: 'Close modal' }).click();

    // Key Screen 3: Checkout Modal Stepper + F2 Weather Guard Choice + F11 Consent Default + Axe check 3
    await card.getByRole('button', { name: 'Book' }).first().click();
    await expect(page.getByTestId('f11-voice-consent-checkbox')).not.toBeChecked();
    await page.getByTestId('weather-guard-reschedule').click();
    await expect(page.getByRole('button', { name: /Pay ₹/i })).toBeVisible();
    const axeCheckout = await new AxeBuilder({ page }).analyze();
    expect(axeCheckout.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v2-checkout-desktop.png') });
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v3-booking.png') });
    await page.getByRole('button', { name: /Pay ₹/i }).click();
    await expect(page.getByTestId('qr-ticket-card')).toBeVisible();
    await page.getByRole('button', { name: /Screen Boosted for Scanner|Brighten Pass for Scanner/i }).click();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf1-qr-ticket.png'), fullPage: true });
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v2-boarding-pass.png'), fullPage: true });
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v3-ticket.png'), fullPage: true });

    // Key Screen 4: Axe check 4: QR Ticket + F9 Share Pickup
    const axeQr = await new AxeBuilder({ page }).analyze();
    const seriousQr = axeQr.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(seriousQr, JSON.stringify(seriousQr, null, 2)).toEqual([]);

    await page.getByRole('button', { name: /Share pickup/i }).click();
    await expect(page.getByTestId('f9-share-modal')).toBeVisible();
    await page.getByRole('button', { name: /Open Live Share View/i }).click();
    await expect(page.getByTestId('share-valid-card')).toBeVisible();
    await page.goto('/tours');

    // F6 Sold-Out Waitlist Join check on Trivandrum French walk
    await page.getByLabel('Search destination or tour').fill('Trivandrum');
    const waitlistBtn = page.getByRole('button', { name: 'Join Waitlist' }).first();
    if (await waitlistBtn.isVisible().catch(() => false)) {
      await waitlistBtn.click();
      await expect(page.getByText(/Added to Smart Waitlist/i)).toBeVisible();
    }
    await page.getByLabel('Search destination or tour').fill('');

    // Mobile 390px usability check (Ticket + Filter BottomSheet + No Horizontal Overflow)
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('navigation', { name: 'Mobile bottom navigation' })).toBeVisible();
    const fitsMobileWidth = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(fitsMobileWidth).toBe(true);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf1-mobile-390.png') });
    await page.getByRole('button', { name: 'Filters and schedule drawer' }).click();
    await expect(page.getByRole('dialog', { name: 'Filter Tours' })).toBeVisible();
    await page.getByRole('button', { name: 'Close sheet' }).click();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v2-discovery-mobile.png') });

    const videoPath = await page.video()?.path();
    await context.close();
    if (videoPath) {
      copyFileSync(videoPath, join(RECORDINGS_DIR, 'wf1-walkthrough.webm'));
    }
  });

  test('Workflow 2: Live Pickup Map, Simulated GPS & MapFallback + Axe Audit', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('ke_v3_loader_seen', '1'));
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
    await expect(page.getByTestId('f10-voyage-line')).toBeVisible();
    await expect(page.getByTestId('f10-boat-marker')).toBeVisible();

    // F4 On-Device "Can I Make It?" check
    await expect(page.getByTestId('f4-can-i-make-it')).toBeVisible();
    await page.getByRole('button', { name: /Simulate Nearby Stay/i }).click();
    await expect(page.getByText(/Leave Now|Leave in|Tight Timing/i).first()).toBeVisible();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf2-pickup-map.png'), fullPage: true });
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v2-live-pickup-f4.png'), fullPage: true });

    // Reduced-motion check disables boat ripple / bobbing classes cleanly
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.getByText('Reduced Motion Active')).toBeVisible();
    await expect(page.locator('.ke-boat-ripple')).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // Copper Horizon Dark Theme Axe check 3: Live Pickup
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v2-dark-mode.png'), fullPage: true });
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v3-pickup-map.png'), fullPage: true });
    const axePickup = await new AxeBuilder({ page }).analyze();
    const seriousPickup = axePickup.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(seriousPickup, JSON.stringify(seriousPickup, null, 2)).toEqual([]);

    await page.getByRole('button', { name: 'Simulate Tile Failure' }).click();
    await expect(page.getByTestId('pickup-fallback-card')).toBeVisible();
    await expect(page.getByTestId('map-fallback-svg')).toBeVisible();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf2-map-fallback.png'), fullPage: true });
    await page.getByRole('button', { name: 'Show Map' }).click();
    await expect(page.getByTestId('leaflet-map')).toBeVisible();
    await expect(page.getByTestId('f10-boat-marker')).toBeVisible();

    // Mobile 390px Live Pickup sheet check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Pickup Sheet' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v2-live-pickup-mobile.png') });
    await page.getByRole('button', { name: 'Close sheet' }).click();
  });

  test('Workflow 3: Inject Rain -> Notification -> One-Tap Reschedule -> Booking Updated + Axe Audit', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('ke_v3_loader_seen', '1'));
    await page.goto('/');
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Tourist · Ananya Nair/i }).click();

    // Tourist books Alleppey morning boat first
    const card = page.getByTestId('tour-card-alleppey-sunrise-backwater-boat');
    await card.getByRole('button', { name: 'Book' }).first().click();
    await page.getByRole('button', { name: /Pay ₹/i }).click();
    await expect(page.getByTestId('qr-ticket-card')).toBeVisible();

    // Admin injects RAIN & inspects Weather AI Ops + F6 Recovery + F3 Hash Chain
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Admin · Priya Varma/i }).click();
    await page.getByRole('button', { name: 'Inject RAIN' }).click();
    await expect(page.getByTestId('ai-mode-badge').first()).toBeVisible();
    await expect(page.getByTestId('f6-recovery-dashboard')).toBeVisible();
    await page.getByRole('button', { name: /Verify Hash Chain \(F3\)/i }).click();
    await expect(page.getByTestId('f3-chain-result')).toContainText(/Verified/i);
    await page.getByRole('button', { name: 'Minimize' }).click();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf3-admin-weather.png'), fullPage: true });
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v3-admin-weather.png'), fullPage: true });

    // Axe check 4: Admin Weather Ops
    const axeAdmin = await new AxeBuilder({ page }).analyze();
    const seriousAdmin = axeAdmin.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(seriousAdmin, JSON.stringify(seriousAdmin, null, 2)).toEqual([]);

    // F7 Guide No-Show Recovery + Legacy Import check
    await page.getByRole('button', { name: 'Expand' }).click();
    await page.getByRole('button', { name: /Missing Guide \+25m/i }).click();
    await page.getByRole('button', { name: 'Minimize' }).click();
    await page.getByRole('button', { name: 'Alerts', exact: true }).click();
    await expect(page.getByTestId('f7-guide-replacements')).toBeVisible();
    await page.getByRole('button', { name: 'Approve Replacement' }).first().click();
    await expect(page.getByTestId('f7-guide-replacements')).toContainText(/APPROVED/i);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v2-admin-alerts-f7.png'), fullPage: true });

    // Switch back to Tourist -> see F2 pre-selected Weather Guard + F3 Decision Receipt -> 1-tap reschedule
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Tourist · Ananya Nair/i }).click();

    const cancelCard = page.getByTestId('cancellation-alert-card').first();
    await expect(cancelCard).toBeVisible();
    await expect(cancelCard).toContainText(/Weather Guard pre-selected/i);
    const axeCancel = await new AxeBuilder({ page }).analyze();
    expect(axeCancel.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf3-cancellation-notice.png'), fullPage: true });

    await cancelCard.getByRole('button', { name: /Reschedule to/i }).click();
    await expect(page.getByText(/Rescheduled in one tap/i)).toBeVisible();
    await expect(page.getByTestId('qr-ticket-card')).toBeVisible();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf3-one-tap-rescheduled.png'), fullPage: true });
  });

  test('Role Guard & Guide Check-In Screen + Axe Audit', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('ke_v3_loader_seen', '1'));
    await page.goto('/');
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Tourist · Ananya Nair/i }).click();

    // Tourist blocked from admin route via client guard
    await page.goto('/admin/weather');
    await expect(page.getByTestId('rbac-forbidden')).toBeVisible();

    // F9 Expired Share Link verification (410 state)
    await page.goto('/share/expired-demo-token');
    await expect(page.getByTestId('share-expired-card')).toBeVisible();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v2-share-expired.png') });
    await page.goto('/');

    // Guide signs in -> Invalid sample + F8 Offline scan -> Queue -> Batch Sync + Axe + 390px
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Guide · Arjun Menon/i }).click();
    await expect(page.getByRole('heading', { name: /Camera & Manual QR Check-In/i })).toBeVisible();
    await page.getByRole('button', { name: 'Load Invalid Sample' }).click();
    await page.getByRole('button', { name: 'Verify & Check In' }).click();
    await expect(page.getByTestId('checkin-verify-result')).toContainText(/INVALID/i);

    await page.getByRole('button', { name: /Simulate Offline Mode/i }).click();
    await page.getByRole('button', { name: 'Load Valid Demo Pass' }).click();
    await page.getByRole('button', { name: 'Verify & Check In' }).click();
    await expect(page.getByTestId('f8-offline-bar')).toContainText(/Queued: 1/i);
    await page.getByTestId('f8-sync-btn').click();
    await expect(page.getByTestId('f8-sync-summary')).toContainText(/1 accepted/i);

    const axeGuide = await new AxeBuilder({ page }).analyze();
    const seriousGuide = axeGuide.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(seriousGuide, JSON.stringify(seriousGuide, null, 2)).toEqual([]);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'wf4-guide-gate.png'), fullPage: true });
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v3-guide-scan.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    const guideFits = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(guideFits).toBe(true);
    const signOutBox = await page.getByRole('button', { name: 'Sign out' }).boundingBox();
    expect(signOutBox && signOutBox.x + signOutBox.width <= 390).toBe(true);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v2-guide-mobile.png') });
  });

  test('V2.1 F10 10x Curved Sail + F11 Arrival Call Blast + RBAC + Axe + Video', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      recordVideo: { dir: TMP_VIDEO_DIR, size: { width: 1280, height: 800 } },
    });
    await context.addInitScript(() => sessionStorage.setItem('ke_v3_loader_seen', '1'));
    const page = await context.newPage();

    // 1. Tourist RBAC block on /admin/calls + enable F11 consent in /account
    await page.goto('/');
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Tourist · Ananya Nair/i }).click();
    await page.goto('/admin/calls');
    await expect(page.getByTestId('rbac-forbidden')).toBeVisible();

    await page.goto('/account');
    const consentBox = page.getByTestId('f11-voice-consent-checkbox');
    await expect(consentBox).not.toBeChecked();
    await consentBox.check();
    await page.getByRole('button', { name: 'Save Voice Alert Settings' }).click();
    await expect(page.getByTestId('f11-account-voice-saved')).toBeVisible();

    // 2. Admin navigates to Live Pickup (BOARDING), starts 10x Sail along curved Alleppey GeoJSON route
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Admin · Priya Varma/i }).click();

    await page.route('**/*openstreetmap.org/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
      }),
    );

    await page.getByRole('button', { name: 'Live Pickup', exact: true }).click();
    await expect(page.getByTestId('leaflet-map')).toBeVisible();
    await expect(page.getByText(/Phase: BOARDING/i)).toBeVisible();
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'f10-boarding.png') });

    await page.getByRole('button', { name: /Start boat sail/i }).click();
    await page.getByRole('button', { name: 'Minimize' }).click();

    await expect(page.getByTestId('f10-boat-marker')).toBeVisible();
    await expect(page.getByTestId('f10-approaching-banner')).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'f10-approaching.png') });

    // Sail reaches dock & advances cleanly into COMPLETED summary (clicking Complete Voyage Summary if paused at ARRIVED)
    await expect(page.getByText(/Phase: (ARRIVED|COMPLETED)/i)).toBeVisible({ timeout: 12_000 });
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'f10-arrived.png') });
    const completeBtn = page.getByRole('button', { name: 'Complete Voyage Summary' });
    if (await completeBtn.isVisible().catch(() => false)) {
      await completeBtn.click();
    }
    await expect(page.getByTestId('f10-trip-complete')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Phase: COMPLETED/i)).toBeVisible();
    await page.getByRole('button', { name: 'Submit Rating' }).click();
    const axeComplete = await new AxeBuilder({ page }).analyze();
    expect(axeComplete.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'f10-completed-trip.png'), fullPage: true });

    // 3. Admin Call Campaigns Console (auto-triggered on <=5m approach; masked phones, fixture statuses, Retry failed)
    await page.getByRole('button', { name: 'Calls', exact: true }).click();
    await expect(page.getByTestId('f11-admin-calls-view')).toBeVisible();
    await expect(page.getByTestId('ai-mode-badge').first()).toContainText(/SIMULATION/i);
    const table = page.getByTestId('f11-campaign-table');
    await expect(table).toContainText('ANSWERED');
    await expect(table).toContainText('NO_ANSWER');
    await expect(table).toContainText('SKIPPED_QUIET_HOURS');
    await expect(table).toContainText('+91******1234');
    await expect(table).not.toContainText('+919876541234');
    await page.getByRole('button', { name: /Retry failed/i }).click();
    const axeCalls = await new AxeBuilder({ page }).analyze();
    expect(axeCalls.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'f11-admin-campaigns.png'), fullPage: true });

    // 4. Guide App "Guests Alerted (F11)" + masked phone + "Wait 3 more minutes"
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Guide · Arjun Menon/i }).click();
    const guideCard = page.getByTestId('f11-guide-guests-alerted');
    await expect(guideCard).toBeVisible();
    await expect(guideCard).toContainText('Kavya Menon');
    await expect(guideCard).toContainText('+91*****7821');
    await guideCard.getByRole('button', { name: 'Wait 3 more minutes' }).click();
    await expect(guideCard).toContainText(/Waiting \+3 min confirmed/i);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'f11-guide-alerts.png'), fullPage: true });

    // 5. Tourist signs back in -> sees SIMULATION Incoming Call Preview + answers "1: I'm coming"
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Tourist · Ananya Nair/i }).click();
    const callModal = page.getByTestId('f11-incoming-call-modal');
    await expect(callModal).toBeVisible();
    await expect(callModal).toContainText(/SIMULATION/i);
    const axeCallModal = await new AxeBuilder({ page }).analyze();
    expect(axeCallModal.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'f11-incoming-call.png') });
    await callModal.getByRole('button', { name: /1: I'm coming/i }).click();
    await expect(callModal).toBeHidden();

    const videoPath = await page.video()?.path();
    await context.close();
    if (videoPath) {
      copyFileSync(videoPath, join(RECORDINGS_DIR, 'v2-1-sail-and-calls.webm'));
    }
  });

  test('V3 Copper Horizon: Instant Hero, Enlarged TideWatch Brand, Smooth Transition & Full-Width Fit + /dev/loader', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      recordVideo: { dir: TMP_VIDEO_DIR, size: { width: 1280, height: 800 } },
    });
    const page = await context.newPage();

    // 1. Instant interactive landing with zero blocking loader overlay
    await page.goto('/');
    await expect(page.getByTestId('site-loader')).toHaveCount(0);
    await expect(page).toHaveTitle(/TideWatch/i);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/One pass for every/i);

    await page.keyboard.press('Tab');
    const focusedTag = await page.evaluate(() => document.activeElement?.tagName ?? '');
    expect(['BUTTON', 'A', 'INPUT']).toContain(focusedTag);

    const axeLanding = await new AxeBuilder({ page }).analyze();
    expect(axeLanding.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v3-landing-desktop.png'), fullPage: true });

    // 2. Smooth page transition ('/' -> '/tours') without blocking loading screen
    await page.getByRole('button', { name: 'Book a tour' }).first().click();
    await expect(page.getByTestId('site-loader')).toHaveCount(0);
    await expect(page.locator('.ch-page-enter')).toBeVisible();
    await expect(page.getByLabel('Search destination or tour')).toBeVisible();

    // 3. Full-width 1920px monitor fit (no artificial 1280px side gutters)
    await page.setViewportSize({ width: 1920, height: 1080 });
    const mainWidth = await page.locator('main').evaluate((el) => Math.round(el.getBoundingClientRect().width));
    expect(mainWidth).toBeGreaterThanOrEqual(1850);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v3-tours-1920.png') });

    // 4. Mobile 390px Landing check (zero horizontal overflow)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const mobileFits = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(mobileFits).toBe(true);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v3-landing-mobile.png'), fullPage: true });

    // 5. Optional /dev/loader scrubber screenshots remain intact
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/dev/loader');
    await expect(page.getByTestId('dev-loader-stage')).toBeVisible();
    for (const pct of [0, 25, 50, 75, 100]) {
      await page.getByRole('button', { name: `${pct}%`, exact: true }).click();
      await page.screenshot({ path: join(SCREENSHOTS_DIR, `v3-loader-${pct}.png`) });
    }
    await page.getByTestId('dev-loader-reduced-toggle').click();
    await expect(page.getByTestId('dev-loader-ship')).toHaveAttribute('data-reduced-motion', 'true');
    await expect(page.locator('.ke-boat-bob')).toHaveCount(0);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'v3-loader-reduced.png') });

    const v3Video = await page.video()?.path();
    await context.close();
    if (v3Video) {
      copyFileSync(v3Video, join(RECORDINGS_DIR, 'v3-loader-reveal.webm'));
    }
  });

  test('Admin Weather Cancellation Mass Call: unclear weather cancels trip and blasts localized calls', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 820 } });
    const page = await context.newPage();

    await page.goto('/');
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Tourist · Ananya Nair/i }).click();
    await page.goto('/account');
    await page.getByTestId('f11-voice-consent-checkbox').check();
    await page.getByRole('button', { name: 'Save Voice Alert Settings' }).click();
    await expect(page.getByTestId('f11-account-voice-saved')).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Admin · Priya Varma/i }).click();

    await page.getByTestId('admin-weather-mass-call-btn').click();
    await expect(page.getByTestId('admin-weather-mass-call-panel')).toContainText(/Mass Call Sent/i);

    await page.getByRole('button', { name: 'Calls', exact: true }).click();
    const callsView = page.getByTestId('f11-admin-calls-view');
    await expect(callsView).toContainText('WEATHER CANCELLATION MASS CALL');
    await expect(callsView).toContainText('1: Acknowledged');
    await expect(callsView).toContainText('2: Need Callback');
    await expect(callsView).toContainText(/cancelled due to unclear and unsafe weather/i);
    await expect(page.getByTestId('f11-campaign-table')).toContainText('Chloe Dubois');
    const axeMass = await new AxeBuilder({ page }).analyze();
    expect(axeMass.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
    await page.screenshot({ path: join(SCREENSHOTS_DIR, 'admin-weather-mass-call.png'), fullPage: true });

    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Tourist · Ananya Nair/i }).click();
    const callModal = page.getByTestId('f11-incoming-call-modal');
    await expect(callModal).toBeVisible();
    await expect(callModal).toContainText(/WEATHER CANCEL CALL/i);
    await callModal.getByRole('button', { name: /1: Acknowledge notice/i }).click();
    await expect(callModal).toBeHidden();

    await context.close();
  });
});
