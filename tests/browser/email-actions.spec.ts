import { test, expect } from '@playwright/test';
import { seedBrowserAccount } from './fixtures';
let fixture: Awaited<ReturnType<typeof seedBrowserAccount>>, auth: any;
const accounts: Record<string, string[]> = {};
test.beforeAll(async ({ request }) => {
  fixture = await seedBrowserAccount();
  auth = await fixture.login(request);
  const { encrypt } = await import('../../apps/backend/dist/infrastructure/security.js');
  await fixture.db.withWorkspace(fixture.workspace.id, async () => {
    for (const [provider, kind] of [
      ['gmail', 'google'],
      ['outlook', 'microsoft'],
    ]) {
      accounts[provider!] = [];
      for (let i = 0; i < 2; i++) {
        const c = await fixture.db.connection.create({
          data: {
            name: `${provider} fixture ${i}`,
            kind: kind as any,
            status: 'configured',
            secret: encrypt({ apps: provider, tokens: '{}' }),
          },
        });
        accounts[provider!]!.push(c.id);
      }
    }
  });
});
test.beforeEach(async ({ context }) => context.addCookies(auth.cookies));
test.afterAll(async () => fixture?.cleanup());

test('advanced categories are hidden consistently and switching them off resets the filter', async ({
  page,
}) => {
  await page.goto(`/w/${fixture.workspace.id}`);
  await page.getByRole('button', { name: 'Create workflow', exact: true }).click();
  await page.locator('[data-operation="trigger.manual"]').click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: '+ Add action', exact: true }).click();
  const filter = page.getByLabel('Filter by service or tool', { exact: true });
  await expect(filter.locator('option[value="logic"]')).toHaveCount(0);
  await expect(filter.locator('option[value="data"]')).toHaveCount(0);
  await page.getByLabel('Show advanced tools', { exact: true }).check();
  await filter.selectOption('logic');
  await expect(page.locator('[data-operation="logic.condition"]')).toBeVisible();
  await page.getByLabel('Show advanced tools', { exact: true }).uncheck();
  await expect(filter).toHaveValue('all');
  await expect(filter.locator('option[value="logic"]')).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Search actions', exact: true }).fill('condition');
  await expect(page.locator('[data-operation="logic.condition"]')).toHaveCount(0);
  await page.getByLabel('Show advanced tools', { exact: true }).check();
  await page.locator('[data-operation="logic.condition"]').click();
  await expect(page.getByLabel('Comparison', { exact: true })).toBeVisible();
  const workflowId = new URL(page.url()).searchParams.get('id')!;
  await expect
    .poll(async () =>
      fixture.db.withWorkspace(fixture.workspace.id, async () => {
        const workflow = await fixture.db.workflow.findUniqueOrThrow({ where: { id: workflowId } });
        return (workflow.draft as any).nodes.some((node: any) => node.type === 'logic.condition');
      }),
    )
    .toBe(true);
  await page.reload();
  await page
    .getByRole('button', { name: /Check a condition/ })
    .first()
    .click();
  await expect(page.getByLabel('Comparison', { exact: true })).toBeVisible();
});

test('email actions inside a list use the current email without exposing message IDs', async ({
  page,
}) => {
  const workflow = await fixture.db.withWorkspace(fixture.workspace.id, () =>
    fixture.db.workflow.create({
      data: {
        name: 'Read each email fixture',
        draft: {
          schemaVersion: 1,
          settings: { timezone: 'UTC', maxItems: 1000 },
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
              id: 'list',
              type: 'logic.foreach',
              version: 1,
              label: 'For each email fixture',
              inputs: { items: { kind: 'constant', value: [{ id: 'email', text: 'Body' }] } },
              config: {
                body: {
                  schemaVersion: 1,
                  settings: { timezone: 'UTC', maxItems: 1000 },
                  nodes: [
                    {
                      id: 'item',
                      type: 'trigger.manual',
                      version: 1,
                      label: 'Current item',
                      config: {},
                      inputs: {},
                    },
                    {
                      id: 'read',
                      type: 'outlook.read',
                      version: 1,
                      label: 'Read current email',
                      config: { connectionId: accounts.outlook![0], emailMode: 'reference' },
                      inputs: {
                        id: {
                          kind: 'reference',
                          nodeId: '$input',
                          path: 'item.id',
                          format: 'none',
                        },
                      },
                    },
                  ],
                  edges: [
                    {
                      id: 'inner',
                      source: 'item',
                      target: 'read',
                      sourcePort: 'out',
                      targetPort: 'in',
                    },
                  ],
                },
              },
            },
          ],
          edges: [
            { id: 'outer', source: 'start', target: 'list', sourcePort: 'out', targetPort: 'in' },
          ],
        },
      },
    }),
  );
  await page.goto(`/w/${fixture.workspace.id}?view=builder&id=${workflow.id}`);
  await page
    .getByRole('button', { name: /For each email fixture/ })
    .first()
    .click();
  await expect(page.getByLabel('Email from earlier step', { exact: true })).toHaveValue(
    '$input|item.id',
  );
  await expect(page.getByLabel('Message ID', { exact: true })).toHaveCount(0);
});

for (const type of ['gmail.read', 'outlook.read', 'gmail.label'])
  test(`${type} selects across pages, saves fixed IDs and clears them on account changes`, async ({
    page,
  }) => {
    const provider = type.split('.')[0]!;
    const workflow = await fixture.db.withWorkspace(fixture.workspace.id, () =>
      fixture.db.workflow.create({
        data: {
          name: `Picker ${type}`,
          draft: {
            schemaVersion: 1,
            settings: { timezone: 'UTC', maxItems: 1000 },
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
                id: 'email',
                type,
                version: 1,
                label: 'Email picker fixture',
                config: { connectionId: accounts[provider]![0], emailMode: 'existing' },
                inputs: {},
              },
            ],
            edges: [
              { id: 'e', source: 'start', target: 'email', sourcePort: 'out', targetPort: 'in' },
            ],
          },
        },
      }),
    );
    const emails = Array.from({ length: 50 }, (_, i) => ({
      id: String(i),
      subject: `Invoice ${i}`,
      from: 'sender@example.com',
      receivedAt: '2026-12-10T00:00:00Z',
      preview: 'Short preview',
    }));
    await page.route('**/connections/*/emails?**', async (route) => {
      const url = new URL(route.request().url()),
        all = url.searchParams.get('all') === 'true',
        second = url.searchParams.get('cursor') === 'second',
        many = url.searchParams.get('search') === 'many';
      await route.fulfill({
        json: {
          items: all ? emails : emails.slice(second ? 25 : 0, second ? 50 : 25),
          cursor: all || second ? undefined : 'second',
          matchCount: many ? null : 50,
          moreThanLimit: many,
          selectionLimit: 50,
        },
      });
    });
    await page.goto(`/w/${fixture.workspace.id}?view=builder&id=${workflow.id}`);
    await page
      .getByRole('button', { name: /Email picker fixture/ })
      .first()
      .click();
    await expect(page.getByLabel('Select Invoice 0', { exact: true })).toBeVisible();
    await page.getByLabel('Select Invoice 0', { exact: true }).check();
    await page.getByRole('button', { name: 'Next page', exact: true }).click();
    await page.getByLabel('Select Invoice 25', { exact: true }).check();
    await expect(page.getByText('2 of 50 emails selected.', { exact: false })).toBeVisible();
    await page
      .getByRole('button', { name: 'Select all matching emails (50)', exact: true })
      .click();
    await expect(page.getByText('50 of 50 emails selected.', { exact: false })).toBeVisible();
    await expect
      .poll(async () =>
        fixture.db.withWorkspace(fixture.workspace.id, async () => {
          const w = await fixture.db.workflow.findUniqueOrThrow({ where: { id: workflow.id } });
          return (w.draft as any).nodes[1].inputs.ids?.value.length;
        }),
      )
      .toBe(50);
    await page.getByLabel('Search emails', { exact: true }).fill('many');
    await expect(
      page.getByRole('button', { name: 'Select all matching emails', exact: true }),
    ).toBeDisabled();
    await expect(page.getByText('50 of 50 emails selected.', { exact: false })).toBeVisible();
    await page
      .getByLabel('Connected account', { exact: true })
      .selectOption(accounts[provider]![1]!);
    await expect(page.getByText('0 of 50 emails selected.', { exact: false })).toBeVisible();
    await expect(page.getByLabel('Message ID', { exact: true })).toHaveCount(0);
    if (type === 'gmail.label')
      await expect(page.getByLabel('Label names (comma separated)', { exact: true })).toBeVisible();
  });
