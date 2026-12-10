import { HttpException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { inviteToken, inviteUrl } from '../identity/account-helpers.js';
import { Database } from '../infrastructure/database.js';
import { digest } from '../infrastructure/security.js';
export class WorkspaceInvites {
  constructor(private readonly db: Database) {}
  async createWorkspaceInvite(
    workspaceId: string,
    role: 'editor' | 'viewer',
    creatorId: string,
    regenerate = false,
  ) {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`workspace-invite:${workspaceId}:${role}`}))`;
      const current = await tx.workspaceInvite.findFirst({
        where: { workspaceId, role, revokedAt: null },
        orderBy: { createdAt: 'desc' },
      });
      if (current && !regenerate) {
        const token = inviteToken(current.id, current.generation);
        return { role, active: true, createdAt: current.createdAt, url: inviteUrl(token) };
      }
      if (current)
        await tx.workspaceInvite.update({
          where: { id: current.id },
          data: { revokedAt: new Date() },
        });
      const id = randomBytes(16).toString('hex');
      const generation = randomBytes(16).toString('hex');
      const token = inviteToken(id, generation);
      const created = await tx.workspaceInvite.create({
        data: {
          id,
          workspaceId,
          role,
          generation,
          tokenHash: digest(token),
          createdById: creatorId,
        },
      });
      return { role, active: true, createdAt: created.createdAt, url: inviteUrl(token) };
    });
  }
  async listWorkspaceInvites(workspaceId: string) {
    const rows = await this.db.workspaceInvite.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
    });
    return (['editor', 'viewer'] as const).map((role) => {
      const row = rows.find((item) => item.role === role);
      return {
        role,
        status: row ? (row.revokedAt ? 'revoked' : 'active') : 'not_created',
        active: !!row && !row.revokedAt,
        createdAt: row?.createdAt ?? null,
      };
    });
  }
  async revokeWorkspaceInvite(workspaceId: string, role: 'editor' | 'viewer') {
    await this.db.workspaceInvite.updateMany({
      where: { workspaceId, role, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { role, active: false };
  }
  async resolveWorkspaceInvite(raw: string) {
    const row = await this.db.workspaceInvite.findUnique({
      where: { tokenHash: digest(raw) },
      include: { workspace: { select: { id: true, name: true, deletedAt: true } } },
    });
    if (!row || row.revokedAt || row.workspace.deletedAt)
      throw new HttpException('This workspace invite is invalid or has been revoked.', 410);
    return row;
  }
}
