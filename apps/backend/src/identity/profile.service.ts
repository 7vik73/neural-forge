import { HttpException } from '@nestjs/common';
import { z } from 'zod';
import { Database } from '../infrastructure/database.js';
import { verifyPassword } from '../infrastructure/security.js';
import { actor, safeUser, username } from './account-helpers.js';
import { Accounts } from './accounts.service.js';
export class ProfileService {
  constructor(
    private readonly db: Database,
    private readonly accounts: Accounts,
  ) {}
  async profile(body: unknown) {
    const data = z
      .object({
        displayName: z.string().trim().min(1).max(80),
        username: username.optional(),
        currentPassword: z.string().optional(),
      })
      .parse(body);
    return this.db.$transaction(async (tx) => {
      const user = await this.accounts.lockedUser(tx, actor());
      if (user.status !== 'active') throw new HttpException('Sign in again.', 401);
      if (
        data.username &&
        data.username !== user.username &&
        !verifyPassword(data.currentPassword ?? '', user.passwordHash)
      )
        throw new HttpException('The password is incorrect.', 401);
      return tx.user.update({
        where: { id: actor() },
        data: {
          displayName: data.displayName,
          ...(data.username ? { username: data.username, mustCompleteProfile: false } : {}),
        },
        select: safeUser,
      });
    });
  }
  async remove(body: unknown) {
    const data = z.object({ password: z.string() }).parse(body);
    await this.accounts.status(actor(), 'deleted', undefined, data.password);
    return { ok: true };
  }
}
