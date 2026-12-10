import { OperationError } from '@forge/contracts';
import type { Connections } from '../connections/connections.js';
import { providerFetch } from '../connections/transport.js';
export class SlackClient {
  constructor(private readonly connections: Connections) {}
  async slack(id: string, method: string, body: object = {}, signal?: AbortSignal) {
    const { credentials } = await this.connections.get(id, 'slack');
    const result = await providerFetch(`https://slack.com/api/${method}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${credentials.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
    if (!result.ok) {
      const reason: Record<string, string> = {
        not_in_channel: 'Invite the Neural Forge bot to the selected Slack channel.',
        channel_not_found:
          'Choose a Slack channel visible to this bot, then refresh its resources.',
        missing_scope: 'Add the required Slack bot scope and reinstall the app to the workspace.',
        restricted_action: 'The Slack app is not allowed to post in this channel.',
        invalid_auth: 'Reconnect Slack with the current Bot User OAuth Token.',
        not_authed: 'Reconnect Slack with the current Bot User OAuth Token.',
      };
      const detail = reason[result.error] || 'Check the bot scopes and channel membership.';
      throw new OperationError(
        `Slack rejected the request: ${detail}`,
        result.error === 'ratelimited',
        false,
        result.error === 'ratelimited' ? 60_000 : undefined,
      );
    }
    return result;
  }
}
