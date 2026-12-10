import { type JsonObject, type WorkflowNode } from '@forge/contracts';
import { SlackClient } from '../slack-client.js';
export class SlackActions {
  constructor(private readonly client: SlackClient) {}
  async execute(node: WorkflowNode, input: JsonObject, signal?: AbortSignal): Promise<JsonObject> {
    const [, action] = node.type.split('.'),
      c = node.config,
      id = String(c.connectionId);
    {
      const result = await this.client.slack(
        id,
        action === 'read' ? 'conversations.history' : 'chat.postMessage',
        {
          channel: String(c.channelId),
          ...(action === 'read' ? { limit: 100 } : { text: String(input.text) }),
        },
        signal,
      );
      return action === 'read'
        ? { items: result.messages ?? [] }
        : { id: result.ts, text: result.message?.text ?? String(input.text) };
    }
    throw new Error('This app action is not supported.');
  }
}
