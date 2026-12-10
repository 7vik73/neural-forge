import { HttpException } from '@nestjs/common';
import { z } from 'zod';
import { Database } from '../infrastructure/database.js';
import { digest, passwordHash, verifyPassword } from '../infrastructure/security.js';
import { actor, password } from './account-helpers.js';
import { Accounts } from './accounts.service.js';
export class PasswordsService {
  constructor(
    private readonly db: Database,
    private readonly accounts: Accounts,
  ) {}
  async recover(body: unknown) {
    const data = z.object({ token: z.string(), password }).parse(body);
    await this.db.$transaction(async (tx) => {
      const record = await tx.accountToken.findUnique({ where: { id: digest(data.token) } });
      if (!record?.userId || record.purpose !== 'reset')
        throw new HttpException('This recovery link expired or was already used.', 410);
      const user = await this.accounts.lockedUser(tx, record.userId);
      const claim = await tx.accountToken.updateMany({
        where: {
          id: digest(data.token),
          purpose: 'reset',
          consumedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { consumedAt: new Date() },
      });
      if (!claim.count)
        throw new HttpException('This recovery link expired or was already used.', 410);
      if (user.status !== 'active')
        throw new HttpException('Ask an administrator to reactivate this account.', 403);
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: passwordHash(data.password) },
      });
      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.accountToken.deleteMany({ where: { userId: user.id } });
    });
    return { ok: true, message: 'Password changed. Sign in with your username and new password.' };
  }
  async changePassword(body: unknown) {
    const data = z.object({ currentPassword: z.string(), password }).parse(body);
    const session = await this.db.$transaction(async (tx) => {
      const user = await this.accounts.lockedUser(tx, actor());
      if (user.status !== 'active' || !verifyPassword(data.currentPassword, user.passwordHash))
        throw new HttpException('The password is incorrect.', 401);
      await tx.user.update({
        where: { id: actor() },
        data: { passwordHash: passwordHash(data.password) },
      });
      await tx.session.deleteMany({ where: { userId: actor() } });
      await tx.accountToken.deleteMany({ where: { userId: actor() } });
      return this.accounts.createSession(tx, actor());
    });
    return session;
  }
}
