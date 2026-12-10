import { Limits, OperationError, WorkflowSchema, type JsonObject } from '@forge/contracts';
import { resolveInputs } from '@forge/workflow';
import { currentWorkspace } from '../identity/access-context.js';
import { Database, dispatch, event, json } from '../infrastructure/database.js';
import { redact } from '../infrastructure/security.js';
import { Operations } from '../operations/operations.js';
import { EmailBatchError } from '../providers/email-batch.js';
import { ControlSteps } from './controls.js';
import { lockRun } from './execution-locks.js';
import { finished, retrySafe } from './execution-policy.js';
import { StepState } from './step-state.js';
export class StepExecutor {
  constructor(
    private readonly db: Database,
    private readonly operations: Operations,
    private readonly state: StepState,
    private readonly controls: ControlSteps,
  ) {}
  async execute(taskId: string) {
    const initial = await this.db.nodeExecution.findUnique({ where: { id: taskId } });
    if (!initial) return;
    const work = await this.db.$transaction(
      async (tx) => {
        await lockRun(tx, initial.runId);
        const run = await tx.run.findUniqueOrThrow({ where: { id: initial.runId } });
        const task = await tx.nodeExecution.findUniqueOrThrow({ where: { id: taskId } });
        if (finished.includes(run.status) || task.status !== 'pending') return null;
        const scope = await tx.runScope.findUniqueOrThrow({
          where: { runId_key: { runId: run.id, key: task.scope } },
        });
        const graph = WorkflowSchema.parse(scope.definition);
        const node = graph.nodes.find((n) => n.id === task.nodeId)!;
        const prior = await tx.nodeExecution.findMany({
          where: { runId: run.id, scope: task.scope, status: 'succeeded' },
        });
        const outputs = Object.fromEntries(prior.map((t) => [t.nodeId, t.output as JsonObject]));
        let input: JsonObject;
        try {
          input = node.type.startsWith('trigger.')
            ? (scope.input as JsonObject)
            : resolveInputs(node, scope.input as JsonObject, outputs);
        } catch (error) {
          const message = redact((error as Error).message);
          await tx.nodeExecution.update({
            where: { id: taskId },
            data: { status: 'failed', error: message },
          });
          await dispatch(tx, 'advance', { runId: run.id });
          return null;
        }
        const attempt = task.attempt + 1;
        await tx.nodeExecution.update({
          where: { id: taskId },
          data: {
            status: 'running',
            attempt,
            input: json(input),
            startedAt: new Date(),
            leaseUntil: new Date(Date.now() + 60_000),
            reason: null,
          },
        });
        await tx.nodeAttempt.create({ data: { taskId, number: attempt, status: 'running' } });
        await event(tx, run.id, 'node.running', { nodeId: node.id, scope: task.scope, attempt });
        const predecessors = graph.edges
          .filter((e) => {
            if (e.target !== node.id) return false;
            const state = prior.find((t) => t.nodeId === e.source);
            return (
              state &&
              (e.sourcePort === 'out' || (state.output as JsonObject)?._branch === e.sourcePort)
            );
          })
          .map((e) => prior.find((t) => t.nodeId === e.source)!.output as JsonObject);
        return { run, task, node, input, graph, attempt, predecessors };
      },
      { timeout: 20_000 },
    );
    if (!work) return;
    const { run, task, node, input, graph, attempt, predecessors } = work;
    const controller = new AbortController();
    const heartbeat = setInterval(() => {
      void this.db.run
        .findUnique({ where: { id: run.id }, select: { status: true } })
        .then(async (current) => {
          if (!current || finished.includes(current.status)) controller.abort();
          else
            await this.db.nodeExecution.updateMany({
              where: { id: taskId, status: 'running', attempt },
              data: { leaseUntil: new Date(Date.now() + 60_000) },
            });
        })
        .catch(() => controller.abort());
    }, 10_000);
    try {
      if (
        node.type === 'logic.delay' ||
        node.type === 'logic.approval' ||
        node.type === 'logic.foreach'
      ) {
        await this.controls.control(work);
        return;
      }
      const output = await this.operations.execute(node, input, {
        workspaceId: currentWorkspace(),
        key: taskId,
        runId: run.id,
        preview: run.preview,
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(node.type.startsWith('ai.') ? 650_000 : 120_000),
        ]),
        timezone: graph.settings.timezone,
        ai: graph.settings.ai,
        predecessors,
      });
      if (Buffer.byteLength(JSON.stringify(output)) > Limits.fileBytes)
        throw new Error('Step output is larger than 20 MB. Split the input into smaller pieces.');
      await this.state.complete(taskId, run.id, node.id, attempt, output);
    } catch (error) {
      const err = error instanceof Error ? error : new Error('The step failed.');
      const transient =
        err instanceof OperationError
          ? err.transient
          : /timeout|ECONNRESET|ETIMEDOUT|fetch failed|socket hang up/i.test(err.message);
      const unknown =
        !retrySafe(node) && (err instanceof OperationError ? err.outcomeUnknown : transient);
      const retry = transient && retrySafe(node) && attempt < 3;
      const message = redact(
        unknown
          ? 'Outcome unknown. Inspect the destination before deciding whether to try again.'
          : err.message,
      );
      await this.db.$transaction(async (tx) => {
        await lockRun(tx, run.id);
        const current = await tx.run.findUniqueOrThrow({ where: { id: run.id } });
        if (finished.includes(current.status)) return;
        const updated = await tx.nodeExecution.updateMany({
          where: { id: taskId, status: 'running', attempt },
          data: {
            status: unknown ? 'unknown' : retry ? 'waiting' : 'failed',
            reason: retry ? 'retry' : null,
            error: message,
            ...(err instanceof EmailBatchError ? { output: json(err.result) } : {}),
            leaseUntil: null,
            wakeAt: retry
              ? new Date(
                  Date.now() +
                    Math.max(1000 * 2 ** (attempt - 1), (err as OperationError).retryAfterMs ?? 0),
                )
              : null,
            finishedAt: retry ? null : new Date(),
          },
        });
        if (!updated.count) return;
        await tx.nodeAttempt.update({
          where: { taskId_number: { taskId, number: attempt } },
          data: { status: unknown ? 'unknown' : 'failed', error: message, finishedAt: new Date() },
        });
        await event(
          tx,
          run.id,
          retry ? 'node.retrying' : unknown ? 'node.unknown' : 'node.failed',
          { nodeId: node.id, message },
        );
        await dispatch(tx, 'advance', { runId: run.id });
      });
    } finally {
      clearInterval(heartbeat);
    }
  }
}
