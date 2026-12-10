import { WorkflowSchema } from '@forge/contracts';
import { currentWorkspace } from '../identity/access-context.js';
import { Database, dispatch } from '../infrastructure/database.js';
import { lockRun } from './execution-locks.js';
import { finished, retrySafe } from './execution-policy.js';
export class ExecutionRecovery {
  private lastReconcile = new Map<string, number>();
  constructor(private readonly db: Database) {}
  async recover() {
    if (Date.now() - (this.lastReconcile.get(currentWorkspace()) ?? 0) > 30_000) {
      this.lastReconcile.set(currentWorkspace(), Date.now());
      const epoch = Math.floor(Date.now() / 30_000);
      const runs = await this.db.run.findMany({
        where: { status: { in: ['queued', 'running', 'waiting'] } },
        select: { id: true },
        take: 1000,
      });
      for (const run of runs)
        await this.db.outbox.upsert({
          where: { id: `reconcile-run-${run.id}-${epoch}` },
          create: {
            id: `reconcile-run-${run.id}-${epoch}`,
            kind: 'advance',
            payload: { runId: run.id },
          },
          update: {},
        });
      const tasks = await this.db.nodeExecution.findMany({
        where: { status: 'pending', run: { status: { in: ['queued', 'running', 'waiting'] } } },
        select: { id: true },
        take: 1000,
      });
      for (const task of tasks)
        await this.db.outbox.upsert({
          where: { id: `reconcile-task-${task.id}-${epoch}` },
          create: {
            id: `reconcile-task-${task.id}-${epoch}`,
            kind: 'execute',
            payload: { taskId: task.id },
          },
          update: {},
        });
    }
    const due = await this.db.nodeExecution.findMany({
      where: {
        OR: [
          { status: 'waiting', reason: { in: ['delay', 'retry'] }, wakeAt: { lte: new Date() } },
          { status: 'running', leaseUntil: { lt: new Date() } },
        ],
      },
      take: 100,
    });
    for (const task of due)
      await this.db.$transaction(async (tx) => {
        await lockRun(tx, task.runId);
        const run = await tx.run.findUniqueOrThrow({ where: { id: task.runId } });
        if (finished.includes(run.status)) return;
        const current = await tx.nodeExecution.findUniqueOrThrow({ where: { id: task.id } });
        if (
          current.status !== task.status ||
          (current.leaseUntil && current.leaseUntil > new Date())
        )
          return;
        if (task.status === 'running') {
          const scope = await tx.runScope.findUniqueOrThrow({
            where: { runId_key: { runId: task.runId, key: task.scope } },
          });
          const node = WorkflowSchema.parse(scope.definition).nodes.find(
            (n) => n.id === task.nodeId,
          )!;
          const safe = retrySafe(node) || run.preview;
          await tx.nodeExecution.update({
            where: { id: task.id },
            data: {
              status: safe ? 'pending' : 'unknown',
              error: safe
                ? null
                : 'Outcome unknown after worker interruption. Inspect the destination before retrying.',
              leaseUntil: null,
            },
          });
          await tx.nodeAttempt.updateMany({
            where: { taskId: task.id, status: 'running' },
            data: { status: 'interrupted', finishedAt: new Date() },
          });
          if (safe) await dispatch(tx, 'execute', { taskId: task.id });
        } else if (task.reason === 'delay') {
          await tx.nodeExecution.update({
            where: { id: task.id },
            data: {
              status: 'succeeded',
              output: { resumedAt: new Date().toISOString() },
              reason: null,
              wakeAt: null,
              finishedAt: new Date(),
            },
          });
          await tx.nodeAttempt.updateMany({
            where: { taskId: task.id, status: 'waiting' },
            data: { status: 'succeeded', finishedAt: new Date() },
          });
        } else {
          await tx.nodeExecution.update({
            where: { id: task.id },
            data: { status: 'pending', reason: null, wakeAt: null },
          });
          await dispatch(tx, 'execute', { taskId: task.id });
        }
        await dispatch(tx, 'advance', { runId: task.runId });
      });
  }
}
