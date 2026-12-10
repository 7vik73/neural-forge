import { WorkflowSchema, type ExecutionState } from '@forge/contracts';
import { frontier } from '@forge/workflow';
import { Database, dispatch, event, json } from '../infrastructure/database.js';
import { AIRetention } from './ai-retention.js';
import { lockRun } from './execution-locks.js';
import { finished, retrySafe } from './execution-policy.js';
export class RunProgress {
  constructor(
    private readonly db: Database,
    private readonly retention: AIRetention,
  ) {}
  async advance(runId: string) {
    await this.db.$transaction(
      async (tx) => {
        await lockRun(tx, runId);
        const run = await tx.run.findUnique({ where: { id: runId } });
        if (!run || finished.includes(run.status)) return;
        if (run.status === 'queued')
          await tx.run.update({ where: { id: runId }, data: { status: 'running' } });
        const scopes = await tx.runScope.findMany({
          where: { runId },
          orderBy: { itemIndex: 'asc' },
        });
        for (const scope of scopes.filter((s) => s.status === 'running')) {
          const graph = WorkflowSchema.parse(scope.definition);
          const tasks = await tx.nodeExecution.findMany({ where: { runId, scope: scope.key } });
          for (const task of tasks.filter((t) => t.status === 'waiting' && t.reason === 'loop')) {
            const children = scopes.filter((s) => s.parentTaskId === task.id);
            if (children.length && children.every((s) => s.status === 'succeeded')) {
              const output = {
                items: children
                  .sort((a, b) => a.itemIndex - b.itemIndex)
                  .map((s) => s.output ?? {}),
              };
              await tx.nodeExecution.update({
                where: { id: task.id },
                data: {
                  status: 'succeeded',
                  output: json(output),
                  finishedAt: new Date(),
                  reason: null,
                },
              });
              await tx.nodeAttempt.updateMany({
                where: { taskId: task.id, status: 'waiting' },
                data: { status: 'succeeded', finishedAt: new Date() },
              });
              task.status = 'succeeded';
              task.output = output;
              await event(tx, runId, 'node.succeeded', { nodeId: task.nodeId, scope: scope.key });
            }
          }
          const failures = tasks.find((t) => ['failed', 'unknown'].includes(t.status));
          if (failures) {
            await tx.run.update({
              where: { id: runId },
              data: { status: failures.status, error: failures.error, finishedAt: new Date() },
            });
            const interrupted = await tx.nodeExecution.findMany({
              where: { runId, status: { in: ['pending', 'running'] } },
            });
            for (const task of interrupted) {
              const graph = WorkflowSchema.parse(
                scopes.find((s) => s.key === task.scope)!.definition,
              );
              const node = graph.nodes.find((n) => n.id === task.nodeId)!;
              const unknown = task.status === 'running' && !run.preview && !retrySafe(node);
              await tx.nodeExecution.update({
                where: { id: task.id },
                data: {
                  status: unknown ? 'unknown' : 'cancelled',
                  error: unknown
                    ? 'Another branch failed while this external operation was in flight. Inspect the destination before retrying.'
                    : null,
                  leaseUntil: null,
                  finishedAt: new Date(),
                },
              });
              await tx.nodeAttempt.updateMany({
                where: { taskId: task.id, status: 'running' },
                data: { status: unknown ? 'unknown' : 'cancelled', finishedAt: new Date() },
              });
            }
            await this.retention.purgeAIDetails(tx, runId);
            await event(tx, runId, `run.${failures.status}`, { message: failures.error });
            return;
          }
          if (
            tasks.length === graph.nodes.length &&
            tasks.every((t) => ['succeeded', 'skipped'].includes(t.status))
          ) {
            const leaves = graph.nodes.filter((n) => !graph.edges.some((e) => e.source === n.id));
            const results = leaves
              .map((n) => tasks.find((t) => t.nodeId === n.id))
              .filter((t) => t?.status === 'succeeded')
              .map((t) => t!.output);
            await tx.runScope.update({
              where: { id: scope.id },
              data: {
                status: 'succeeded',
                output: json(results.length === 1 ? results[0] : { items: results }),
              },
            });
            if (scope.key === 'root') {
              await tx.run.update({
                where: { id: runId },
                data: { status: 'succeeded', finishedAt: new Date() },
              });
              await this.retention.purgeAIDetails(tx, runId);
              await event(tx, runId, 'run.succeeded');
            } else await dispatch(tx, 'advance', { runId });
            continue;
          }
          const next = frontier(graph, tasks as ExecutionState[]);
          for (const nodeId of next.skipped) {
            await tx.nodeExecution.create({
              data: { runId, scope: scope.key, nodeId, status: 'skipped', finishedAt: new Date() },
            });
            await event(tx, runId, 'node.skipped', { nodeId, scope: scope.key });
          }
          for (const nodeId of next.ready) {
            const task = await tx.nodeExecution.create({
              data: { runId, scope: scope.key, nodeId },
            });
            await dispatch(tx, 'execute', { taskId: task.id });
          }
          if (next.skipped.length) await dispatch(tx, 'advance', { runId });
        }
        const root = await tx.runScope.findUnique({ where: { runId_key: { runId, key: 'root' } } });
        if (root?.status === 'running') {
          const active = await tx.nodeExecution.count({
            where: { runId, status: { in: ['pending', 'running'] } },
          });
          await tx.run.update({
            where: { id: runId },
            data: { status: active ? 'running' : 'waiting' },
          });
        }
      },
      { timeout: 20_000 },
    );
  }
}
