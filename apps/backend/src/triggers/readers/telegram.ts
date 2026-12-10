import { type JsonObject, type WorkflowNode } from '@forge/contracts';
import { Connections } from '../../connections/connections.js';
import type { Incoming } from '../types.js';
export class TelegramReader {
  constructor(private readonly connections: Connections) {}
  async read(
    node: WorkflowNode,
    previous?: JsonObject,
  ): Promise<{ events: Incoming[]; checkpoint: JsonObject }> {
    const initialized = previous?.initialized === true;
    const events: Incoming[] = [];
    switch (node.type) {
      case 'trigger.telegram': {
        const updates = await this.connections.telegram(
          String(node.config.connectionId),
          'getUpdates',
          {
            timeout: 0,
            limit: 100,
            ...(initialized ? { offset: Number(previous?.offset ?? 0) } : { offset: -1 }),
          },
        );
        let offset = Number(previous?.offset ?? 0);
        for (const update of updates) {
          offset = Math.max(offset, update.update_id + 1);
          if (initialized && update.message?.text)
            events.push({
              key: String(update.update_id),
              input: { text: update.message.text, chatId: String(update.message.chat.id) },
            });
        }
        return { events, checkpoint: { initialized: true, offset } };
      }
    }
    return { events, checkpoint: { initialized: true } };
  }
}
