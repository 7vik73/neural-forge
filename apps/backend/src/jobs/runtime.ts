import { Inject, Injectable } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { config } from '../config.js';
import { ExecutionEngine } from '../execution/engine.js';
import { Database } from '../infrastructure/database.js';
import { redact } from '../infrastructure/security.js';
import { Retention } from '../system/retention.service.js';
import { Polling } from '../triggers/polling.js';
import { Workspaces } from '../workspaces/workspaces.service.js';
import { JobHandler } from './job-handler.js';
import { OutboxPublisher } from './outbox-publisher.js';
import { ScheduleRegistry } from './schedule-registry.js';
export function redisOptions() {
  const url = new URL(config.redisUrl);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    db: Number(url.pathname.slice(1) || 0),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
    maxRetriesPerRequest: null,
  };
}
@Injectable()
export class Runtime {
  private readonly handler: JobHandler;
  private readonly outbox: OutboxPublisher;
  private readonly schedules: ScheduleRegistry;
  private readonly retention: Retention;
  private readonly heartbeatRedis = new Redis(config.redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
  });
  private queue?: Queue;
  private worker?: Worker;
  private timer?: NodeJS.Timeout;
  private busy = false;
  private lastPoll = 0;
  private lastMaintenance = 0;
  private startedAt = Date.now();
  private pollingJob: Promise<void> | null = null;
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(ExecutionEngine) private readonly engine: ExecutionEngine,
    @Inject(Polling) private readonly polling: Polling,
    @Inject(Workspaces) workspaces: Workspaces,
  ) {
    this.handler = new JobHandler(db, engine, this.startedAt);
    this.outbox = new OutboxPublisher(db);
    this.schedules = new ScheduleRegistry(db);
    this.retention = new Retention(db, workspaces);
  }

  // Only persisted records determine the execution's workspace; payload ownership is checked, never trusted.
  handleJob(...args: Parameters<JobHandler['handleJob']>) {
    return this.handler.handleJob(...args);
  }
  async start() {
    this.queue = new Queue(config.queueName, {
      connection: redisOptions(),
      defaultJobOptions: {
        removeOnComplete: { age: 3600, count: 5000 },
        removeOnFail: { age: 86400, count: 5000 },
      },
    });
    await this.queue.setGlobalConcurrency(4);
    this.worker = new Worker(
      config.queueName,
      (job) => this.handleJob(job.name, job.data, job.id),
      { connection: redisOptions(), concurrency: 4, lockDuration: 60_000 },
    );
    this.worker.on('error', (error) => console.error('Worker:', redact(error.message)));
    this.worker.on('failed', (job, error) =>
      console.error('Job failed:', job?.name, redact(error.message)),
    );
    await this.reconcile();
    this.timer = setInterval(() => void this.tick(), 1000);
    await this.tick();
  }
  private async tick() {
    if (this.busy || !this.queue) return;
    this.busy = true;
    try {
      await this.heartbeatRedis.set('forge:worker-heartbeat', String(Date.now()), 'PX', 15_000);
      const active = await this.db.workspace.findMany({
        where: { deletedAt: null, owner: { status: 'active' } },
      });
      await this.outbox.publish(active, this.queue);

      for (const workspace of active)
        await this.db.withWorkspace(workspace.id, () => this.engine.recover());
      if (Date.now() - this.lastPoll > 30_000) {
        this.lastPoll = Date.now();
        await this.reconcile();
        if (!this.pollingJob)
          this.pollingJob = (async () => {
            for (const workspace of active)
              await this.db
                .withWorkspace(workspace.id, () => this.polling.tick())
                .catch((error) => console.error('Polling:', redact(error.message)));
          })().finally(() => {
            this.pollingJob = null;
          });
      }
      if (Date.now() - this.lastMaintenance > 3_600_000) {
        this.lastMaintenance = Date.now();
        await this.retention.run(active);
      }
    } catch (error) {
      console.error('Runtime:', redact((error as Error).message));
    } finally {
      this.busy = false;
    }
  }
  async reconcile() {
    if (this.queue) await this.schedules.reconcile(this.queue);
  }
  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.worker?.close();
    await this.queue?.close();
    this.heartbeatRedis.disconnect();
  }
}
