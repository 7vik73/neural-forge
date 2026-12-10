import { Database, dispatch, event, type Tx } from '../infrastructure/database.js';
import { AIRetention } from './ai-retention.js';
import { lockRun } from './execution-locks.js';
import { finished } from './execution-policy.js';
export class RunActions {
  constructor(
    private readonly db: Database,
    private readonly retention: AIRetention,
  ) {}
  async approve(runId: string, taskId: string, approve: boolean) {
    await this.db.$transaction(async (tx) => {
      await lockRun(tx, runId);
      const run = await tx.run.findUniqueOrThrow({ where: { id: runId } });
      if (finished.includes(run.status)) throw new Error('This run has already ended.');
      const task = await tx.nodeExecution.findUniqueOrThrow({ where: { id: taskId } });
      if (task.runId !== runId || task.status !== 'waiting' || task.reason !== 'approval')
        throw new Error('This step is not waiting for approval.');
      await tx.nodeExecution.update({
        where: { id: taskId },
        data: {
          status: approve ? 'succeeded' : 'failed',
          output: { approved: approve },
          error: approve ? null : 'Approval declined.',
          reason: null,
          finishedAt: new Date(),
        },
      });
      await tx.nodeAttempt.updateMany({
        where: { taskId, status: 'waiting' },
        data: { status: approve ? 'succeeded' : 'failed', finishedAt: new Date() },
      });
      await event(tx, runId, approve ? 'node.approved' : 'node.rejected', { nodeId: task.nodeId });
      await dispatch(tx, 'advance', { runId });
    });
  }
  async cancel(runId: string, txArg?: Tx, reason?: string) {
    const cancel = async (tx: Tx) => {
      await lockRun(tx, runId);
      const run = await tx.run.findUniqueOrThrow({ where: { id: runId } });
      if (finished.includes(run.status)) return;
      await tx.run.update({
        where: { id: runId },
        data: { status: 'cancelled', finishedAt: new Date(), ...(reason ? { error: reason } : {}) },
      });
      await tx.nodeExecution.updateMany({
        where: { runId, status: { in: ['pending', 'running', 'waiting'] } },
        data: { status: 'cancelled', finishedAt: new Date() },
      });
      await tx.nodeAttempt.updateMany({
        where: { task: { runId }, status: { in: ['running', 'waiting'] } },
        data: { status: 'cancelled', finishedAt: new Date() },
      });
      await this.retention.purgeAIDetails(tx, runId);
      await event(tx, runId, 'run.cancelled', reason ? { reason } : {});
    };
    return txArg ? cancel(txArg) : this.db.$transaction(cancel);
  }
  async retry(runId: string, taskId: string, confirmed: boolean) {
    await this.db.$transaction(async (tx) => {
      await lockRun(tx, runId);
      const run = await tx.run.findUniqueOrThrow({ where: { id: runId } });
      const task = await tx.nodeExecution.findUniqueOrThrow({ where: { id: taskId } });
      if (run.restoredAt)
        throw new Error('Restored runs are history only. Start a new run from the workflow.');
      if (
        task.runId !== runId ||
        !['failed', 'unknown'].includes(task.status) ||
        !['failed', 'unknown'].includes(run.status)
      )
        throw new Error('This step is not eligible for retry.');
      if (task.status === 'unknown' && !confirmed)
        throw new Error(
          'Confirm that you inspected the destination before retrying this operation.',
        );
      const cancelled = await tx.nodeExecution.findMany({ where: { runId, status: 'cancelled' } });
      for (const node of cancelled) {
        await tx.nodeExecution.update({
          where: { id: node.id },
          data: { status: 'pending', error: null, finishedAt: null },
        });
        await dispatch(tx, 'execute', { taskId: node.id });
      }
      await tx.nodeExecution.update({
        where: { id: taskId },
        data: { status: 'pending', error: null, finishedAt: null },
      });
      await tx.run.update({
        where: { id: runId },
        data: { status: 'running', error: null, finishedAt: null },
      });
      await dispatch(tx, 'execute', { taskId });
      await event(tx, runId, 'node.retried', { nodeId: task.nodeId });
    });
  }
}
