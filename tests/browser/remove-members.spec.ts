import { test, expect } from '@playwright/test';
import { seedBrowserAccount, headers } from './fixtures';

let fixture: Awaited<ReturnType<typeof seedBrowserAccount>>, auth: any, workflowId: string;
const members: Record<string, { id: string; username: string; ownWorkspace: string }> = {};
test.beforeAll(async ({ request }) => {
  fixture = await seedBrowserAccount();
  auth = await fixture.login(request);
  const { passwordHash } = await import('../../apps/backend/dist/infrastructure/security.js');
  const { Workspaces } = await import('../../apps/backend/dist/identity/workspaces.js');
  for (const role of ['editor', 'viewer']) {
    const user = await fixture.db.user.create({
      data: {
        username: `${fixture.prefix}_${role}`,
        displayName: `Fixture ${role}`,
        passwordHash: passwordHash(fixture.password),
      },
    });
    const own = await new Workspaces(fixture.db, null as any).create(user.id, 'Private workspace');
    await fixture.db.workspaceMember.create({
      data: { workspaceId: fixture.workspace.id, userId: user.id, role },
    });
    members[role] = { id: user.id, username: user.username, ownWorkspace: own.id };
  }
  const workflow = await fixture.db.withWorkspace(fixture.workspace.id, () =>
    fixture.db.workflow.create({
      data: {
        name: 'Preserved shared workflow',
        draft: {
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
    }),
  );
  workflowId = workflow.id;
});
test.beforeEach(async ({ context }) => context.addCookies(auth.cookies));
test.afterAll(async () => fixture?.cleanup());

test('only owners can remove members and the owner cannot be removed', async ({
  page,
  browser,
}) => {
  await page.goto(`/w/${fixture.workspace.id}?view=members`);
  await expect(
    page.getByRole('button', {
      name: `Remove ${fixture.user.username} from workspace`,
      exact: true,
    }),
  ).toHaveCount(0);
  expect(
    (
      await page.request.delete(
        `/api/v1/workspaces/${fixture.workspace.id}/members/${fixture.user.id}`,
        { headers },
      )
    ).status(),
  ).toBe(409);
  for (const role of ['editor', 'viewer']) {
    const context = await browser.newContext({
      baseURL: process.env.TEST_APP_URL ?? 'http://localhost:4300',
    });
    try {
      const member = members[role]!;
      expect(
        (
          await context.request.post('/api/v1/auth/login', {
            headers,
            data: { username: member.username, password: fixture.password },
          })
        ).ok(),
      ).toBe(true);
      const memberPage = await context.newPage();
      await memberPage.goto(`/w/${fixture.workspace.id}?view=members`);
      await expect(memberPage.getByRole('heading', { name: 'People with access' })).toBeVisible();
      await expect(
        memberPage.getByRole('button', { name: /^Remove .* from workspace$/ }),
      ).toHaveCount(0);
      expect(
        (
          await context.request.delete(
            `/api/v1/workspaces/${fixture.workspace.id}/members/${fixture.user.id}`,
            { headers },
          )
        ).status(),
      ).toBe(403);
    } finally {
      await context.close();
    }
  }
});

test('a removal failure keeps the member and shows the error in the confirmation dialog', async ({
  page,
}) => {
  const member = members.editor!;
  await page.route(
    `**/api/v1/workspaces/${fixture.workspace.id}/members/${member.id}`,
    async (route) => {
      if (route.request().method() === 'DELETE')
        await route.fulfill({
          status: 503,
          json: { message: 'Membership could not be updated. Try again.' },
        });
      else await route.continue();
    },
  );
  await page.goto(`/w/${fixture.workspace.id}?view=members`);
  const remove = page.getByRole('button', {
    name: `Remove ${member.username} from workspace`,
    exact: true,
  });
  await remove.click();
  const dialog = page.getByRole('dialog', { name: 'Remove workspace member?' });
  await dialog.getByRole('button', { name: 'Remove member', exact: true }).click();
  await expect(
    dialog.getByText('Membership could not be updated. Try again.', { exact: true }),
  ).toBeVisible();
  expect(
    await fixture.db.workspaceMember.count({
      where: { workspaceId: fixture.workspace.id, userId: member.id },
    }),
  ).toBe(1);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(remove).toBeVisible();
});

for (const role of ['editor', 'viewer'])
  test(`owner can remove a ${role} without deleting accounts or workflows`, async ({
    page,
    browser,
  }) => {
    const member = members[role]!;
    const memberContext = await browser.newContext({
      baseURL: process.env.TEST_APP_URL ?? 'http://localhost:4300',
    });
    try {
      expect(
        (
          await memberContext.request.post('/api/v1/auth/login', {
            headers,
            data: { username: member.username, password: fixture.password },
          })
        ).ok(),
      ).toBe(true);
      expect(
        (
          await memberContext.request.get(
            `/api/v1/workspaces/${fixture.workspace.id}/workflows/${workflowId}`,
          )
        ).ok(),
      ).toBe(true);
      await page.goto(`/w/${fixture.workspace.id}?view=members`);
      const remove = page.getByRole('button', {
        name: `Remove ${member.username} from workspace`,
        exact: true,
      });
      await remove.click();
      const dialog = page.getByRole('dialog', { name: 'Remove workspace member?' });
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(remove).toBeVisible();
      expect(
        await fixture.db.workspaceMember.count({
          where: { workspaceId: fixture.workspace.id, userId: member.id },
        }),
      ).toBe(1);
      await remove.click();
      await dialog.getByRole('button', { name: 'Remove member', exact: true }).click();
      await expect(
        page.getByRole('status').filter({ hasText: `${member.username} was removed` }),
      ).toBeVisible();
      await expect(remove).toHaveCount(0);
      expect(
        await fixture.db.workspaceMember.count({
          where: { workspaceId: fixture.workspace.id, userId: member.id },
        }),
      ).toBe(0);
      expect(
        (
          await memberContext.request.get(
            `/api/v1/workspaces/${fixture.workspace.id}/workflows/${workflowId}`,
          )
        ).status(),
      ).toBe(404);
      expect((await memberContext.request.get('/api/v1/auth/me')).ok()).toBe(true);
      expect(
        (
          await memberContext.request.get(`/api/v1/workspaces/${member.ownWorkspace}/workflows`)
        ).ok(),
      ).toBe(true);
      expect(
        (
          await page.request.get(
            `/api/v1/workspaces/${fixture.workspace.id}/workflows/${workflowId}`,
          )
        ).ok(),
      ).toBe(true);
      expect((await fixture.db.user.findUniqueOrThrow({ where: { id: member.id } })).status).toBe(
        'active',
      );
      expect(
        (
          await fixture.db.withWorkspace(fixture.workspace.id, () =>
            fixture.db.workflow.findUniqueOrThrow({ where: { id: workflowId } }),
          )
        ).deletedAt,
      ).toBeNull();
    } finally {
      await memberContext.close();
    }
  });
