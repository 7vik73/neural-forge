import { LocalFiles } from '@forge/connectors';
import { HttpException } from '@nestjs/common';
import { join } from 'node:path';
import { config } from '../config.js';
import { currentWorkspace } from '../identity/access-context.js';
import { Database } from '../infrastructure/database.js';
import { authorizedWorkspace, requireWorkspaceRole } from '../workspaces/workspace-access.js';
export async function storagePath(db: Database, workspaceId = currentWorkspace()) {
  const workspace = await authorizedWorkspace(db.system, workspaceId);
  if (!workspace || !/^[a-zA-Z0-9-]+$/.test(workspace.storageKey))
    throw new HttpException('This workspace was not found.', 404);
  return join(config.workspaceStorage, workspace.storageKey, 'files');
}
export class WorkspaceFiles {
  constructor(private readonly db: Database) {}
  async path(name: string, create = false) {
    return new LocalFiles(await storagePath(this.db)).path(name, create);
  }
  async list(name = '') {
    return new LocalFiles(await storagePath(this.db)).list(name);
  }
  async read(name: string) {
    return new LocalFiles(await storagePath(this.db)).read(name);
  }
  async write(name: string, text: string, create: boolean) {
    await requireWorkspaceRole(this.db, 'editor');
    return new LocalFiles(await storagePath(this.db)).write(name, text, create);
  }
}
