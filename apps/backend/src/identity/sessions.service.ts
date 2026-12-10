import { HttpException } from '@nestjs/common';
import type { Response } from 'express';
import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { Database } from '../infrastructure/database.js';
import { digest, verifyPassword } from '../infrastructure/security.js';
import { AccountCredentials } from './account-credentials.js';
export class Sessions {
  constructor(
    private readonly db: Database,
    private readonly credentials: AccountCredentials,
  ) {}
  async createSession(tx: any, userId: string) {
    const token = randomBytes(32).toString('hex'),
      expiresAt = new Date(Date.now() + 7 * 86400_000);
    await tx.session.create({ data: { id: digest(token), userId, expiresAt } });
    return { token, expiresAt };
  }
  setSession(response: Response, { token, expiresAt }: { token: string; expiresAt: Date }) {
    response.cookie('forge_session', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: new URL(config.appUrl).protocol === 'https:',
      expires: expiresAt,
      path: '/',
    });
    return { ok: true };
  }
  async authenticate(userId: string, value: string) {
    const session = await this.db.$transaction(async (tx) => {
      const user = await this.credentials.lockedUser(tx, userId);
      if (user.status !== 'active' || !verifyPassword(value, user.passwordHash))
        throw new HttpException('The username or password is incorrect.', 401);
      return this.createSession(tx, userId);
    });
    return session;
  }
  async session(userId: string, response: Response, value: string) {
    return this.setSession(response, await this.authenticate(userId, value));
  }
}
