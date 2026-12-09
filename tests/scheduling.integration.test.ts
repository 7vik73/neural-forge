import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { createNode } from '@forge/connectors';
import { constant } from '@forge/contracts';
const requireBackend = createRequire(new URL('../apps/backend/package.json', import.meta.url));
requireBackend('reflect-metadata');

it('delivers recurring jobs while repeatedly reconciling and skips a stale job after restart', async () => {
  const url = new URL(process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL!);
  if (!process.env.TEST_DATABASE_URL) url.pathname = '/forge_test';
  if (!url.pathname.endsWith('_test')) throw new Error('A _test database is required.');
  process.env.DATABASE_URL = url.toString();
  const { Database } = await import('../apps/backend/dist/infrastructure/database.js');
  const { Runtime, redisOptions } = await import('../apps/backend/dist/workflows/runtime.js');
  const { ExecutionEngine } = await import('../apps/backend/dist/workflows/engine.js');
  const { Operations } = await import('../apps/backend/dist/workflows/operations.js');
  const { Connections } = await import('../apps/backend/dist/connections/connections.js');
  const { config } = await import('../apps/backend/dist/config.js');
  const { Queue } = requireBackend('bullmq');
  const db = new Database(),
    previousQueue = config.queueName;
  // This test owns only this randomly named queue, never the application's queue.
  config.queueName = `forge-scheduler-test-${randomUUID()}`;
  const queue = new Queue(config.queueName, { connection: redisOptions() });
  const engine = new ExecutionEngine(db, new Operations(db, new Connections(db), {} as any));
  const runtime = new Runtime(
    db,
    engine,
    { tick: async () => {} } as any,
    { maintenance: async () => {} } as any,
  );
  let ownerId: string | undefined, workspaceId: string | undefined;
  let running = false;
  try {
    expect(await db.workspace.count()).toBe(0);
    const owner = await db.user.create({
      data: {
        username: `scheduler_${randomUUID()}`,
        displayName: 'Scheduler fixture',
        passwordHash: 'non-login-fixture',
      },
    });
    ownerId = owner.id;
    const workspace = await db.workspace.create({
      data: {
        ownerId,
        name: 'Scheduling fixture',
        settings: { timezone: 'UTC', retentionDays: 30 },
      },
    });
    workspaceId = workspace.id;
    const start = createNode('trigger.schedule', 'start');
    start.config = { cron: '*/2 * * * * *', timezone: 'UTC' };
    const format = createNode('data.text', 'format');
    format.inputs = { text: constant('scheduler fixture') };
    const workflow = await db.withWorkspace(workspace.id, () =>
      db.workflow.create({
        data: {
          name: 'Recurring fixture',
          draft: {
            schemaVersion: 1,
            settings: { timezone: 'UTC', maxItems: 1000 },
            nodes: [start, format],
            edges: [
              { id: 'e', source: 'start', target: 'format', sourcePort: 'out', targetPort: 'in' },
            ],
          },
        },
      }),
    );
    const published = await db.withWorkspace(workspace.id, () =>
      engine.publish(workflow.id, workflow.revision),
    );
    expect(published.ok).toBe(true);
    await runtime.start();
    running = true;
    const deadline = Date.now() + 20_000;
    let successful = 0;
    while (Date.now() < deadline) {
      await runtime.reconcile();
      successful = await db.system.run.count({
        where: { workflowId: workflow.id, status: 'succeeded' },
      });
      if (successful >= 2) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    expect(successful).toBeGreaterThanOrEqual(2);
    await runtime.onModuleDestroy();
    running = false;
    const restarted = new Runtime(db, engine, {} as any, {} as any);
    const deliver = vi.spyOn(engine, 'scheduledRun');
    try {
      await restarted.handleJob(
        'schedule',
        { workflowId: workflow.id, versionId: published.versionId, workspaceId: workspace.id },
        `schedule:${Date.now() - 120_000}`,
      );
      expect(deliver).not.toHaveBeenCalled();
      await restarted.handleJob(
        'schedule',
        { workflowId: workflow.id, versionId: published.versionId, workspaceId: workspace.id },
        `schedule:${Date.now() + 1000}`,
      );
      expect(deliver).toHaveBeenCalledTimes(1);
    } finally {
      deliver.mockRestore();
      await restarted.onModuleDestroy();
    }
  } finally {
    if (running) await runtime.onModuleDestroy();
    await queue.obliterate({ force: true });
    await queue.close();
    if (workspaceId) await db.workspace.delete({ where: { id: workspaceId } });
    if (ownerId) await db.user.delete({ where: { id: ownerId } });
    await db.$disconnect();
    config.queueName = previousQueue;
  }
});

it('shares atomic auth limits across two limiter instances', async () => {
  const { RequestLimits } = await import('../apps/backend/dist/infrastructure/request-limits.js');
  const { digest } = await import('../apps/backend/dist/infrastructure/security.js');
  const first = new RequestLimits(),
    second = new RequestLimits();
  const address = `rate-test-${randomUUID()}`,
    request = { ip: address, headers: {} };
  try {
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, index) =>
        (index % 2 ? first : second).auth(request as any, 'register'),
      ),
    );
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(10);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(10);
    for (const result of results)
      if (result.status === 'rejected') expect(result.reason.status).toBe(429);
  } finally {
    await (first as any).redis.del(`forge:auth:register:${digest(address)}`);
    await first.onModuleDestroy();
    await second.onModuleDestroy();
  }
});
