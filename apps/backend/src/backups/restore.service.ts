import { mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { config } from '../config.js';
import { storagePath, WorkspaceFiles } from '../files/workspace-files.js';
import { Database, json } from '../infrastructure/database.js';
import { Workspaces } from '../workspaces/workspaces.service.js';
import { backupInput, envelope, names, restorePayloadSchema } from './backup-format.js';
import { openBackup } from './encryption.js';
import { restoreIdentities } from './identity-mapping.js';
import { restoreRecords } from './restore-records.js';
export class WorkspaceRestore {
  constructor(
    private readonly db: Database,
    private readonly workspaces: Workspaces,
  ) {}
  async restore(ownerId: string, body: unknown) {
    const { passphrase, backup } = backupInput.extend({ backup: envelope }).parse(body);
    const payload = openBackup(backup, passphrase);
    if (payload.tables?.note?.length)
      throw new Error(
        'This archive contains retired My Notes data. Recover it using the older matching application version.',
      );
    const parsed = restorePayloadSchema.parse(payload);
    new Intl.DateTimeFormat('en', { timeZone: parsed.settings.timezone });
    parsed.tables.aIUsage ??= [];
    for (const name of names)
      if (!Array.isArray(parsed.tables[name]))
        throw new Error('This workspace backup is incomplete.');
    const workspace = await this.workspaces.create(
      ownerId,
      `${parsed.name.slice(0, 69)} (restored)`,
      parsed.settings,
    );
    const { maps, mapped, scopeKey } = restoreIdentities(parsed);
    try {
      await this.db.withWorkspace(
        workspace.id,
        async () => {
          const settings = {
            ...parsed.settings,
            defaultConnections: Object.fromEntries(
              Object.entries(parsed.settings.defaultConnections).map(([app, id]) => [
                app,
                maps.connection!.get(id) || '',
              ]),
            ),
            ai: parsed.settings.ai
              ? {
                  ...parsed.settings.ai,
                  connectionId: parsed.settings.ai.connectionId
                    ? maps.connection!.get(parsed.settings.ai.connectionId)
                    : undefined,
                }
              : undefined,
          };
          await this.db.workspace.update({
            where: { id: workspace.id },
            data: { settings: json(settings) },
          });
          const root = await storagePath(this.db),
            local = new WorkspaceFiles(this.db);
          for (const file of parsed.files) {
            // Validate the full relative path before making any directories.
            if (
              file.path.startsWith('/') ||
              file.path.includes('\\') ||
              file.path.split('/').some((p) => p === '..' || p === '.' || !p)
            )
              throw new Error('A backup file path is outside the workspace.');
            await mkdir(join(root, dirname(file.path)), { recursive: true });
            await local.write(file.path, file.text, true);
          }
          await this.db.$transaction(
            async (tx) => {
              await restoreRecords(tx, parsed, { maps, mapped, scopeKey });
            },
            { timeout: 60_000 },
          );
        },
        { userId: ownerId },
      );
      return {
        ok: true,
        workspaceId: workspace.id,
        notice:
          'Restored into a new private workspace. Test connections and review workflows before enabling them.',
      };
    } catch (error) {
      await this.db.workspace.delete({ where: { id: workspace.id } });
      await rm(join(config.workspaceStorage, workspace.storageKey), {
        recursive: true,
        force: true,
      });
      throw error;
    }
  }
}
