import { WorkflowSchema, type JsonObject } from '@forge/contracts';
import { ExecutionEngine, lockRun } from '../execution/engine.js';
import type { Tx } from '../infrastructure/database.js';
import { json } from '../infrastructure/database.js';
import { usesConnection } from './connection-policy.js';
export async function pauseConnectionUsage(
  tx: Tx,
  id: string,
  targetApp: string | undefined,
  reason: string,
  engine: ExecutionEngine,
) {
  let pausedWorkflows = 0,
    cancelledRuns = 0;
  const workflows = await tx.workflow.findMany({
    where: { enabled: true },
    orderBy: { id: 'asc' },
  });
  for (const workflow of workflows) {
    if (!workflow.publishedId) continue;
    const version = await tx.workflowVersion.findUniqueOrThrow({
      where: { id: workflow.publishedId },
    });
    if (!usesConnection(WorkflowSchema.parse(version.definition), id, targetApp)) continue;
    await lockRun(tx, workflow.id);
    await tx.workflow.update({ where: { id: workflow.id }, data: { enabled: false } });
    const checkpoint = await tx.checkpoint.findUnique({ where: { workflowId: workflow.id } });
    await tx.checkpoint.upsert({
      where: { workflowId: workflow.id },
      create: { workflowId: workflow.id, value: { error: reason } },
      update: {
        value: json({ ...((checkpoint?.value as JsonObject) ?? {}), error: reason }),
      },
    });
    pausedWorkflows++;
  }
  const runs = await tx.run.findMany({
    where: { status: { in: ['queued', 'running', 'waiting'] } },
    include: { scopes: { where: { key: 'root' } } },
    orderBy: { id: 'asc' },
  });
  for (const run of runs) {
    if (
      !run.scopes.some((scope) =>
        usesConnection(WorkflowSchema.parse(scope.definition), id, targetApp),
      )
    )
      continue;
    await engine.cancel(run.id, tx, reason);
    cancelledRuns++;
  }
  return { ok: true, pausedWorkflows, cancelledRuns };
}
