import { Database } from '../infrastructure/database.js';
import { trashDeadline } from './workspace-defaults.js';
import { WorkspaceLifecycle } from './workspace-lifecycle.service.js';
export class WorkspaceMaintenance {
  constructor(
    private readonly db: Database,
    private readonly lifecycle: WorkspaceLifecycle,
  ) {}
  async maintenance() {
    const inactive = await this.db.workspace.findMany({
      where: { OR: [{ deletedAt: { not: null } }, { owner: { status: { not: 'active' } } }] },
    });
    for (const workspace of inactive) {
      await this.lifecycle.stop(workspace.id);
      if (workspace.deletedAt && workspace.deletedAt <= trashDeadline())
        await this.lifecycle.purge(workspace.id).catch(() => {});
    }
    const expiredUsers = await this.db.user.findMany({
      where: { status: 'deleted', deletedAt: { lte: trashDeadline() } },
      include: { workspaces: true },
    });
    for (const user of expiredUsers)
      if (!user.workspaces.length) await this.db.user.delete({ where: { id: user.id } });
    await this.db.accountToken.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  }
}
