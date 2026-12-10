import { type JsonObject, type WorkflowNode } from '@forge/contracts';
import { config } from '../config.js';
import { ExecutionEngine } from '../execution/engine.js';
import { lockRun } from '../execution/execution-locks.js';
import { currentWorkspace } from '../identity/access-context.js';
import { Database, json } from '../infrastructure/database.js';
export class EmailAdmission {
  constructor(
    private readonly db: Database,
    private readonly engine: ExecutionEngine,
  ) {}
  async admitEmail(
    workflowId: string,
    versionId: string,
    trigger: WorkflowNode,
    sourceIds: string[],
    provider: string,
  ) {
    await this.db.$transaction(
      async (tx) => {
        await lockRun(tx, workflowId);
        const current = await tx.workflow.findUniqueOrThrow({ where: { id: workflowId } });
        if (!current.enabled || current.deletedAt || current.publishedId !== versionId) return;
        await lockRun(tx, `run-admission:${currentWorkspace()}`);
        const active = await tx.run.count({
          where: { status: { in: ['queued', 'running', 'waiting'] } },
        });
        const slots = Math.min(20, Math.max(0, config.maxActiveRuns - active));
        if (!slots) return;
        const events = await tx.triggerEvent.findMany({
          where: { workflowId, admitted: false, sourceId: { in: sourceIds } },
          orderBy: { createdAt: 'asc' },
          take: slots,
        });
        for (const event of events) {
          await this.engine.createRun(
            workflowId,
            event.input as JsonObject,
            false,
            true,
            `${provider}-${workflowId}-${event.sourceId}-${event.eventId}`,
            tx,
          );
          await tx.triggerEvent.update({
            where: { id: event.id },
            data: { admitted: true, input: json({}) },
          });
        }
      },
      { timeout: 20_000 },
    );
  }
}
