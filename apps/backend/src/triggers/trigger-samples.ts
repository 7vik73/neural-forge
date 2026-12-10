import { WorkflowSchema } from '@forge/contracts';
import { z } from 'zod';
import { Connections } from '../connections/connections.js';
import { Database } from '../infrastructure/database.js';
import { GmailSamples } from './gmail-samples.js';
import { OutlookSamples } from './outlook-samples.js';
export class TriggerSamples {
  private readonly gmail: GmailSamples;
  private readonly outlook: OutlookSamples;
  constructor(
    private readonly db: Database,
    connections: Connections,
  ) {
    this.gmail = new GmailSamples(connections);
    this.outlook = new OutlookSamples(connections);
  }
  async sample(id: string, body: unknown) {
    await this.db.workflow.findUniqueOrThrow({ where: { id } });
    const { definition } = z.object({ definition: WorkflowSchema }).parse(body);
    const trigger = definition.nodes.find((n) => n.type.startsWith('trigger.'));
    if (trigger?.type === 'trigger.outlook') return this.outlook.sample(trigger);
    if (trigger?.type !== 'trigger.gmail')
      throw new Error(
        'Sample fetching is available for Gmail. Use manual sample input for this trigger.',
      );
    return this.gmail.sample(trigger);
  }
}
