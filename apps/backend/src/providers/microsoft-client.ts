import { OperationError } from '@forge/contracts';
import { assertAppEnabled } from '../connections/connection-policy.js';
import type { Connections } from '../connections/connections.js';
import { providerFetch } from '../connections/transport.js';
import { Database } from '../infrastructure/database.js';
import { encrypt } from '../infrastructure/security.js';
export class MicrosoftClient {
  constructor(
    private readonly db: Database,
    private readonly connections: Connections,
  ) {}
  async microsoft(
    id: string,
    path: string,
    body?: object,
    method?: string,
    signal?: AbortSignal,
  ): Promise<any> {
    const record = await this.connections.get(id, 'microsoft');
    if (
      path.startsWith('me/messages') ||
      path.startsWith('me/mailFolders') ||
      path === 'me/sendMail'
    )
      assertAppEnabled('microsoft', record.credentials, 'outlook');
    if (!record.credentials.tokens)
      throw new Error('Connect this Microsoft account before running.');
    let tokens = JSON.parse(record.credentials.tokens);
    if (Number(tokens.expires_at) < Date.now() + 60_000) {
      try {
        const refreshed = await this.connections.microsoftToken(record.credentials, {
          grant_type: 'refresh_token',
          refresh_token: tokens.refresh_token,
          scope: this.connections.microsoftScopes(record.credentials),
        });
        tokens = {
          ...tokens,
          ...refreshed,
          expires_at: Date.now() + Number(refreshed.expires_in) * 1000,
        };
        const changed = await this.db.connection.updateMany({
          where: { id, secret: record.secret },
          data: {
            secret: encrypt({
              ...this.connections.storedCredentials(record.credentials),
              tokens: JSON.stringify(tokens),
            }),
          },
        });
        if (!changed.count)
          throw new OperationError('The connection changed. Retry this step.', true);
      } catch {
        await this.db.connection.updateMany({
          where: { id, secret: record.secret },
          data: { status: 'reconnect' },
        });
        throw new Error('Microsoft access expired. Reconnect the account.');
      }
    }
    if (path.startsWith('/') || path.includes('://'))
      throw new Error('Choose a supported Microsoft resource.');
    return providerFetch(`https://graph.microsoft.com/v1.0/${path}`, {
      method: method ?? (body ? 'POST' : 'GET'),
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
        'Content-Type': 'application/json',
        Prefer: 'outlook.body-content-type="text"',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal,
    });
  }
}
