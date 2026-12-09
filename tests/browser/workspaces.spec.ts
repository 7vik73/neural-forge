import { test, expect } from '@playwright/test';
import { seedBrowserAccount, headers } from './fixtures';
let fixture: Awaited<ReturnType<typeof seedBrowserAccount>>, auth: any;
test.beforeAll(async ({ request }) => {
  fixture = await seedBrowserAccount();
  auth = await fixture.login(request);
});
test.beforeEach(async ({ context }) => context.addCookies(auth.cookies));
test.afterAll(async () => fixture?.cleanup());
test('workspace menu creates and switches private workspaces', async ({ page }) => {
  await page.goto(`/w/${fixture.workspace.id}`);
  await page.locator('.workspace-menu>summary').click();
  await page.getByRole('button', { name: 'Switch workspace / Members', exact: true }).click();
  await page.getByLabel('New workspace name', { exact: true }).fill('Research');
  await page.getByRole('button', { name: 'Create workspace', exact: true }).click();
  await expect(page.locator('.workspace-menu>summary')).toContainText('Research');
  const research = new URL(page.url()).pathname.split('/')[2];
  expect(research).not.toBe(fixture.workspace.id);
  await page.getByRole('button', { name: 'Create workflow', exact: true }).click();
  await page.getByLabel('Workflow name', { exact: true }).fill('Research only');
  await page.getByRole('button', { name: '← All workflows', exact: true }).click();
  const personal = await (
    await page.request.get(`/api/v1/workspaces/${fixture.workspace.id}/workflows`, { headers })
  ).json();
  expect(personal.some((w: any) => w.name === 'Research only')).toBe(false);
  await page.locator('.workspace-menu>summary').click();
  await page.getByRole('button', { name: 'Switch workspace / Members', exact: true }).click();
  await page.getByRole('button', { name: 'Open Personal', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${fixture.workspace.id}$`));
});
