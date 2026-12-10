import { type JsonObject, type WorkflowNode } from '@forge/contracts';
import { Connections } from '../../connections/connections.js';
import { initialOutlookCheckpoint, readOutlookPage } from '../outlook-checkpoint.js';
import type { Incoming } from '../types.js';
export class OutlookReader {
  constructor(private readonly connections: Connections) {}
  async read(
    node: WorkflowNode,
    previous?: JsonObject,
  ): Promise<{ events: Incoming[]; checkpoint: JsonObject }> {
    const events: Incoming[] = [];
    switch (node.type) {
      case 'trigger.outlook':
        return readOutlookPage(this.connections, node, previous || initialOutlookCheckpoint(node));
    }
    return { events, checkpoint: { initialized: true } };
  }
}
