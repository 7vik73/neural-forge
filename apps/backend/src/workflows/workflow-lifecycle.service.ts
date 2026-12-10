import { ExecutionEngine, lockRun } from '../execution/engine.js';
import { Database } from '../infrastructure/database.js';
export class WorkflowLifecycle {
  constructor(
    private readonly db: Database,
    private readonly engine: ExecutionEngine,
  ) {}
  async disable(id: string) {
    await this.db.workflow.update({ where: { id }, data: { enabled: false } });
    return { ok: true };
  }
  async trash(id: string) {
    await this.db.$transaction(async (tx) => {
      await lockRun(tx, id);
      await tx.workflow.update({
        where: { id },
        data: { deletedAt: new Date(), enabled: false, webhookHash: null },
      });
    });
    const runs = await this.db.run.findMany({
      where: { workflowId: id, status: { in: ['queued', 'running', 'waiting'] } },
    });
    for (const run of runs) await this.engine.cancel(run.id);
    return { ok: true };
  }
  async restore(id: string) {
    await this.db.workflow.update({
      where: { id },
      data: { deletedAt: null, enabled: false, webhookHash: null },
    });
    return { ok: true };
  }
  async remove(id: string) {
    await this.db.$transaction(async (tx) => {
      await lockRun(tx, id);
      const workflow = await tx.workflow.findUniqueOrThrow({ where: { id } });
      if (!workflow.deletedAt) throw new Error('Move this workflow to Trash first.');
      const leased = await tx.nodeExecution.count({
        where: { run: { workflowId: id }, leaseUntil: { gt: new Date() } },
      });
      if (leased) throw new Error('Cancellation is settling. Try permanent deletion shortly.');
      const runs = await tx.run.findMany({ where: { workflowId: id }, select: { id: true } });
      await tx.artifact.deleteMany({ where: { runId: { in: runs.map((r) => r.id) } } });
      await tx.workflow.delete({ where: { id } });
    });
    return { ok: true };
  }
}
