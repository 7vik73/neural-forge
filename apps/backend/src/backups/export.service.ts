import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.js';
import { storagePath, WorkspaceFiles } from '../files/workspace-files.js';
import { currentWorkspace } from '../identity/access-context.js';
import { Database } from '../infrastructure/database.js';
import { decrypt } from '../infrastructure/security.js';
import { requireWorkspaceRole } from '../workspaces/workspace-access.js';
import { backupInput, names } from './backup-format.js';
import { sealWorkspaceBackup } from './encryption.js';
export class WorkspaceExport {
  constructor(private readonly db: Database) {}
  async backup(body: unknown) {
    await requireWorkspaceRole(this.db, 'owner');
    const { passphrase } = backupInput.parse(body);
    const workspace = await this.db.workspace.findUniqueOrThrow({
      where: { id: currentWorkspace() },
    });
    const tables = await this.db.$transaction(
      async (tx) => {
        const result: Record<string, any[]> = {};
        for (const name of names) {
          result[name] = (await (tx as any)[name].findMany()).map(
            ({ workspaceId, ...record }: any) => record,
          );
        }
        result.connection = result.connection!.map(({ secret, ...connection }) => ({
          ...connection,
          credentials: decrypt(secret),
        }));
        return result;
      },
      { isolationLevel: 'RepeatableRead', timeout: 30_000 },
    );
    const files: { path: string; text: string }[] = [];
    const root = await storagePath(this.db),
      local = new WorkspaceFiles(this.db);
    const visit = async (folder: string) => {
      for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
        if (entry.isSymbolicLink()) continue;
        const path = [folder, entry.name].filter(Boolean).join('/');
        if (entry.isDirectory()) await visit(path);
        else if (/\.(txt|md|csv|json)$/i.test(entry.name)) files.push(await local.read(path));
      }
    };
    await visit('');
    return sealWorkspaceBackup(
      {
        schemaVersion: config.schemaVersion,
        name: workspace.name,
        settings: workspace.settings,
        tables,
        files,
      },
      passphrase,
    );
  }
}
