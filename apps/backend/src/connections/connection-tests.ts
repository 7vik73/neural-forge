import { geminiAdapter } from '../ai/ai-providers.js';
import { Database } from '../infrastructure/database.js';
import { decrypt } from '../infrastructure/security.js';
import { activeApps, googleAppScopes } from './connection-policy.js';
import type { Connections } from './connections.js';
import { providerFetch } from './transport.js';
export class ConnectionTests {
  constructor(
    private readonly db: Database,
    private readonly connections: Connections,
  ) {}
  async test(id: string) {
    const record = await this.connections.get(id);
    try {
      switch (record.kind) {
        case 'telegram':
          await this.connections.telegram(id, 'getMe');
          break;
        case 'google':
          {
            const auth = await this.connections.google(id),
              apps = activeApps('google', record.credentials);
            const access = (await auth.getAccessToken()).token;
            if (!access) throw new Error('Reconnect this Google account.');
            const info = await auth.getTokenInfo(access);
            for (const app of apps)
              if (googleAppScopes[app]!.some((scope) => !info.scopes.includes(scope)))
                throw new Error(
                  'Reconnect this Google account and grant access to the selected apps.',
                );
          }
          break;
        case 'gemini': {
          const models = await geminiAdapter.models(record.credentials);
          if (!models.length)
            throw new Error('The selected Gemini model is unavailable to this key.');
          break;
        }
        case 'microsoft':
          await this.connections.microsoft(id, 'me?$select=id');
          break;
        case 'slack':
          await this.connections.apps.slack(id, 'auth.test');
          break;
        case 'discord':
          await providerFetch(record.credentials.webhook!);
          break;
      }
      if (record.kind === 'telegram') {
        await this.db.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('telegram-connections'))`;
          const records = await this.db.system.connection.findMany({
            where: { kind: 'telegram', status: 'connected', id: { not: id } },
          });
          if (records.some((other) => decrypt(other.secret).token === record.credentials.token))
            throw new Error(
              'This bot is already active on this installation. Use a different bot.',
            );
          await tx.connection.update({ where: { id }, data: { status: 'connected' } });
        });
      } else
        await this.db.connection.update({
          where: { id },
          data: { status: 'connected' },
        });
      return {
        ok: true,
        message: 'Connection is ready.',
      };
    } catch {
      await this.db.connection.update({ where: { id }, data: { status: 'reconnect' } });
      throw new Error(
        'Connection failed. Check the credentials, permissions, and provider settings.',
      );
    }
  }
}
