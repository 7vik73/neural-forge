import { test, expect } from '@playwright/test';
import { seedBrowserAccount, headers } from './fixtures';
let fixture: Awaited<ReturnType<typeof seedBrowserAccount>>, auth: any;
test.beforeAll(async ({ request }) => {
  fixture = await seedBrowserAccount();
  auth = await fixture.login(request);
});
test.beforeEach(async ({ context }) => context.addCookies(auth.cookies));
test.afterAll(async () => fixture?.cleanup());
test('guided creation runs real processing and keeps inline results in the editor', async ({
  page,
}) => {
  await page.goto(`/w/${fixture.workspace.id}`);
  await expect(page.getByRole('heading', { name: 'Your workflows', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Templates', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'My notes', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Create workflow', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search triggers', exact: true }).fill('click Run');
  await page.locator('[data-operation="trigger.manual"]').click();
  await page.getByLabel('Workflow name', { exact: true }).fill('Browser processing workflow');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: '+ Add action', exact: true }).click();
  await page.getByLabel('Show advanced tools', { exact: true }).check();
  await page.getByRole('searchbox', { name: 'Search actions', exact: true }).fill('Format text');
  await page.locator('[data-operation="data.text"]').click();
  await page.getByLabel('Formatting', { exact: true }).selectOption('upper');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByLabel('Text for a manual test', { exact: true }).fill('Mixed Case');
  await page.getByRole('button', { name: 'Check setup', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Setup looks good' })).toBeVisible();
  await page.getByRole('button', { name: 'Test', exact: true }).click();
  const results = page.getByRole('region', { name: 'Run results' });
  await expect(results.getByText('Succeeded', { exact: true })).toBeVisible({ timeout: 30000 });
  await results.locator('summary').filter({ hasText: 'succeeded' }).last().click();
  await expect(results.getByText('MIXED CASE', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/view=builder/);
  await page.screenshot({ path: '.local/rework-editor.png', fullPage: true });
});
test('email phrasing returns only Gmail and Outlook triggers', async ({ page }) => {
  await page.goto(`/w/${fixture.workspace.id}`);
  await page.getByRole('button', { name: 'Create workflow', exact: true }).click();
  for (const query of ['receive mail', 'when I get email', 'when email received']) {
    await page.getByRole('searchbox', { name: 'Search triggers', exact: true }).fill(query);
    await expect(page.locator('[data-operation="trigger.gmail"]')).toBeVisible();
    await expect(page.locator('[data-operation="trigger.outlook"]')).toBeVisible();
    await expect(page.locator('[data-operation="trigger.slack"]')).toHaveCount(0);
    await expect(page.locator('[data-operation="trigger.telegram"]')).toHaveCount(0);
  }
  await page.locator('[data-operation="trigger.gmail"]').click();
  await expect(
    page.getByRole('button', { name: '+ Connect another Gmail account', exact: true }),
  ).toBeVisible();
  await page.getByLabel('Which emails?', { exact: true }).selectOption('filters');
  await expect(page.getByLabel('Sender contains', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Must have an attachment', { exact: true })).toBeVisible();
});
test('settings accept other timezones and expose defaults for every service', async ({ page }) => {
  await page.goto(`/w/${fixture.workspace.id}?view=settings`);
  await page.getByLabel('Workspace timezone', { exact: true }).fill('Pacific/Auckland');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByText('Settings saved.', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Workspace timezone', { exact: true })).toHaveValue(
    'Pacific/Auckland',
  );
  for (const label of [
    'Default Gmail sender',
    'Default Outlook sender',
    'Default Slack connection',
    'Default Telegram connection',
    'Default Discord connection',
    'Default Google Drive connection',
    'Default Google Calendar connection',
    'Default Google Gemini connection',
  ])
    await expect(page.getByLabel(label, { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: '.local/rework-settings-mobile.png', fullPage: true });
});
test('workflow trash is reversible and restores as off', async ({ page }) => {
  const created = await page.request.post(`/api/v1/workspaces/${fixture.workspace.id}/workflows`, {
    headers,
    data: {
      name: 'Trash fixture',
      definition: {
        schemaVersion: 1,
        nodes: [],
        edges: [],
        settings: { timezone: 'UTC', maxItems: 1000 },
      },
    },
  });
  expect(created.ok()).toBe(true);
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto(`/w/${fixture.workspace.id}`);
  await page.getByRole('button', { name: 'Move Trash fixture to Trash', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Move Trash fixture to Trash', exact: true }),
  ).toHaveCount(0);
  await page.goto(`/w/${fixture.workspace.id}?view=settings`);
  await page.getByRole('button', { name: 'Restore as Off', exact: true }).click();
  await expect(page.getByText('Nothing in Trash.', { exact: true })).toBeVisible();
  const flows = await (
    await page.request.get(`/api/v1/workspaces/${fixture.workspace.id}/workflows`, { headers })
  ).json();
  expect(flows.find((w: any) => w.name === 'Trash fixture').enabled).toBe(false);
});

test('changing a trigger preserves the existing actions', async ({ page }) => {
  const created = await page.request.post(`/api/v1/workspaces/${fixture.workspace.id}/workflows`, {
    headers,
    data: {
      name: 'Replace trigger',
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
          {
            id: 'format',
            type: 'data.text',
            version: 1,
            label: 'Format text',
            config: { operation: 'trim' },
            inputs: { text: { kind: 'constant', value: 'example' } },
          },
        ],
        edges: [
          { id: 'e', source: 'start', target: 'format', sourcePort: 'out', targetPort: 'in' },
        ],
        settings: { timezone: 'UTC', maxItems: 1000 },
      },
    },
  });
  const workflow = await created.json();
  await page.goto(`/w/${fixture.workspace.id}?view=builder&id=${workflow.id}`);
  await page.getByRole('button', { name: 'Change trigger', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search triggers', exact: true }).fill('schedule');
  await page.locator('[data-operation="trigger.schedule"]').click();
  await page.getByLabel('At what time?', { exact: true }).fill('16:45');
  await expect(page.locator('.simple-step').filter({ hasText: 'Format text' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Check setup', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Setup looks good' })).toBeVisible();
  const saved = await (
    await page.request.get(`/api/v1/workspaces/${fixture.workspace.id}/workflows/${workflow.id}`, {
      headers,
    })
  ).json();
  expect(saved.draft.nodes.map((n: any) => n.type)).toEqual(['trigger.schedule', 'data.text']);
  expect(saved.draft.nodes[0].config.cron).toBe('45 16 * * *');
});
