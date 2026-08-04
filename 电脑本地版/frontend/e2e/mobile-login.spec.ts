import { expect, test } from '@playwright/test';

const LAN_ORIGIN = process.env.E2E_LAN_ORIGIN || 'http://192.168.0.102:3000';

test.use({ storageState: { cookies: [], origins: [] } });

test('mobile LAN login hydrates and controls remain clickable', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-edge', 'LAN login interaction is a mobile-only regression');
  const browserErrors: string[] = [];
  const failedResponses: string[] = [];
  page.on('pageerror', error => browserErrors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) browserErrors.push(message.text());
  });
  page.on('response', response => {
    if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`);
  });

  await page.addInitScript(() => {
    localStorage.setItem('starwrite_device_id', 'starwrite-playwright-edge');
  });
  await page.goto(`${LAN_ORIGIN}/login`);

  await page.locator('input[autocomplete="username"]').fill('starwritee2e2026');
  await page.locator('input[autocomplete="current-password"]').fill('StarWrite-E2E-2026!');
  await page.locator('button[type="submit"]').click();

  const oneTimeCode = page.locator('input[autocomplete="one-time-code"]');
  await oneTimeCode.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {});
  if (await oneTimeCode.isVisible().catch(() => false)) {
    const developmentCode = (await page.locator('.development-code b').textContent())?.trim();
    expect(developmentCode).toMatch(/^\d{6}$/);
    await oneTimeCode.fill(developmentCode!);
    await page.locator('button[type="submit"]').click();
  }

  await expect(page).toHaveURL(`${LAN_ORIGIN}/`);
  await expect(page.locator('.navbar-user-trigger')).toBeVisible();
  await page.locator('.navbar-user-trigger').click();
  await expect(page.locator('.navbar-user-menu')).toBeVisible();
  expect(browserErrors).toEqual([]);
  expect(failedResponses).toEqual([]);
});
