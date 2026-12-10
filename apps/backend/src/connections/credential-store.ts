import { type ConnectionKind } from '@forge/contracts';
import { randomBytes } from 'node:crypto';
import { currentWorkspace } from '../identity/access-context.js';
import { Database } from '../infrastructure/database.js';
import { decrypt, encrypt } from '../infrastructure/security.js';
import { activeApps, disabledApps } from './connection-policy.js';
export class CredentialStore {
  constructor(private readonly db: Database) {}
  async list() {
    const records = await this.db.connection.findMany({ orderBy: { createdAt: 'asc' } });
    return records.map(({ id, name, kind, status, secret }) => ({
      id,
      name,
      kind,
      status,
      ...(['google', 'microsoft'].includes(kind)
        ? {
            apps: activeApps(kind, decrypt(secret)),
            disabledApps: disabledApps(kind, decrypt(secret)),
          }
        : {}),
    }));
  }
  async save(name: string, kind: ConnectionKind, secret: Record<string, string>, id?: string) {
    if (!name.trim()) throw new Error('Give this connection a name.');
    if (kind === 'google' || kind === 'microsoft') {
      if (!secret.clientId || !secret.clientSecret) {
        const shared = await this.db.appCredential.findUnique({ where: { provider: kind } });
        if (!shared)
          throw new Error(
            'Ask the installation administrator to configure this app’s OAuth credentials in Installation settings.',
          );
        secret = { ...secret, oauthSource: 'installation' };
      }
    }
    const required: Record<ConnectionKind, string[]> = {
      google: ['clientId', 'clientSecret'],
      telegram: ['token'],
      gemini: ['apiKey'],
      microsoft: ['clientId', 'clientSecret'],
      slack: ['token'],
      discord: ['webhook'],
    };
    for (const field of required[kind])
      if (
        !secret[field] &&
        !(secret.oauthSource === 'installation' && ['clientId', 'clientSecret'].includes(field))
      )
        throw new Error(`Set ${field} to connect this account.`);
    if (id) {
      const old = await this.get(id);
      if (old.kind !== kind) throw new Error('Connection types cannot be changed.');
    }
    if (kind === 'discord') {
      const u = new URL(secret.webhook!);
      if (
        u.protocol !== 'https:' ||
        !['discord.com', 'discordapp.com'].includes(u.hostname) ||
        !/^\/api\/webhooks\/\d+\/[\w-]+$/.test(u.pathname)
      )
        throw new Error('Paste a valid Discord channel webhook URL.');
    }
    const connectionId = id ?? randomBytes(16).toString('hex');
    const data = {
      where: { id: connectionId },
      create: { name, kind, secret: encrypt(secret) },
      update: { name, secret: encrypt(secret), status: 'untested' },
      select: { id: true, name: true, kind: true, status: true } as const,
    };
    if (kind !== 'telegram') return this.db.connection.upsert(data);
    return this.db.$transaction(async (tx) => {
      // Serialize token ownership, and coordinate edits with inbox dispatch.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('telegram-connections'))`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`telegram-${connectionId}`}))`;
      const records = await this.db.system.connection.findMany({ where: { kind: 'telegram' } });
      for (const record of records)
        if (record.id !== connectionId && decrypt(record.secret).token === secret.token)
          throw new Error(
            record.workspaceId === currentWorkspace()
              ? `This bot is already saved as ${record.name}. Use that connection.`
              : 'This bot is already connected on this installation. Use a different bot.',
          );
      const old = records.find((record) => record.id === connectionId);
      if (old && decrypt(old.secret).token !== secret.token)
        await tx.sourceCheckpoint.deleteMany({ where: { id: `telegram-${connectionId}` } });
      return tx.connection.upsert(data);
    });
  }
  async get(id: string, expected?: string) {
    const record = await this.db.connection.findUniqueOrThrow({ where: { id } });
    if (expected && record.kind !== expected)
      throw new Error('Choose the correct account type for this step.');
    const stored = decrypt(record.secret);
    let credentials = stored;
    if (stored.oauthSource === 'installation') {
      const app = await this.db.appCredential.findUnique({ where: { provider: record.kind } });
      if (!app)
        throw new Error(
          'This installation’s OAuth application must be configured before reconnecting.',
        );
      credentials = { ...decrypt(app.secret), ...stored };
    }
    return { ...record, credentials };
  }
  storedCredentials(credentials: Record<string, string>) {
    if (credentials.oauthSource !== 'installation') return credentials;
    const { clientId, clientSecret, ...stored } = credentials;
    return stored;
  }
}
