import type { Tx } from '../../infrastructure/database.js';
import type { ControlWork } from '../types.js';
import type { ControlHandler, ControlResult } from './types.js';
export class DelayControl implements ControlHandler {
  async execute(tx: Tx, work: ControlWork): Promise<ControlResult> {
    const { task, node } = work;
    await tx.nodeExecution.update({
      where: { id: task.id },
      data: {
        status: 'waiting',
        reason: 'delay',
        wakeAt: new Date(Date.now() + Number(node.config.seconds) * 1000),
        leaseUntil: null,
      },
    });
    return { status: 'waiting' };
  }
}
