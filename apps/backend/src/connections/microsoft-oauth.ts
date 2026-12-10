import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { accessScope, currentWorkspace } from '../identity/access-context.js';
import { Database } from '../infrastructure/database.js';
import { digest, encrypt } from '../infrastructure/security.js';
import type { Connections } from './connections.js';
import { providerFetch } from './transport.js';
export class MicrosoftOAuth {
  constructor(
    private readonly db: Database,
    private readonly connections: Connections,
  ) {}
  microsoftTenant(c: Record<string, string>) {
    const tenant = c.tenant || 'common';
    if (!/^(organizations|common|consumers|[a-fA-F0-9-]{36})$/.test(tenant))
      throw new Error('Choose a valid Microsoft tenant.');
    return tenant;
  }
  async microsoftAuthorize(id: string) {
    const record = await this.connections.get(id, 'microsoft'),
      state = randomBytes(32).toString('hex');
    await this.db.accountToken.create({
      data: {
        id: digest(state),
        purpose: 'microsoft_oauth',
        userId: accessScope.getStore()!.userId,
        workspaceId: currentWorkspace(),
        connectionId: id,
        expiresAt: new Date(Date.now() + 600_000),
      },
    });
    const scope = this.microsoftScopes(record.credentials);
    const url = new URL(
      `https://login.microsoftonline.com/${this.microsoftTenant(record.credentials)}/oauth2/v2.0/authorize`,
    );
    url.search = new URLSearchParams({
      client_id: record.credentials.clientId!,
      response_type: 'code',
      redirect_uri: `${config.appUrl}/api/v1/connections/microsoft/callback`,
      response_mode: 'query',
      scope,
      state,
    }).toString();
    return { url: url.toString() };
  }
  microsoftScopes(c: Record<string, string>) {
    return [
      'offline_access',
      'User.Read',
      ...((c.apps ?? 'outlook').includes('outlook') ? ['Mail.ReadWrite', 'Mail.Send'] : []),
    ].join(' ');
  }
  async microsoftToken(c: Record<string, string>, values: Record<string, string>) {
    return providerFetch(
      `https://login.microsoftonline.com/${this.microsoftTenant(c)}/oauth2/v2.0/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: c.clientId!,
          client_secret: c.clientSecret!,
          redirect_uri: `${config.appUrl}/api/v1/connections/microsoft/callback`,
          ...values,
        }).toString(),
      },
    );
  }
  async microsoftCallback(code: string, state: string) {
    const pending = await this.db.accountToken.findFirst({
      where: {
        id: digest(state),
        purpose: 'microsoft_oauth',
        userId: accessScope.getStore()!.userId,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (!pending?.workspaceId || !pending.connectionId)
      throw new Error('Microsoft authorization expired. Connect again.');
    const claim = await this.db.accountToken.updateMany({
      where: { id: pending.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (!claim.count) throw new Error('Authorization was already used.');
    return this.db.withWorkspace(
      pending.workspaceId,
      async () => {
        const record = await this.connections.get(pending.connectionId!, 'microsoft');
        const tokens = await this.microsoftToken(record.credentials, {
          grant_type: 'authorization_code',
          code,
          scope: this.microsoftScopes(record.credentials),
        });
        tokens.expires_at = Date.now() + Number(tokens.expires_in) * 1000;
        const changed = await this.db.connection.updateMany({
          where: { id: record.id, secret: record.secret },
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
}
