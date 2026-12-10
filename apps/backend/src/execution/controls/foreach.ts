import { WorkflowSchema } from '@forge/contracts';
import type { Tx } from '../../infrastructure/database.js';
import { json } from '../../infrastructure/database.js';
import type { ControlWork } from '../types.js';
import type { ControlHandler, ControlResult } from './types.js';
export class ForeachControl implements ControlHandler {
  async execute(tx: Tx, work: ControlWork): Promise<ControlResult> {
    const { run, task, node, input, graph } = work;
    {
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
    }
    return { status: Array.isArray(input.items) && !input.items.length ? 'succeeded' : 'waiting' };
  }
}
