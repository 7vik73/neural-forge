import { Inject, Injectable } from '@nestjs/common';
import { ExecutionEngine, lockRun } from '../execution/engine.js';
import { currentWorkspace } from '../identity/access-context.js';
import { Database } from '../infrastructure/database.js';
import { decrypt, encrypt } from '../infrastructure/security.js';
import { pauseConnectionUsage } from './connection-impact.js';
import { configuredApps, disabledApps, googleAppScopes, groupedApps } from './connection-policy.js';
import { Connections } from './connections.js';
@Injectable()
export class ConnectionLifecycle {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(ExecutionEngine) private readonly engine: ExecutionEngine,
    @Inject(Connections) private readonly connections: Connections,
  ) {}
  async disconnect(id: string, appId?: string) {
    return this.db.$transaction(
      async (tx) => {
        await lockRun(tx, `connection-lifecycle:${currentWorkspace()}`);
        const record = await tx.connection.findUniqueOrThrow({ where: { id } });
        const targetApp = groupedApps[record.kind] ? appId : undefined;
        const credentials = decrypt(record.secret);
        if (appId && groupedApps[record.kind]) {
          if (!configuredApps(record.kind, credentials).includes(appId))
            throw new Error('This app is not part of this connection.');
          await tx.connection.update({
            where: { id },
            data: {
              secret: encrypt({
                ...credentials,
                disabledApps: [...new Set([...disabledApps(record.kind, credentials), appId])].join(
                  ',',
                ),
              }),
            },
          });
        } else {
          if (appId && appId !== record.kind) throw new Error('Choose a matching app connection.');
          await tx.connection.delete({ where: { id } });
        }
        await tx.accountToken.updateMany({
          where: { workspaceId: currentWorkspace(), connectionId: id, consumedAt: null },
          data: { consumedAt: new Date() },
        });
        const reason = `${appId ?? record.name} was disconnected in this workspace. Review connections before enabling this workflow again.`;
        return pauseConnectionUsage(tx, id, targetApp, reason, this.engine);
      },
      { timeout: 30000 },
    );
  }
  async reconnectApp(id: string, appId: string) {
    const record = await this.connections.get(id);
    if (
      !groupedApps[record.kind]?.includes(appId) ||
      !configuredApps(record.kind, record.credentials).includes(appId)
    )
      throw new Error('Authorize this app through a new connection first.');
    if (record.kind === 'google') {
      const auth = await this.connections.google(id);
      const access = (await auth.getAccessToken()).token;
      if (!access) throw new Error('Reconnect the Google account first.');
      const info = await auth.getTokenInfo(access);
      if (googleAppScopes[appId]!.some((scope) => !info.scopes.includes(scope))) {
        await this.db.connection.updateMany({
          where: { id, secret: record.secret },
          data: { status: 'reconnect' },
        });
        throw new Error(
          'Reconnect the Google account and grant the selected app permissions first.',
        );
      }
    } else {
      // Refresh and validate the shared Microsoft token without using a disabled app operation.
      await this.connections.test(id);
    }
    return this.db.$transaction(async (tx) => {
      await lockRun(tx, `connection-lifecycle:${currentWorkspace()}`);
      const current = await tx.connection.findUniqueOrThrow({ where: { id } });
      if (current.kind !== record.kind)
        throw new Error('This connection changed. Reload before connecting.');
      const credentials = decrypt(current.secret);
      if (!configuredApps(current.kind, credentials).includes(appId))
        throw new Error('This app is no longer authorized.');
      await tx.connection.update({
        where: { id },
        data: {
          secret: encrypt({
            ...credentials,
            disabledApps: disabledApps(current.kind, credentials)
              .filter((app) => app !== appId)
              .join(','),
          }),
          status: 'connected',
        },
      });
      return {
        ok: true,
        message: `${appId} is connected. Review and enable paused workflows when ready.`,
      };
    });
  }
}
