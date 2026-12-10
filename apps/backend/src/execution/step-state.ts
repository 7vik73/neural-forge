import { WorkflowSchema, type JsonObject } from '@forge/contracts';
import { currentWorkspace } from '../identity/access-context.js';
import { Database, dispatch, event, json, Prisma } from '../infrastructure/database.js';
import { lockRun } from './execution-locks.js';
import { finished } from './execution-policy.js';
export class StepState {
  constructor(private readonly db: Database) {}
  async complete(
    taskId: string,
    runId: string,
    nodeId: string,
    attempt: number,
    output: JsonObject,
  ) {
    await this.db.$transaction(async (tx) => {
      await lockRun(tx, runId);
      const run = await tx.run.findUniqueOrThrow({ where: { id: runId } });
      if (finished.includes(run.status)) return;
      const updated = await tx.nodeExecution.updateMany({
        where: { id: taskId, status: 'running', attempt },
        data: {
          status: 'succeeded',
          output: json(output),
          error: null,
          leaseUntil: null,
          finishedAt: new Date(),
        },
      });
      if (!updated.count) return;
      const scope = await tx.runScope.findFirstOrThrow({
        where: {
          runId,
          key: (await tx.nodeExecution.findUniqueOrThrow({ where: { id: taskId } })).scope,
        },
      });
      const node = WorkflowSchema.parse(scope.definition).nodes.find((n) => n.id === nodeId);
      const settings = (await tx.workspace.findUnique({ where: { id: currentWorkspace() } }))
        ?.settings as JsonObject | undefined;
      if (node?.type.startsWith('ai.') && settings?.retainAIDetails !== true)
        await tx.nodeExecution.update({ where: { id: taskId }, data: { input: Prisma.DbNull } });
      await tx.nodeAttempt.update({
        where: { taskId_number: { taskId, number: attempt } },
        data: { status: 'succeeded', finishedAt: new Date() },
      });
      await event(tx, runId, 'node.succeeded', { nodeId });
      await dispatch(tx, 'advance', { runId });
    });
  }
}
