import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { createNode } from '@forge/connectors';
const requireBackend = createRequire(new URL('../apps/backend/package.json', import.meta.url));
requireBackend('reflect-metadata');

it('runs a one-time schedule once and turns it off without creating recurring schedulers', async () => {
  const url = new URL(process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL!);
  if (!url.pathname.endsWith('_test')) throw new Error('An isolated _test database is required.');
  process.env.DATABASE_URL = url.toString();
  const { Database } = await import('../apps/backend/dist/infrastructure/database.js');
  const { Connections } = await import('../apps/backend/dist/connections/connections.js');
  const { Operations } = await import('../apps/backend/dist/workflows/operations.js');
  const { ExecutionEngine } = await import('../apps/backend/dist/workflows/engine.js');
  const { Runtime, redisOptions } = await import('../apps/backend/dist/workflows/runtime.js');
  const { config } = await import('../apps/backend/dist/config.js');
  const { Queue } = requireBackend('bullmq');
  const db = new Database(),
    previousQueue = config.queueName;
  config.queueName = `once-fixture-${randomUUID()}`;
  const queue = new Queue(config.queueName, { connection: redisOptions() });
  const engine = new ExecutionEngine(db, new Operations(db, new Connections(db), {} as any));
  const runtime = new Runtime(
    db,
    engine,
    { tick: async () => {} } as any,
    { maintenance: async () => {} } as any,
  );
  let owner: any,
    workspace: any,
    running = false;
  try {
    owner = await db.user.create({
      data: {
        username: `once_${randomUUID()}`,
        displayName: 'One-time fixture',
        passwordHash: 'not-a-login',
      },
    });
    workspace = await db.workspace.create({
      data: { ownerId: owner.id, name: 'One-time fixture', settings: {} },
    });
    await db.withWorkspace(workspace.id, async () => {
      const trigger = createNode('trigger.schedule', 'start');
      trigger.config = {
        cron: '0 9 * * *',
        timezone: 'UTC',
        runAt: new Date(Date.now() + 3000).toISOString(),
      };
      const workflow = await db.workflow.create({
        data: {
          name: 'One-time fixture',
          draft: {
            schemaVersion: 1,
            settings: { timezone: 'UTC', maxItems: 1000 },
            nodes: [trigger],
            edges: [],
          },
        },
      });
      const published = await engine.publish(workflow.id, workflow.revision);
      expect(published.ok).toBe(true);
      await runtime.start();
      running = true;
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        if (await db.run.count({ where: { workflowId: workflow.id, status: 'succeeded' } })) break;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      expect(await db.run.count({ where: { workflowId: workflow.id, status: 'succeeded' } })).toBe(
        1,
      );
      expect((await db.workflow.findUniqueOrThrow({ where: { id: workflow.id } })).enabled).toBe(
        false,
      );
      await runtime.reconcile();
      expect(await queue.getJobSchedulers()).toEqual([]);
      expect(
        await engine.scheduledRun(workflow.id, published.versionId!, 'duplicate-fixture'),
      ).toBeNull();
      expect(await db.run.count({ where: { workflowId: workflow.id } })).toBe(1);
      const expired = await engine.publish(workflow.id, workflow.revision);
      expect(expired.ok).toBe(false);
      expect(expired.issues?.[0]?.message).toContain('future date and time');
    });
  } finally {
    if (running) await runtime.onModuleDestroy();
    await queue.obliterate({ force: true });
    await queue.close();
    if (workspace) await db.workspace.delete({ where: { id: workspace.id } });
    if (owner) await db.user.delete({ where: { id: owner.id } });
    await db.$disconnect();
    config.queueName = previousQueue;
  }
}, 25000);
