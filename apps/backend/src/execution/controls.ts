import { Database, dispatch, event } from '../infrastructure/database.js';
import { lockRun } from './execution-locks.js';
import { finished } from './execution-policy.js';
import { StepState } from './step-state.js';
import type { ControlWork } from './types.js';
export class ControlSteps {
  private readonly handlers: Record<string, ControlHandler> = {
    'logic.delay': new DelayControl(),
    'logic.approval': new ApprovalControl(),
    'logic.foreach': new ForeachControl(),
  };
  constructor(
    private readonly db: Database,
    private readonly state: StepState,
  ) {}
  async control(work: ControlWork) {
    const { run, task, node, attempt } = work;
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
        const result = await this.handlers[node.type]!.execute(tx, work);
        const completed = result.status === 'succeeded';
        await tx.nodeAttempt.update({
          where: { taskId_number: { taskId: task.id, number: attempt } },
          data: { status: completed ? 'succeeded' : 'waiting', finishedAt: new Date() },
        });
        await event(tx, run.id, completed ? 'node.succeeded' : 'node.waiting', {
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

import { ApprovalControl } from './controls/approval.js';
import { DelayControl } from './controls/delay.js';
import { ForeachControl } from './controls/foreach.js';
import type { ControlHandler } from './controls/types.js';
