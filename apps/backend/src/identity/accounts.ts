import { WorkspaceSettingsSchema } from '@forge/contracts';
import { apps } from '@forge/connectors';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  Inject,
  Injectable,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { createHmac, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { WorkflowAI } from '../ai/ai.js';
import { config } from '../config.js';
import { Database, json } from '../infrastructure/database.js';
import { RequestLimits } from '../infrastructure/request-limits.js';
import { digest, passwordHash, verifyPassword } from '../infrastructure/security.js';
import { defaultSettings, trashDeadline } from '../infrastructure/storage.js';
import { AdminGuard, AuthGuard, WorkspaceGuard, WorkspacePermission } from './auth.js';
import { accessScope, authorizedWorkspace, currentWorkspace } from './scope.js';
import { Workspaces } from './workspaces.js';

const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_.-]{2,31}$/, 'Use 3–32 letters, numbers, dots, dashes or underscores.');
const password = z.string().min(12).max(200);
const actor = () => accessScope.getStore()!.userId!;
const inviteRole = z.enum(['editor', 'viewer']);
function inviteToken(id: string, generation: string) {
  return createHmac('sha256', Buffer.from(config.encryptionKey, 'hex'))
    .update(`${id}:${generation}`)
    .digest('hex');
}
function inviteUrl(token: string) {
  return `${config.appUrl}/#invite=${encodeURIComponent(token)}`;
}
const safeUser = {
  id: true,
  username: true,
  displayName: true,
  isAdmin: true,
  status: true,
  mustCompleteProfile: true,
  deletedAt: true,
} as const;
function origin(req: Request) {
  if (
    req.headers.origin !== new URL(config.appUrl).origin ||
    req.headers['x-forge-request'] !== '1'
  )
    throw new HttpException('Open this action in the application.', 403);
}
@Injectable()
export class Accounts {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(Workspaces) private readonly workspaces: Workspaces,
  ) {}
  async lockedUser(tx: any, userId: string) {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    return tx.user.findUniqueOrThrow({ where: { id: userId } });
  }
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
  async session(userId: string, response: Response, value: string) {
    const session = await this.db.$transaction(async (tx) => {
      const user = await this.lockedUser(tx, userId);
      if (user.status !== 'active' || !verifyPassword(value, user.passwordHash))
        throw new HttpException('The username or password is incorrect.', 401);
      return this.createSession(tx, userId);
    });
    return this.setSession(response, session);
  }
  async confirm(userId: string, value: string) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id: userId } });
    if (!verifyPassword(value, user.passwordHash))
      throw new HttpException('The password is incorrect.', 401);
    return user;
  }
  async token(
    purpose: string,
    values: { userId?: string; username?: string; createdById?: string; workspaceId?: string; role?: string },
  ) {
    const raw = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + (purpose === 'invite' ? 7 * 86400_000 : 30 * 60_000));
    await this.db.accountToken.create({ data: { id: digest(raw), purpose, ...values, expiresAt } });
    return { url: `${config.appUrl}/#${purpose}=${raw}`, expiresAt };
  }
  async createWorkspaceInvite(workspaceId: string, role: 'editor' | 'viewer', creatorId: string, regenerate = false) {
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
        await tx.workspaceInvite.update({ where: { id: current.id }, data: { revokedAt: new Date() } });
      const id = randomBytes(16).toString('hex');
      const generation = randomBytes(16).toString('hex');
      const token = inviteToken(id, generation);
      const created = await tx.workspaceInvite.create({
        data: { id, workspaceId, role, generation, tokenHash: digest(token), createdById: creatorId },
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
  async activeAdmin(tx: any, userId: string, nextStatus: string, isAdmin?: boolean) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('account-administrators'))`;
    const user = await this.lockedUser(tx, userId);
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
  @Get('invites/:token') async inviteDetails(@Param('token') token: string) {
    const invite = await this.accounts.resolveWorkspaceInvite(token);
    return { workspaceId: invite.workspaceId, workspaceName: invite.workspace.name, role: invite.role };
  }
  @Post('invites/accept') @UseGuards(AuthGuard) async acceptInvite(@Body() body: unknown) {
    const { token } = z.object({ token: z.string().min(1) }).parse(body);
    const invite = await this.accounts.resolveWorkspaceInvite(token);
    const existingOwner = await this.db.workspace.findFirst({
      where: { id: invite.workspaceId, ownerId: actor() },
      select: { id: true, name: true },
    });
    if (existingOwner) return { workspaceId: existingOwner.id, workspaceName: existingOwner.name, role: 'owner', alreadyMember: true };
    await this.db.workspaceMember.upsert({
      where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId: actor() } },
      create: { workspaceId: invite.workspaceId, userId: actor(), role: invite.role },
      update: { role: invite.role },
    });
    return { workspaceId: invite.workspaceId, workspaceName: invite.workspace.name, role: invite.role, alreadyMember: false };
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

@Controller('api/v1/admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(Accounts) private readonly accounts: Accounts,
  ) {}
  @Get('users') users() {
    return this.db.user.findMany({
      select: { ...safeUser, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
  }
  @Patch('users/:id') status(@Param('id') id: string, @Body() body: unknown) {
    const data = z
      .object({
        status: z.enum(['active', 'suspended', 'deleted']),
        isAdmin: z.boolean().optional(),
      })
      .parse(body);
    return this.accounts.status(id, data.status, data.isAdmin);
  }
  @Post('users/:id/recovery') async recovery(@Param('id') id: string) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id } });
    if (user.status !== 'active') throw new Error('Reactivate this account first.');
    await this.db.accountToken.deleteMany({ where: { userId: id, purpose: 'reset' } });
    return this.accounts.token('reset', { userId: id, createdById: actor() });
  }
}

@Controller('api/v1/workspaces')
@UseGuards(AuthGuard)
export class WorkspaceController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(Workspaces) private readonly workspaces: Workspaces,
    @Inject(Accounts) private readonly accounts: Accounts,
  ) {}
  @Get() async list(@Query('trash') trash?: string) {
    const owned = await this.db.workspace.count({ where: { ownerId: actor() } });
    if (!owned) await this.workspaces.ensurePersonal(actor());
    const rows = await this.db.workspace.findMany({
      where:
        trash === 'true'
          ? { ownerId: actor(), deletedAt: { gt: trashDeadline() } }
          : {
              deletedAt: null,
              owner: { status: 'active' },
              OR: [{ ownerId: actor() }, { members: { some: { userId: actor() } } }],
            },
      include: { members: true },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((w) => ({
      id: w.id,
      name: w.name,
      deletedAt: w.deletedAt,
      createdAt: w.createdAt,
      role: w.ownerId === actor() ? 'owner' : w.members.find((m) => m.userId === actor())!.role,
      shared: w.members.length > 0,
    }));
  }
  @Get(':workspaceId/members') @UseGuards(WorkspaceGuard) async members(@Param('workspaceId') id: string) {
    const workspace = await authorizedWorkspace(this.db.system, id, 'viewer');
    const owner = await this.db.user.findUniqueOrThrow({
      where: { id: workspace.ownerId },
      select: { id: true, username: true, displayName: true },
    });
    const members = await this.db.workspaceMember.findMany({
      where: { workspaceId: id },
      select: { userId: true, role: true, user: { select: { username: true, displayName: true } } },
    });
    return [
      { userId: owner.id, role: 'owner', user: owner },
      ...members,
    ];
  }
  @Get(':workspaceId/invites') async invites(@Param('workspaceId') id: string) {
    await authorizedWorkspace(this.db.system, id, 'owner');
    return this.accounts.listWorkspaceInvites(id);
  }
  @Post(':workspaceId/invites') async invite(@Param('workspaceId') id: string, @Body() body: unknown) {
    await authorizedWorkspace(this.db.system, id, 'owner');
    const { role } = z.object({ role: inviteRole }).parse(body);
    return this.accounts.createWorkspaceInvite(id, role, actor());
  }
  @Post(':workspaceId/invites/:role/regenerate') async regenerateInvite(
    @Param('workspaceId') id: string,
    @Param('role') role: string,
  ) {
    await authorizedWorkspace(this.db.system, id, 'owner');
    return this.accounts.createWorkspaceInvite(id, inviteRole.parse(role), actor(), true);
  }
  @Post(':workspaceId/invites/:role/revoke') async revokeInvite(
    @Param('workspaceId') id: string,
    @Param('role') role: string,
  ) {
    await authorizedWorkspace(this.db.system, id, 'owner');
    return this.accounts.revokeWorkspaceInvite(id, inviteRole.parse(role));
  }
  @Get(':workspaceId/notes') @UseGuards(WorkspaceGuard) async notes(@Param('workspaceId') id: string) {
    await authorizedWorkspace(this.db.system, id, 'viewer');
    return this.db.note.findMany({ orderBy: { updatedAt: 'desc' } });
  }
  @Post(':workspaceId/notes') @UseGuards(WorkspaceGuard) async createNote(@Param('workspaceId') id: string, @Body() body: unknown) {
    await authorizedWorkspace(this.db.system, id, 'editor');
    const data = z.object({ title: z.string().trim().min(1).max(120), text: z.string().max(100_000) }).parse(body);
    return this.db.note.create({ data: { ...data, createdById: actor() } });
  }
  @Patch(':workspaceId/notes/:noteId') @UseGuards(WorkspaceGuard) async updateNote(@Param('workspaceId') id: string, @Param('noteId') noteId: string, @Body() body: unknown) {
    await authorizedWorkspace(this.db.system, id, 'editor');
    const data = z.object({ title: z.string().trim().min(1).max(120), text: z.string().max(100_000) }).parse(body);
    return this.db.note.update({ where: { id: noteId, workspaceId: id }, data });
  }
  @Delete(':workspaceId/notes/:noteId') @UseGuards(WorkspaceGuard) async deleteNote(@Param('workspaceId') id: string, @Param('noteId') noteId: string) {
    await authorizedWorkspace(this.db.system, id, 'editor');
    await this.db.note.delete({ where: { id: noteId, workspaceId: id } });
    return { ok: true };
  }
  @Post(':workspaceId/members') async addMember(
    @Param('workspaceId') id: string,
    @Body() body: unknown,
  ) {
    const workspace = await authorizedWorkspace(this.db.system, id, 'owner');
    const data = z.object({ username, role: z.enum(['editor', 'viewer']) }).parse(body);
    const user = await this.db.user.findFirst({
      where: { username: data.username, status: 'active' },
    });
    if (!user) throw new HttpException('No active account has that username.', 404);
    if (user.id === workspace.ownerId)
      throw new HttpException('The workspace owner already has access.', 409);
    await this.db.workspaceMember.upsert({
      where: { workspaceId_userId: { workspaceId: id, userId: user.id } },
      create: { workspaceId: id, userId: user.id, role: data.role },
      update: { role: data.role },
    });
    return { ok: true };
  }
  @Patch(':workspaceId/members/:userId') async role(
    @Param('workspaceId') id: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
  ) {
    await authorizedWorkspace(this.db.system, id, 'owner');
    const { role } = z.object({ role: z.enum(['editor', 'viewer']) }).parse(body);
    await this.db.workspaceMember.update({
      where: { workspaceId_userId: { workspaceId: id, userId } },
      data: { role },
    });
    return { ok: true };
  }
  @Delete(':workspaceId/members/:userId') async removeMember(
    @Param('workspaceId') id: string,
    @Param('userId') userId: string,
  ) {
    const workspace = await authorizedWorkspace(this.db.system, id, 'owner');
    if (userId === workspace.ownerId)
      throw new HttpException('The workspace owner cannot be removed.', 409);
    await this.db.workspaceMember.deleteMany({ where: { workspaceId: id, userId } });
    return { ok: true };
  }
  @Post() async create(@Body() body: unknown) {
    const { name } = z.object({ name: z.string().trim().min(1).max(80) }).parse(body);
    const settings = (await this.db.installation.findUnique({ where: { id: 'owner' } }))
      ?.settings as any;
    const workspace = await this.workspaces.create(actor(), name, {
      ...defaultSettings(),
      ...settings,
    });
    return { id: workspace.id, name: workspace.name };
  }
  @Patch(':workspaceId') async rename(@Param('workspaceId') id: string, @Body() body: unknown) {
    const { name } = z.object({ name: z.string().trim().min(1).max(80) }).parse(body);
    await this.workspaces.owned(id, actor());
    return this.db.workspace.update({
      where: { id },
      data: { name },
      select: { id: true, name: true },
    });
  }
  @Delete(':workspaceId') trash(@Param('workspaceId') id: string) {
    return this.workspaces.trash(id, actor());
  }
  @Post(':workspaceId/restore') async restore(@Param('workspaceId') id: string) {
    await this.workspaces.restore(id, actor());
    return { ok: true };
  }
  @Post(':workspaceId/purge') async purge(@Param('workspaceId') id: string, @Body() body: unknown) {
    const data = z.object({ password: z.string() }).parse(body);
    await this.accounts.confirm(actor(), data.password);
    await this.workspaces.owned(id, actor(), true);
    await this.workspaces.purge(id);
    return { ok: true };
  }
}

@Controller('api/v1/workspaces/:workspaceId/settings')
@UseGuards(WorkspaceGuard)
export class WorkspaceSettingsController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(WorkflowAI) private readonly ai: WorkflowAI,
  ) {}
  @Get() async get() {
    const workspace = await this.db.workspace.findUniqueOrThrow({
      where: { id: currentWorkspace() },
    });
    const { model: _legacyModel, ...settings } = workspace.settings as Record<string, unknown>;
    return settings;
  }
  @Patch() @WorkspacePermission('owner') async update(@Body() body: unknown) {
    const data = WorkspaceSettingsSchema.parse(body);
    for (const [appId, id] of Object.entries(data.defaultConnections)) {
      if (!id) continue;
      const app = apps.find((app) => app.id === appId);
      const connection = await this.db.connection.findUnique({ where: { id } });
      if (!app || !connection || connection.kind !== app.connectionKind)
        throw new Error(`Choose a connected ${appId} account in this workspace.`);
    }
    if (data.ai?.connectionId) await this.ai.credentials(data.ai);

    await this.db.workspace.update({
      where: { id: currentWorkspace() },
      data: { settings: json(data) },
    });
    return data;
  }
}
