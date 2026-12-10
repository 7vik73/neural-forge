import { type JsonObject, type WorkflowNode } from '@forge/contracts';
import type { Connections } from '../../connections/connections.js';
import { providerFetch } from '../../connections/transport.js';
export class DiscordActions {
  constructor(private readonly connections: Connections) {}
  async execute(node: WorkflowNode, input: JsonObject, signal?: AbortSignal): Promise<JsonObject> {
    const c = node.config,
      id = String(c.connectionId);
    {
      const { credentials } = await this.connections.get(id, 'discord');
      const url = new URL(credentials.webhook!);
      if (
        url.protocol !== 'https:' ||
        !['discord.com', 'discordapp.com'].includes(url.hostname) ||
        !/^\/api\/webhooks\/\d+\/[\w-]+$/.test(url.pathname)
      )
        throw new Error('Paste a valid Discord channel webhook URL.');
      url.search = '?wait=true';
      const result = await providerFetch(url.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: String(input.text).slice(0, 2000),
          allowed_mentions: { parse: [] },
        }),
        signal,
      });
      return { id: result.id, text: result.content ?? '' };
    }
    throw new Error('This app action is not supported.');
  }
}
