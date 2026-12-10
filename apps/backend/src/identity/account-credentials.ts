import { HttpException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { Database } from '../infrastructure/database.js';
import { digest, verifyPassword } from '../infrastructure/security.js';
export class AccountCredentials {
  constructor(private readonly db: Database) {}
  async lockedUser(tx: any, userId: string) {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    return tx.user.findUniqueOrThrow({ where: { id: userId } });
  }
  async confirm(userId: string, value: string) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id: userId } });
    if (!verifyPassword(value, user.passwordHash))
      throw new HttpException('The password is incorrect.', 401);
    return user;
  }
  async token(
    purpose: string,
    values: {
      userId?: string;
      username?: string;
      createdById?: string;
      workspaceId?: string;
      role?: string;
    },
  ) {
    const raw = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + (purpose === 'invite' ? 7 * 86400_000 : 30 * 60_000));
    await this.db.accountToken.create({ data: { id: digest(raw), purpose, ...values, expiresAt } });
    return { url: `${config.appUrl}/#${purpose}=${raw}`, expiresAt };
  }
}
