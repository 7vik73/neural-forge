import { HttpException } from '@nestjs/common';
import { Database } from '../infrastructure/database.js';
import { verifyPassword } from '../infrastructure/security.js';
import { trashDeadline } from '../workspaces/workspace-defaults.js';
import { Workspaces } from '../workspaces/workspaces.service.js';
import { AccountCredentials } from './account-credentials.js';
export class AccountStatus {
  constructor(
    private readonly db: Database,
    private readonly workspaces: Workspaces,
    private readonly credentials: AccountCredentials,
  ) {}
  async activeAdmin(tx: any, userId: string, nextStatus: string, isAdmin?: boolean) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('account-administrators'))`;
    const user = await this.credentials.lockedUser(tx, userId);
    if (
      user.status === 'active' &&
      user.isAdmin &&
      (nextStatus !== 'active' || isAdmin === false)
    ) {
      if ((await tx.user.count({ where: { status: 'active', isAdmin: true } })) <= 1)
        throw new HttpException('Keep at least one active administrator.', 409);
    }
    return user;
  }
  async status(
    userId: string,
    status: 'active' | 'suspended' | 'deleted',
    isAdmin?: boolean,
    currentPassword?: string,
  ) {
    await this.db.$transaction(async (tx) => {
      const old = await this.activeAdmin(tx, userId, status, isAdmin);
      if (currentPassword !== undefined && !verifyPassword(currentPassword, old.passwordHash))
        throw new HttpException('The password is incorrect.', 401);
      if (old.deletedAt && old.deletedAt <= trashDeadline())
        throw new HttpException('The recovery period has ended.', 410);
      await tx.user.update({
        where: { id: userId },
        data: {
          status,
          ...(isAdmin !== undefined ? { isAdmin } : {}),
          deletedAt: status === 'deleted' ? new Date() : null,
        },
      });
      if (status !== 'active') {
        await tx.session.deleteMany({ where: { userId } });
        await tx.accountToken.deleteMany({
          where: { OR: [{ userId }, { createdById: userId, purpose: 'invite' }] },
        });
        if (status === 'deleted')
          await tx.workspace.updateMany({
            where: { ownerId: userId, deletedAt: null },
            data: { deletedAt: new Date() },
          });
      }
    });
    if (status !== 'active')
      for (const workspace of await this.db.workspace.findMany({ where: { ownerId: userId } }))
        await this.workspaces.stop(workspace.id);
    return { ok: true };
  }
}
