import { expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { createNode } from '@forge/connectors';
const requireBackend = createRequire(new URL('../apps/backend/package.json', import.meta.url));
requireBackend('reflect-metadata');

it('durably stages Outlook catch-up beyond 50, admits only available slots, and never replays after restart or republish', async () => {
  const url = new URL(process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL!);
  if (!url.pathname.endsWith('_test')) throw new Error('An isolated _test database is required.');
  process.env.DATABASE_URL = url.toString();
  const { Database } = await import('../apps/backend/dist/infrastructure/database.js');
  const { Connections } = await import('../apps/backend/dist/connections/connections.js');
  const { Operations } = await import('../apps/backend/dist/workflows/operations.js');
  const { ExecutionEngine } = await import('../apps/backend/dist/workflows/engine.js');
  const { Polling } = await import('../apps/backend/dist/workflows/polling.js');
  const { encrypt } = await import('../apps/backend/dist/infrastructure/security.js');
  const { config } = await import('../apps/backend/dist/config.js');
  const db = new Database(),
    priorLimit = config.maxActiveRuns;
  const owner = await db.user.create({
    data: {
      username: `outlook_${randomUUID()}`,
      displayName: 'Outlook fixture',
      passwordHash: 'not-a-login',
    },
  });
  let workspace: any;
  try {
    workspace = await db.workspace.create({
      data: { ownerId: owner.id, name: 'Isolated email fixtures', settings: {} },
    });
    await db.withWorkspace(workspace.id, async () => {
      config.maxActiveRuns = 1;
      const connection = await db.connection.create({
        data: {
          kind: 'microsoft',
          name: 'Synthetic Outlook',
          status: 'connected',
          secret: encrypt({ apps: 'outlook', tokens: '{}' }),
        },
      });
      const trigger = createNode('trigger.outlook', 'mail');
      trigger.config.connectionId = connection.id;
      const draft = {
        schemaVersion: 1,
        settings: { timezone: 'UTC', maxItems: 1000 },
        nodes: [trigger],
        edges: [],
      };
      const workflow = await db.workflow.create({ data: { name: 'Catch-up fixture', draft } });
      const operations = new Operations(db, new Connections(db), {} as any),
        engine = new ExecutionEngine(db, operations);
      const publication = await engine.publish(workflow.id, workflow.revision);
      expect(publication.ok).toBe(true);
      const messages = Array.from({ length: 60 }, (_, i) => ({
        id: `message-${i}`,
        subject: 'Synthetic mail',
        body: { content: 'Synthetic content' },
        receivedDateTime: new Date().toISOString(),
      }));
      const microsoft = vi
        .fn()
        .mockResolvedValue({
          value: messages,
          '@odata.deltaLink':
            'https://graph.microsoft.com/v1.0/me/mailFolders/Inbox/messages/delta?$deltatoken=fixture',
        });
      let polling: any = new Polling(db, { microsoft } as any, operations, engine);
      await polling.outlook.outlookWorkflow(workflow.id, publication.versionId, trigger);
      expect(await db.triggerEvent.count({ where: { workflowId: workflow.id } })).toBe(60);
      expect(await db.run.count({ where: { workflowId: workflow.id } })).toBe(1);
      expect(
        await db.triggerEvent.count({ where: { workflowId: workflow.id, admitted: false } }),
      ).toBe(59);
      const baseline = (
        await db.checkpoint.findUniqueOrThrow({ where: { workflowId: workflow.id } })
      ).value;
      await db.run.deleteMany({ where: { workflowId: workflow.id } });
      await db.workflow.update({ where: { id: workflow.id }, data: { enabled: false } });
      const republished = await engine.publish(workflow.id, workflow.revision);
      expect(
        (await db.checkpoint.findUniqueOrThrow({ where: { workflowId: workflow.id } })).value,
      ).toEqual(baseline);
      polling = new Polling(db, { microsoft } as any, operations, engine);
      await polling.outlook.outlookWorkflow(workflow.id, republished.versionId, trigger);
      expect(await db.triggerEvent.count({ where: { workflowId: workflow.id } })).toBe(60);
      expect(await db.run.count({ where: { workflowId: workflow.id } })).toBe(1);
      expect(
        await db.triggerEvent.count({ where: { workflowId: workflow.id, admitted: false } }),
      ).toBe(58);
      await db.workflow.update({ where: { id: workflow.id }, data: { enabled: false } });
      const held = await db.triggerEvent.count({
        where: { workflowId: workflow.id, admitted: false },
      });
      await polling.outlook.outlookWorkflow(workflow.id, republished.versionId, trigger);
      expect(
        await db.triggerEvent.count({ where: { workflowId: workflow.id, admitted: false } }),
      ).toBe(held);
    });
  } finally {
    config.maxActiveRuns = priorLimit;
    if (workspace) await db.workspace.delete({ where: { id: workspace.id } });
    await db.user.delete({ where: { id: owner.id } });
    await db.$disconnect();
  }
}, 30_000);
