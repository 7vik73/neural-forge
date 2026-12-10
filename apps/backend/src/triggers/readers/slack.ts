import { type JsonObject, type WorkflowNode } from '@forge/contracts';
import { Connections } from '../../connections/connections.js';
import type { Incoming } from '../types.js';
export class SlackReader {
  constructor(private readonly connections: Connections) {}
  async read(
    node: WorkflowNode,
    previous?: JsonObject,
  ): Promise<{ events: Incoming[]; checkpoint: JsonObject }> {
    const initialized = previous?.initialized === true;
    const events: Incoming[] = [];
    switch (node.type) {
      case 'trigger.slack': {
        const channel = String(node.config.channelId),
          last = String(previous?.last ?? '0');
        let cursor: string | undefined,
          latest = last,
          count = 0;
        do {
          const result = await this.connections.apps.slack(
            String(node.config.connectionId),
            'conversations.history',
            {
              channel,
              limit: initialized ? 100 : 1,
              ...(initialized ? { oldest: last, inclusive: false } : {}),
              ...(cursor ? { cursor } : {}),
            },
          );
          for (const m of result.messages ?? []) {
            if (String(m.ts) > latest) latest = String(m.ts);
            if (initialized && m.type === 'message' && !m.subtype)
              events.push({
                key: `${channel}-${m.ts}`,
                input: { id: m.ts, text: m.text ?? '', channelId: channel },
              });
            count++;
          }
          cursor = initialized ? result.response_metadata?.next_cursor : undefined;
          if (count > 1000)
            throw new Error(
              'More than 1,000 Slack messages are pending. Narrow the channel selection.',
            );
        } while (cursor);
        events.sort((a, b) => a.key.localeCompare(b.key));
        return { events, checkpoint: { initialized: true, last: latest } };
      }
    }
    return { events, checkpoint: { initialized: true } };
  }
}
