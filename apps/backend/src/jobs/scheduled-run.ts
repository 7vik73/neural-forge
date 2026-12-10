import { WorkflowSchema } from '@forge/contracts';
import { lockRun } from '../execution/execution-locks.js';
import { RunCreation } from '../execution/run-creation.js';
import { Database } from '../infrastructure/database.js';
export class ScheduledRun {
  constructor(
    private readonly db: Database,
    private readonly runs: RunCreation,
  ) {}
  async scheduledRun(workflowId: string, versionId: string, triggerKey: string) {
    return this.db.$transaction(async (tx) => {
      await lockRun(tx, workflowId);
      const workflow = await tx.workflow.findUnique({ where: { id: workflowId } });
      if (!workflow?.enabled || workflow.publishedId !== versionId) return null;
      const version = await tx.workflowVersion.findUniqueOrThrow({ where: { id: versionId } });
      if (
        !WorkflowSchema.parse(version.definition).nodes.some((n) => n.type === 'trigger.schedule')
      )
        return null;
      const run = await this.runs.createRun(
        workflowId,
        { scheduledAt: new Date().toISOString() },
        false,
        true,
        triggerKey,
        tx,
      );
      const trigger = WorkflowSchema.parse(version.definition).nodes.find(
        (node) => node.type === 'trigger.schedule',
      );
      if (trigger?.config.runAt)
        await tx.workflow.update({ where: { id: workflowId }, data: { enabled: false } });
      return run;
    });
  }
}
