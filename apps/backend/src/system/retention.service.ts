import { type JsonObject } from '@forge/contracts';
import { Database } from '../infrastructure/database.js';
import { redact } from '../infrastructure/security.js';
import { Workspaces } from '../workspaces/workspaces.service.js';
export class Retention {
  constructor(
    private readonly db: Database,
    private readonly workspaces: Workspaces,
  ) {}
  async run(active: { id: string; settings: unknown }[]) {
    await this.workspaces.maintenance();
    for (const workspace of active)
      await this.db
        .withWorkspace(workspace.id, async () => {
          const retention = Number((workspace.settings as JsonObject).retentionDays ?? 30);
          const expired = await this.db.run.findMany({
            where: {
              status: { in: ['succeeded', 'failed', 'cancelled'] },
              finishedAt: { lt: new Date(Date.now() - retention * 86400_000) },
            },
            select: { id: true },
            take: 1000,
          });
          const ids = expired.map((r) => r.id);
          if (ids.length)
            await this.db.$transaction(async (tx) => {
              await tx.artifact.deleteMany({ where: { runId: { in: ids } } });
              await tx.run.deleteMany({ where: { id: { in: ids } } });
            });
          await this.db.aIUsage.deleteMany({
            where: { createdAt: { lt: new Date(Date.now() - retention * 86400_000) } },
          });
          await this.db.outbox.deleteMany({
            where: { sentAt: { lt: new Date(Date.now() - 86400_000) } },
          });
        })
        .catch((error) => console.error('Retention:', redact(error.message)));
    await this.db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  }
}
