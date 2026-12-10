import { WorkflowSchema } from '@forge/contracts';
import { Database, dispatch, event, json } from '../infrastructure/database.js';
import { lockRun } from './execution-locks.js';
import { finished } from './execution-policy.js';
import { StepState } from './step-state.js';
import type { ControlWork } from './types.js';
export class ControlSteps {
  constructor(
    private readonly db: Database,
    private readonly state: StepState,
  ) {}
  async control(work: ControlWork) {
    const { run, task, node, input, attempt, graph } = work;
    if (run.preview && node.type !== 'logic.foreach')
      return this.state.complete(task.id, run.id, node.id, attempt, {
        simulated: true,
        ...(node.type === 'logic.approval'
          ? { approved: true }
          : { resumedAt: new Date().toISOString() }),
      });
    await this.db.$transaction(
      async (tx) => {
        await lockRun(tx, run.id);
        const current = await tx.run.findUniqueOrThrow({ where: { id: run.id } });
        if (finished.includes(current.status)) return;
        if (node.type === 'logic.foreach') {
          if (!Array.isArray(input.items) || input.items.length > graph.settings.maxItems)
            throw new Error(`Choose a list with at most ${graph.settings.maxItems} items.`);
          const body = WorkflowSchema.parse(node.config.body);
          if (!body.settings.ai && graph.settings.ai) body.settings.ai = graph.settings.ai;
          if (!input.items.length) {
            await tx.nodeExecution.update({
              where: { id: task.id },
              data: {
                status: 'succeeded',
                output: { items: [] },
                leaseUntil: null,
                finishedAt: new Date(),
              },
            });
          } else {
            for (const [index, item] of input.items.entries())
              await tx.runScope.upsert({
                where: { runId_key: { runId: run.id, key: `${task.id}-${index}` } },
                create: {
                  runId: run.id,
                  key: `${task.id}-${index}`,
                  definition: json(body),
                  input: json({ item, index }),
                  parentTaskId: task.id,
                  itemIndex: index,
                },
                update: {},
              });
            await tx.nodeExecution.update({
              where: { id: task.id },
              data: { status: 'waiting', reason: 'loop', leaseUntil: null },
            });
          }
        } else
          await tx.nodeExecution.update({
            where: { id: task.id },
            data: {
              status: 'waiting',
              reason: node.type === 'logic.delay' ? 'delay' : 'approval',
              wakeAt:
                node.type === 'logic.delay'
                  ? new Date(Date.now() + Number(node.config.seconds) * 1000)
                  : null,
              leaseUntil: null,
            },
          });
        const emptyList =
          node.type === 'logic.foreach' && Array.isArray(input.items) && !input.items.length;
        await tx.nodeAttempt.update({
          where: { taskId_number: { taskId: task.id, number: attempt } },
          data: { status: emptyList ? 'succeeded' : 'waiting', finishedAt: new Date() },
        });
        await event(tx, run.id, emptyList ? 'node.succeeded' : 'node.waiting', {
          nodeId: node.id,
          reason: node.type.slice(6),
          message: node.config.message ?? '',
        });
        await dispatch(tx, 'advance', { runId: run.id });
      },
      { timeout: 20_000 },
    );
  }
}
