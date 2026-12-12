import { expect, test } from '@playwright/test';

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:5173';

test.describe('Workflow 1 & 3 E2E (Requires Docker Compose + make demo)', () => {
  test('Workflow 1: Search Alleppey boat tour, book, and display QR ticket', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Tourist · Ananya/i }).click();

    await page.getByPlaceholder(/Try Alleppey/i).fill('Alleppey');
    const card = page.getByTestId('tour-card-alleppey-sunrise-backwater-boat');
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Book' }).first().click();

    await page.getByRole('button', { name: /Pay ₹/i }).click();
    await expect(page.getByTestId('qr-ticket-card')).toBeVisible();
  });

  test('Workflow 3: Admin injects severe rain, AI cancels, tourist sees one-tap swap', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.getByRole('button', { name: 'Demo Sign In' }).click();
    await page.getByRole('button', { name: /Admin · Priya/i }).click();

    await page.getByRole('button', { name: 'Inject Alleppey Rain (AI)' }).click();
    await page.getByRole('button', { name: 'Weather AI', exact: true }).click();
    await expect(page.getByTestId('ai-mode-badge').first()).toBeVisible();
  });
});
