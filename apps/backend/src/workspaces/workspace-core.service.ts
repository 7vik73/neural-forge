import { HttpException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.js';
import { Database, json } from '../infrastructure/database.js';
import { defaultSettings } from './workspace-defaults.js';
export class WorkspaceCore {
  constructor(private readonly db: Database) {}
  async create(ownerId: string, name: string, settings = defaultSettings(), client: any = this.db) {
    const id = randomUUID(),
      storageKey = randomUUID();
    const folder = join(config.workspaceStorage, storageKey, 'files');
    await mkdir(folder, { recursive: true, mode: 0o700 });
    try {
      const persist = async (tx: any) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`workspace-admission:${ownerId}`}))`;
        const count = await tx.workspace.count({ where: { ownerId } });
        if (count >= config.maxWorkspaces)
          throw new HttpException(
            'This account reached its workspace limit, including workspaces in trash.',
            429,
          );
        return tx.workspace.create({
          data: { id, ownerId, name, storageKey, settings: json(settings) },
        });
      };
      return client === this.db ? await this.db.$transaction(persist) : await persist(client);
    } catch (error) {
      await rm(join(config.workspaceStorage, storageKey), { recursive: true, force: true });
      throw error;
    }
  }
  async ensurePersonal(ownerId: string) {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`personal-workspace:${ownerId}`}))`;
      const existing = await tx.workspace.findFirst({ where: { ownerId } });
      if (existing) return existing;
      return this.create(ownerId, 'Personal', defaultSettings(), tx);
    });
  }
  async owned(id: string, ownerId: string, trashed = false) {
    const workspace = await this.db.workspace.findFirst({
      where: { id, ownerId, ...(trashed ? { deletedAt: { not: null } } : { deletedAt: null }) },
    });
    if (!workspace) throw new HttpException('This workspace was not found.', 404);
    return workspace;
  }
}
