import { catalog } from '@forge/connectors';
import type { WorkflowNode } from '@forge/contracts';
import { Database } from '../infrastructure/database.js';
import { decrypt } from '../infrastructure/security.js';
import { assertAppEnabled, nodeApp } from './connection-policy.js';
import type { Connections } from './connections.js';
export class NodeConnectionChecks {
  constructor(
    private readonly db: Database,
    private readonly connections: Connections,
  ) {}
  async assertNode(node: WorkflowNode, preview = false) {
    const definition = catalog.find((item) => item.type === node.type);
    if (!definition?.connectionKind) return;
    if (node.type === 'trigger.gmail' && Array.isArray(node.config.connectionIds)) {
      for (const id of node.config.connectionIds)
        await this.assertNode(
          {
            ...node,
            config: { ...node.config, connectionIds: undefined as never, connectionId: String(id) },
          },
          preview,
        );
      return;
    }
    if (!node.config.connectionId) return;
    const record = await this.db.connection.findUnique({
      where: { id: String(node.config.connectionId) },
    });
    if (!record || record.kind !== definition.connectionKind)
      throw new Error('Choose a matching connected account.');
    if (
      (!preview || definition.effect === 'read') &&
      !['connected', 'configured'].includes(record.status)
    )
      throw new Error('Test or reconnect this account in Connections.');
    if (['google', 'microsoft'].includes(record.kind))
      assertAppEnabled(record.kind, decrypt(record.secret), nodeApp(node));
  }
  async assertApp(id: string, app: string) {
    const record = await this.connections.get(id);
    assertAppEnabled(record.kind, record.credentials, app);
  }
}
