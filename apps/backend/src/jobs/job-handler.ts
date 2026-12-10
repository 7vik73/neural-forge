import { ExecutionEngine } from '../execution/engine.js';
import { Database } from '../infrastructure/database.js';
export class JobHandler {
  constructor(
    private readonly db: Database,
    private readonly engine: ExecutionEngine,
    private readonly startedAt: number,
  ) {}
  async handleJob(name: string, payload: Record<string, any>, jobId?: string) {
    const record =
      name === 'execute'
        ? await this.db.system.nodeExecution.findUnique({ where: { id: String(payload.taskId) } })
        : name === 'schedule'
          ? await this.db.system.workflow.findUnique({ where: { id: String(payload.workflowId) } })
          : await this.db.system.run.findUnique({ where: { id: String(payload.runId) } });
    if (!record) return;
    if (payload.workspaceId && payload.workspaceId !== record.workspaceId)
      throw new Error('Queue workspace does not match the persisted execution.');
    const workspace = await this.db.workspace.findFirst({
      where: { id: record.workspaceId, deletedAt: null, owner: { status: 'active' } },
    });
    if (!workspace) return;
    return this.db.withWorkspace(workspace.id, async () => {
      if (name === 'execute') await this.engine.execute(String(payload.taskId));
      else if (name === 'advance') await this.engine.advance(String(payload.runId));
      else if (name === 'schedule') {
        const due = Number(jobId?.split(':').at(-1));
        if (Number.isFinite(due) && due < this.startedAt - 1000) return;
        await this.engine.scheduledRun(
          String(payload.workflowId),
          String(payload.versionId),
          `schedule-${jobId}`,
        );
      }
    });
  }
}
