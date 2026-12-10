import {
  Body,
  Controller,
  Delete,
  HttpException,
  Inject,
  Patch,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Database } from '../infrastructure/database.js';
import { passwordHash, verifyPassword } from '../infrastructure/security.js';
import { AuthGuard } from './guards/auth-guard.js';
@Controller('api/v1/account')
@UseGuards(AuthGuard)
export class AccountController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(Accounts) private readonly accounts: Accounts,
  ) {}
  @Patch() async profile(@Body() body: unknown) {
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
  @Post('password') async changePassword(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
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
    return this.accounts.setSession(response, session);
  }
  @Delete() async remove(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    const data = z.object({ password: z.string() }).parse(body);
    await this.accounts.status(actor(), 'deleted', undefined, data.password);
    response.clearCookie('forge_session', { path: '/' });
    return { ok: true };
  }
}

import { actor, password, safeUser, username } from './account-helpers.js';
import { Accounts } from './accounts.service.js';
