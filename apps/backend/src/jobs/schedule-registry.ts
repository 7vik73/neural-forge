import { WorkflowSchema } from '@forge/contracts';
import { Queue } from 'bullmq';
import { Database } from '../infrastructure/database.js';
export class ScheduleRegistry {
  constructor(private readonly db: Database) {}
  async reconcile(queue: Queue) {
    if (!queue) return;
    const workflows = await this.db.system.workflow.findMany({
      where: {
        enabled: true,
        publishedId: { not: null },
        workspace: { deletedAt: null, owner: { status: 'active' } },
      },
    });
    const active = new Set<string>();
    for (const workflow of workflows) {
      const version = await this.db.system.workflowVersion.findFirst({
        where: {
          id: workflow.publishedId!,
          workspaceId: workflow.workspaceId,
          workflowId: workflow.id,
        },
      });
      if (!version) continue;
      const graph = WorkflowSchema.parse(version.definition),
        trigger = graph.nodes.find((n) => n.type.startsWith('trigger.'))!;
      if (trigger.type !== 'trigger.schedule') continue;
      // One-time jobs are persisted atomically with publishing in the database outbox.
      if (trigger.config.runAt) continue;
      const id = `workflow-${workflow.id}-${version.id}`;
      active.add(id);
      const tz = String(trigger.config.timezone ?? graph.settings.timezone),
        pattern = String(trigger.config.cron);
      await queue.upsertJobScheduler(
        id,
        { pattern, tz },
        {
          name: 'schedule',
          data: {
            workflowId: workflow.id,
            versionId: version.id,
            workspaceId: workflow.workspaceId,
          },
        },
      );
    }
    for (const scheduler of await queue.getJobSchedulers())
      if (!active.has(scheduler.key)) await queue.removeJobScheduler(scheduler.key);
  }
}
