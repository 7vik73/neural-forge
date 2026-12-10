import { OperationError, type JsonObject } from '@forge/contracts';
import type { Connections } from '../connections/connections.js';
import { providerFetch } from '../connections/transport.js';
export class TelegramClient {
  constructor(private readonly connections: Connections) {}
  async telegram(id: string, method: string, body: JsonObject = {}, signal?: AbortSignal) {
    return (await this.telegramSnapshot(id, method, body, signal)).result;
  }
  async telegramSnapshot(id: string, method: string, body: JsonObject = {}, signal?: AbortSignal) {
    const { credentials, secret: identity } = await this.connections.get(id, 'telegram');
    const result = await providerFetch(
      `https://api.telegram.org/bot${credentials.token}/${method}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      },
    );
    if (!result.ok)
      throw new OperationError(
        'Telegram rejected the request. Check the destination and bot permissions.',
      );
    return { identity, result: result.result };
  }
}
