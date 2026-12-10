import {
  Body,
  Controller,
  Get,
  HttpException,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { Database } from '../infrastructure/database.js';
import { RequestLimits } from '../infrastructure/request-limits.js';
import { digest, passwordHash } from '../infrastructure/security.js';
import { defaultSettings } from '../workspaces/workspace-defaults.js';
import { Workspaces } from '../workspaces/workspaces.service.js';
import { AuthGuard } from './guards/auth-guard.js';
@Controller('api/v1/auth')
export class AuthController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(Accounts) private readonly accounts: Accounts,
    @Inject(RequestLimits) private readonly limits: RequestLimits,
    @Inject(Workspaces) private readonly workspaces: Workspaces,
  ) {}
  @Post('register') async register(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    origin(req);
    await this.limits.auth(req, 'register');
    const data = z
      .object({
        username,
        password,
        timezone: z.string().default('UTC'),
        inviteToken: z.string().optional(),
      })
      .parse(body);
    new Intl.DateTimeFormat('en', { timeZone: data.timezone });
    const user = await this.db.$transaction(async (tx) => {
      const invite = data.inviteToken
        ? await tx.workspaceInvite.findUnique({
            where: { tokenHash: digest(data.inviteToken) },
            include: { workspace: { select: { id: true, deletedAt: true } } },
          })
        : null;
      if (data.inviteToken && (!invite || invite.revokedAt || invite.workspace.deletedAt))
        throw new HttpException('This workspace invite is invalid or has been revoked.', 410);
      if (invite && !inviteRole.safeParse(invite.role).success)
        throw new HttpException('This workspace invite has an invalid role.', 410);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('account-administrators'))`;
      const first = (await tx.user.count()) === 0;
      await tx.installation.upsert({
        where: { id: 'owner' },
        create: { id: 'owner', settings: defaultSettings(data.timezone) },
        update: {},
      });
      const user = await tx.user.create({
        data: {
          username: data.username,
          displayName: data.username,
          passwordHash: passwordHash(data.password),
          isAdmin: first,
        },
      });
      if (invite) {
        await tx.workspaceMember.upsert({
          where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId: user.id } },
          create: { workspaceId: invite.workspaceId!, userId: user.id, role: invite.role! },
          update: { role: invite.role! },
        });
      }
      await this.workspaces.create(user.id, 'Personal', defaultSettings(data.timezone), tx);
      return user;
    });
    return this.accounts.session(user.id, response, data.password);
  }
  @Post('setup') setup() {
    throw new HttpException('Create an account on the Sign up page.', 410);
  }
  @Post('login') async login(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    origin(req);
    await this.limits.auth(req, 'login');
    const data = z.object({ username, password: z.string().max(200) }).parse(body);
    const user = await this.db.user.findUnique({ where: { username: data.username } });
    if (!user) throw new HttpException('The username or password is incorrect.', 401);
    return this.accounts.session(user.id, response, data.password);
  }
  @Get('me') @UseGuards(AuthGuard) me() {
    return this.db.user.findUniqueOrThrow({ where: { id: actor() }, select: safeUser });
  }
  @Post('logout') @UseGuards(AuthGuard) async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.db.session.deleteMany({ where: { id: digest(req.cookies.forge_session) } });
    response.clearCookie('forge_session', { path: '/' });
    return { ok: true };
  }
  @Post('invitation') accept() {
    throw new HttpException('Open the invite link in your browser to create your account.', 400);
  }
  @Post('recover') async recover(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    origin(req);
    await this.limits.auth(req, 'recover');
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
    response.clearCookie('forge_session', { path: '/' });
    return { ok: true, message: 'Password changed. Sign in with your username and new password.' };
  }
}

import { actor, inviteRole, origin, password, safeUser, username } from './account-helpers.js';
import { Accounts } from './accounts.service.js';
