import { HttpException } from '@nestjs/common';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { ExecutionEngine } from '../execution/engine.js';
import { storagePath } from '../files/workspace-files.js';
import { Database } from '../infrastructure/database.js';
import { WorkspaceCore } from './workspace-core.service.js';
import { trashDeadline } from './workspace-defaults.js';
export class WorkspaceLifecycle {
  constructor(
    private readonly db: Database,
    private readonly engine: ExecutionEngine,
    private readonly core: WorkspaceCore,
  ) {}
  async stop(id: string) {
    return this.db.withWorkspace(
      id,
      async () => {
        await this.db.workflow.updateMany({ data: { enabled: false, webhookHash: null } });
        await this.db.outbox.deleteMany();
        const runs = await this.db.run.findMany({
          where: { status: { in: ['queued', 'running', 'waiting'] } },
        });
        for (const run of runs) await this.engine.cancel(run.id);
        await this.db.accountToken.deleteMany({ where: { workspaceId: id } });
      },
      { allowInactive: true },
    );
  }
  async trash(id: string, ownerId: string) {
    await this.core.owned(id, ownerId);
    await this.db.workspace.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.stop(id);
    return { ok: true };
  }
  async restore(id: string, ownerId: string) {
    const workspace = await this.core.owned(id, ownerId, true);
    if (workspace.deletedAt! <= trashDeadline())
      throw new HttpException('The recovery period has ended.', 410);
    await this.stop(id);
    return this.db.workspace.update({ where: { id }, data: { deletedAt: null } });
  }
  async purge(id: string) {
    const workspace = await this.db.workspace.findUniqueOrThrow({ where: { id } });
    if (!workspace.deletedAt) throw new Error('Move this workspace to trash first.');
    await this.stop(id);
    const running = await this.db.system.nodeExecution.count({
      where: { workspaceId: id, leaseUntil: { gt: new Date() } },
    });
    if (running)
      throw new HttpException(
        'Cancellation is still settling. Try permanent deletion in a minute.',
        409,
      );
    const path = await this.db.withWorkspace(id, () => storagePath(this.db), {
      allowInactive: true,
    });
    await rm(join(path, '..'), { recursive: true, force: true });
    await this.db.workspace.delete({ where: { id } });
    await this.db.fileMigration.deleteMany({ where: { workspaceId: id } });
  }
}
