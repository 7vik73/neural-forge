import type { Tx } from '../../infrastructure/database.js';
import type { ControlWork } from '../types.js';
export type ControlResult = { status: 'succeeded' | 'waiting' };
export interface ControlHandler {
  execute(tx: Tx, work: ControlWork): Promise<ControlResult>;
}
