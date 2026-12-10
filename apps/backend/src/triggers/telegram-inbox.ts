import { type JsonObject } from '@forge/contracts';
import { Connections } from '../connections/connections.js';
import { ExecutionEngine } from '../execution/engine.js';
import { lockRun } from '../execution/execution-locks.js';
import { Database } from '../infrastructure/database.js';
export class TelegramInbox {
  constructor(
    private readonly db: Database,
    private readonly connections: Connections,
    private readonly engine: ExecutionEngine,
  ) {}
  async telegramInbox(
    connectionId: string,
    subscribers: { workflowId: string; versionId: string; initialized: boolean }[],
  ) {
    const id = `telegram-${connectionId}`;
    const previous = await this.db.sourceCheckpoint.findUnique({ where: { id } });
    const baseline = !previous || !subscribers.some((s) => s.initialized);
    const before = previous?.value as JsonObject | undefined;
    const { identity, result: updates } = await this.connections.telegramSnapshot(
      connectionId,
      'getUpdates',
      {
        timeout: 0,
        limit: 100,
        offset: baseline ? -1 : Number(before?.offset ?? 0),
      },
    );
    let offset = Number(before?.offset ?? 0);
    for (const update of updates) offset = Math.max(offset, update.update_id + 1);
    await this.db.$transaction(
      async (tx) => {
        await lockRun(tx, id);
        const connection = await tx.connection.findUnique({ where: { id: connectionId } });
        if (connection?.secret !== identity) return;
        const latest = await tx.sourceCheckpoint.findUnique({ where: { id } });
        if ((latest?.revision ?? -1) !== (previous?.revision ?? -1)) return;
        for (const subscriber of subscribers) {
          await lockRun(tx, subscriber.workflowId);
          const workflow = await tx.workflow.findUniqueOrThrow({
            where: { id: subscriber.workflowId },
          });
          if (!workflow.enabled || workflow.publishedId !== subscriber.versionId) continue;
          if (!baseline && subscriber.initialized)
            for (const update of updates)
              if (update.message?.text)
                await this.engine.createRun(
                  workflow.id,
                  { text: update.message.text, chatId: String(update.message.chat.id) },
                  false,
                  true,
                  `${workflow.id}-${subscriber.versionId}-${update.update_id}`,
                  tx,
                );
          await tx.checkpoint.upsert({
            where: { workflowId: workflow.id },
            create: {
              workflowId: workflow.id,
              value: { initialized: true, lastCheckedAt: new Date().toISOString() },
            },
            update: { value: { initialized: true, lastCheckedAt: new Date().toISOString() } },
          });
        }
        await tx.sourceCheckpoint.upsert({
          where: { id },
          create: { id, value: { offset } },
          update: { value: { offset }, revision: { increment: 1 } },
        });
      },
      { timeout: 30_000 },
    );
  }
}
