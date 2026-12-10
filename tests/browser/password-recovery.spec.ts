import { test, expect } from '@playwright/test';

test('password recovery submits to the supported recover endpoint', async ({ page }) => {
  let recoveryRequest = false;
  await page.route('**/api/v1/auth/recover', async route => {
    recoveryRequest = true;
    expect(route.request().method()).toBe('POST');
    expect(route.request().postDataJSON()).toEqual({ token: 'synthetic-recovery-token', password: 'Synthetic-fixture-password-123' });
    await route.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/v1/auth/reset', async () => { throw new Error('The retired reset endpoint must not be used.'); });
  await page.goto('/login#reset=synthetic-recovery-token');
  await expect(page.getByRole('heading', { name: 'Reset your password.' })).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill('Synthetic-fixture-password-123');
  await page.getByRole('button', { name: 'Change password', exact: true }).click();
  await expect(page.getByText('Password changed. Sign in with your new password.', { exact: true })).toBeVisible();
  expect(recoveryRequest).toBe(true);
});
