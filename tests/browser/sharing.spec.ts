import { test, expect } from '@playwright/test';
import { seedBrowserAccount, headers } from './fixtures';
let fixture: Awaited<ReturnType<typeof seedBrowserAccount>>, auth: any;
test.beforeAll(async ({ request }) => {
  fixture = await seedBrowserAccount();
  auth = await fixture.login(request);
});
test.afterAll(async () => fixture?.cleanup());
test('login and signup stay small and link to each other', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByLabel('Username', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Create account', exact: true }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByLabel('Timezone', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Display name', { exact: true })).toHaveCount(0);
});
test('shared viewers inspect workflows but cannot edit or create', async ({ browser, request }) => {
  await request.storageState();
  const owner = await browser.newContext();
  await owner.addCookies(auth.cookies);
  const ownerPage = await owner.newPage();
  await ownerPage.goto(`/w/${fixture.workspace.id}`);
  const created = await ownerPage.request.post(
    `/api/v1/workspaces/${fixture.workspace.id}/workflows`,
    {
      headers,
      data: {
        name: 'Shared workflow',
        definition: {
          schemaVersion: 1,
          nodes: [
            {
              id: 'start',
              type: 'trigger.manual',
              version: 1,
              label: 'Start',
              config: {},
              inputs: {},
            },
          ],
          edges: [],
          settings: { timezone: 'UTC', maxItems: 1000 },
        },
      },
    },
  );
  const workflow = await created.json();
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto('/signup');
    await page.getByLabel('Username', { exact: true }).fill(fixture.prefix + '_viewer');
    await page.getByLabel('Password', { exact: true }).fill(fixture.password);
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Your workflows', exact: true })).toBeVisible();
    await ownerPage.request.post(`/api/v1/workspaces/${fixture.workspace.id}/members`, {
      headers,
      data: { username: fixture.prefix + '_viewer', role: 'viewer' },
    });
    await page.goto(`/w/${fixture.workspace.id}`);
    await expect(page.getByRole('button', { name: 'Create workflow', exact: true })).toBeDisabled();
    await page.goto(`/w/${fixture.workspace.id}?view=builder&id=${workflow.id}`);
    await expect(page.getByLabel('Workflow name', { exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Run now', exact: true })).toBeDisabled();
    expect(
      (
        await page.request.post(
          `/api/v1/workspaces/${fixture.workspace.id}/workflows/${workflow.id}/trash`,
          { headers },
        )
      ).status(),
    ).toBe(403);
  } finally {
    await context.close();
    await owner.close();
  }
});
