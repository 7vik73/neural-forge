import { type JsonObject } from '@forge/contracts';
import { Queue } from 'bullmq';
import { Database } from '../infrastructure/database.js';
export class OutboxPublisher {
  constructor(private readonly db: Database) {}
  async publish(active: { id: string }[], queue: Queue) {
    const records = await this.db.system.outbox.findMany({
      where: {
        sentAt: null,
        notBefore: { lte: new Date() },
        workspaceId: { in: active.map((w) => w.id) },
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    for (const record of records) {
      await queue.add(
        record.kind,
        { ...(record.payload as JsonObject), workspaceId: record.workspaceId },
        { jobId: record.id, attempts: 5, backoff: { type: 'exponential', delay: 1000 } },
      );
      await this.db.system.outbox.update({
        where: { id: record.id },
        data: { sentAt: new Date() },
      });
    }
  }
}
