import type { WorkflowNode } from '@forge/contracts';
import { Connections } from '../connections/connections.js';
export class OutlookSamples {
  constructor(private readonly connections: Connections) {}
  async sample(trigger: WorkflowNode) {
    const connectionId = String(trigger.config.connectionId || '');
    const list = await this.connections.mailbox.browse('outlook', connectionId, '');
    const samples = [];
    for (const item of list.items.slice(0, 5))
      samples.push(
        await this.connections.apps.execute({ ...trigger, type: 'outlook.read' }, { id: item.id }),
      );
    return {
      samples,
      errors: [],
      notice: 'Read-only sample. No messages sent and no live checkpoints changed.',
    };
  }
}
