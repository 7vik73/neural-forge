import { OperationError } from '@forge/contracts';
import { google } from 'googleapis';
import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { accessScope, currentWorkspace } from '../identity/access-context.js';
import { Database } from '../infrastructure/database.js';
import { digest, encrypt } from '../infrastructure/security.js';
import { assertAppEnabled } from './connection-policy.js';
import type { Connections } from './connections.js';
export class GoogleOAuth {
  constructor(
    private readonly db: Database,
    private readonly connections: Connections,
  ) {}
  oauth(credentials: Record<string, string>) {
    return new google.auth.OAuth2(
      credentials.clientId,
      credentials.clientSecret,
      `${config.appUrl}/api/v1/connections/google/callback`,
    );
  }
  async authorize(id: string) {
    const connection = await this.connections.get(id);
    if (connection.kind === 'microsoft') return this.connections.microsoftAuthorize(id);
    if (connection.kind !== 'google') throw new Error('This app does not use OAuth.');
    const client = this.connections.oauth(connection.credentials);
    const state = encrypt({ id, nonce: randomBytes(24).toString('hex') });
    await this.db.accountToken.create({
      data: {
        id: digest(state),
        purpose: 'google_oauth',
        userId: accessScope.getStore()!.userId,
        workspaceId: currentWorkspace(),
        connectionId: id,
        expiresAt: new Date(Date.now() + 600_000),
      },
    });
    return {
      url: client.generateAuthUrl({
        access_type: 'offline',
        prompt: 'consent',
        state,
        include_granted_scopes: true,
        scope: (connection.credentials.apps ?? 'gmail').split(',').flatMap(
          (app) =>
            ({
              gmail: ['https://www.googleapis.com/auth/gmail.modify'],
              drive: ['https://www.googleapis.com/auth/drive'],
              calendar: [
                'https://www.googleapis.com/auth/calendar.events',
                'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
              ],
            })[app.trim()] ?? [],
        ),
      }),
    };
  }
  async callback(code: string, state: string) {
    const pending = await this.db.accountToken.findFirst({
      where: {
        id: digest(state),
        purpose: 'google_oauth',
        userId: accessScope.getStore()!.userId,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (!pending?.workspaceId || !pending.connectionId)
      throw new Error('Google authorization expired. Start the connection again.');
    const claimed = await this.db.accountToken.updateMany({
      where: { id: pending.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (!claimed.count) throw new Error('Google authorization was already used.');
    return this.db.withWorkspace(
      pending.workspaceId,
      async () => {
        const id = pending.connectionId!;
        const record = await this.connections.get(id, 'google');
        const { tokens } = await this.connections.oauth(record.credentials).getToken(code);
        const changed = await this.db.connection.updateMany({
          where: { id, secret: record.secret },
          data: {
            secret: encrypt({
              ...this.connections.storedCredentials(record.credentials),
              tokens: JSON.stringify(tokens),
            }),
            status: 'connected',
          },
        });
        if (!changed.count)
          throw new Error('The connection changed during authorization. Start again.');
        return { workspaceId: pending.workspaceId };
      },
      { userId: pending.userId! },
    );
  }
  async google(id: string, app?: string) {
    const record = await this.connections.get(id, 'google');
    if (app) assertAppEnabled('google', record.credentials, app);
    if (!record.credentials.tokens) throw new Error('Connect this Google account before running.');
    const client = this.connections.oauth(record.credentials);
    client.setCredentials(JSON.parse(record.credentials.tokens));
    try {
      await client.getAccessToken();
    } catch {
      await this.db.connection.updateMany({
        where: { id, secret: record.secret },
        data: { status: 'reconnect' },
      });
      throw new Error('Your Google access expired. Reconnect the account in Connections.');
    }
    if (JSON.stringify(client.credentials) !== record.credentials.tokens) {
      const changed = await this.db.connection.updateMany({
        where: { id, secret: record.secret },
        data: {
          secret: encrypt({
            ...this.connections.storedCredentials(record.credentials),
            tokens: JSON.stringify(client.credentials),
          }),
          status: 'connected',
        },
      });
      if (!changed.count)
        throw new OperationError('The connection changed. Retry this step.', true);
    }
    return client;
  }
}
