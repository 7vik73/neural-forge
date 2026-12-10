import { test, expect } from '@playwright/test';
import { seedBrowserAccount, headers } from './fixtures';
let fixture: Awaited<ReturnType<typeof seedBrowserAccount>>, auth: any;
test.beforeAll(async ({ request }) => {
  fixture = await seedBrowserAccount();
  auth = await fixture.login(request);
});
test.beforeEach(async ({ context }) => context.addCookies(auth.cookies));
test.afterAll(async () => fixture?.cleanup());

for (const role of ['viewer', 'editor'])
  test(`invited ${role} gets a private home and keeps it after removal`, async ({
    page,
    browser,
  }) => {
    const response = await page.request.post(`/api/v1/workspaces/${fixture.workspace.id}/invites`, {
      headers,
      data: { role },
    });
    expect(response.ok()).toBe(true);
    const invite = await response.json();
    const context = await browser.newContext({
      baseURL: process.env.TEST_APP_URL ?? 'http://localhost:4300',
    });
    try {
      const memberPage = await context.newPage(),
        username = `${fixture.prefix}_invited_${role}`;
      await memberPage.goto(invite.url);
      await memberPage.getByLabel('Username', { exact: true }).fill(username);
      await memberPage.getByLabel('Password', { exact: true }).fill(fixture.password);
      await memberPage.getByRole('button', { name: 'Create account', exact: true }).click();
      await expect(
        memberPage.getByRole('heading', { name: 'Your workflows', exact: true }),
      ).toBeVisible();
      const user = await fixture.db.user.findUniqueOrThrow({ where: { username } });
      const owned = await fixture.db.workspace.findMany({
        where: { ownerId: user.id, deletedAt: null },
      });
      expect(owned).toHaveLength(1);
      expect(owned[0]!.name).toBe('Personal');
      const privateId = owned[0]!.id;
      await expect(memberPage).toHaveURL(new RegExp(`/w/${privateId}`));
      const spaces = await (await context.request.get('/api/v1/workspaces')).json();
      expect(spaces).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: privateId, role: 'owner' }),
          expect.objectContaining({ id: fixture.workspace.id, role }),
        ]),
      );
      await memberPage.goto(`/w/${fixture.workspace.id}`);
      await expect(
        memberPage.getByRole('heading', { name: 'Your workflows', exact: true }),
      ).toBeVisible();
      await memberPage.goto('/');
      await expect(memberPage).toHaveURL(new RegExp(`/w/${privateId}`));
      await memberPage.goto(`/w/${fixture.workspace.id}`);
      await expect(
        memberPage.getByRole('heading', { name: 'Your workflows', exact: true }),
      ).toBeVisible();
      expect(
        (
          await page.request.delete(
            `/api/v1/workspaces/${fixture.workspace.id}/members/${user.id}`,
            { headers },
          )
        ).ok(),
      ).toBe(true);
      await expect(memberPage).toHaveURL(new RegExp(`/w/${privateId}`), { timeout: 25_000 });
      await expect(
        memberPage.getByRole('button', { name: 'Create workflow', exact: true }),
      ).toBeEnabled();
      expect(await fixture.db.workspace.count({ where: { ownerId: user.id } })).toBe(1);
    } finally {
      await context.close();
    }
  });

test('legacy accounts with only shared access get exactly one private workspace', async ({
  browser,
}) => {
  const { passwordHash } = await import('../../apps/backend/dist/infrastructure/security.js');
  const username = `${fixture.prefix}_legacy`;
  const user = await fixture.db.user.create({
    data: {
      username,
      displayName: 'Legacy invite fixture',
      passwordHash: passwordHash(fixture.password),
    },
  });
  await fixture.db.workspaceMember.create({
    data: { workspaceId: fixture.workspace.id, userId: user.id, role: 'viewer' },
  });
  const context = await browser.newContext({
    baseURL: process.env.TEST_APP_URL ?? 'http://localhost:4300',
  });
  try {
    expect(
      (
        await context.request.post('/api/v1/auth/login', {
          headers,
          data: { username, password: fixture.password },
        })
      ).ok(),
    ).toBe(true);
    const responses = await Promise.all(
      Array.from({ length: 4 }, () => context.request.get('/api/v1/workspaces')),
    );
    expect(responses.every((r) => r.ok())).toBe(true);
    const owned = await fixture.db.workspace.findMany({ where: { ownerId: user.id } });
    expect(owned).toHaveLength(1);
    expect(owned[0]!.name).toBe('Personal');
    const memberPage = await context.newPage();
    await memberPage.goto('/');
    await expect(memberPage).toHaveURL(new RegExp(`/w/${owned[0]!.id}`));
  } finally {
    await context.close();
  }
});

test('one-time scheduling exposes a date and clears it when switching back to daily', async ({
  page,
}) => {
  await page.goto(`/w/${fixture.workspace.id}`);
  await page.getByRole('button', { name: 'Create workflow', exact: true }).click();
  await page.locator('[data-operation="trigger.schedule"]').click();
  await page.getByLabel('Repeat', { exact: true }).selectOption('once');
  await page.getByLabel('Run once at', { exact: true }).fill('2026-12-11T10:00');
  const workflowId = new URL(page.url()).searchParams.get('id')!;
  const expectedRunAt = await page.evaluate(() => new Date('2026-12-11T10:00').toISOString());
  await expect
    .poll(async () =>
      fixture.db.withWorkspace(fixture.workspace.id, async () => {
        const workflow = await fixture.db.workflow.findUniqueOrThrow({ where: { id: workflowId } });
        return (workflow.draft as any).nodes[0]?.config?.runAt;
      }),
    )
    .toBe(expectedRunAt);
  await page.getByLabel('Repeat', { exact: true }).selectOption('daily');
  await expect(page.getByLabel('Run once at', { exact: true })).toHaveCount(0);
  await expect
    .poll(async () =>
      fixture.db.withWorkspace(fixture.workspace.id, async () => {
        const workflow = await fixture.db.workflow.findUniqueOrThrow({ where: { id: workflowId } });
        return (workflow.draft as any).nodes[0]?.config?.runAt;
      }),
    )
    .toBe('');
});
