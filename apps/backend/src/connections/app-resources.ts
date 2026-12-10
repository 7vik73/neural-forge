import { SlackClient } from '../providers/slack-client.js';
import type { Connections } from './connections.js';
export class AppResources {
  constructor(
    private readonly connections: Connections,
    private readonly slackClient: SlackClient,
  ) {}
  async resources(id: string, kind: string, value?: string) {
    const record = await this.connections.get(id);
    if (record.kind === 'slack' && kind === 'channels') {
      const result = await this.slackClient.slack(id, 'conversations.list', {
        limit: 200,
        exclude_archived: true,
      });
      return (result.channels ?? []).map((c: any) => ({ id: c.id, name: c.name }));
    }
    return [];
  }
}
