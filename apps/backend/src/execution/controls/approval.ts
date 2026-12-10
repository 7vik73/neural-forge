import type { Tx } from '../../infrastructure/database.js';
import type { ControlWork } from '../types.js';
import type { ControlHandler, ControlResult } from './types.js';
export class ApprovalControl implements ControlHandler {
  async execute(tx: Tx, work: ControlWork): Promise<ControlResult> {
    const { task } = work;
    await tx.nodeExecution.update({
      where: { id: task.id },
      data: { status: 'waiting', reason: 'approval', wakeAt: null, leaseUntil: null },
    });
    return { status: 'waiting' };
  }
}
