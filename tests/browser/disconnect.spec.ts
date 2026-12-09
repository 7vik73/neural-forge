import { test, expect } from '@playwright/test';
import { seedBrowserAccount } from './fixtures';
let fixture: Awaited<ReturnType<typeof seedBrowserAccount>>, auth: any;
test.beforeAll(async ({ request }) => {
  fixture = await seedBrowserAccount();
  auth = await fixture.login(request);
  const { encrypt } = await import('../../apps/backend/dist/infrastructure/security.js');
  await fixture.db.withWorkspace(fixture.workspace.id, () =>
    fixture.db.connection.create({
      data: {
        name: 'Fixture Google account',
        kind: 'google',
        status: 'connected',
        secret: encrypt({ apps: 'gmail,calendar,drive' }),
      },
    }),
  );
});
test.afterAll(async () => fixture?.cleanup());
test('disconnecting Gmail preserves the Google Calendar connection', async ({ page, context }) => {
  await context.addCookies(auth.cookies);
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto(`/w/${fixture.workspace.id}?view=connections`);
  const gmail = page
    .locator('.settings-card')
    .filter({ has: page.getByRole('heading', { name: 'Gmail', exact: true }) });
  await gmail.locator('summary').click();
  await gmail.getByRole('button', { name: 'Disconnect Gmail', exact: true }).click();
  await expect(gmail.getByText('No connection yet', { exact: true })).toBeVisible();
  const calendar = page
    .locator('.settings-card')
    .filter({ has: page.getByRole('heading', { name: 'Google Calendar', exact: true }) });
  await expect(calendar.getByText('1 connection', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Google Sheets', exact: true })).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Connect Gmail account', exact: true }),
  ).toBeVisible();
});
