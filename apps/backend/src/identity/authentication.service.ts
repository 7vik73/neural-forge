import { HttpException } from '@nestjs/common';
import { z } from 'zod';
import { Database } from '../infrastructure/database.js';
import { digest, passwordHash } from '../infrastructure/security.js';
import { defaultSettings } from '../workspaces/workspace-defaults.js';
import { Workspaces } from '../workspaces/workspaces.service.js';
import { actor, inviteRole, password, safeUser, username } from './account-helpers.js';
import { Accounts } from './accounts.service.js';
export class AuthenticationService {
  constructor(
    private readonly db: Database,
    private readonly accounts: Accounts,
    private readonly workspaces: Workspaces,
  ) {}
  async register(body: unknown) {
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
    return this.accounts.authenticate(user.id, data.password);
  }
  async login(body: unknown) {
    const data = z.object({ username, password: z.string().max(200) }).parse(body);
    const user = await this.db.user.findUnique({ where: { username: data.username } });
    if (!user) throw new HttpException('The username or password is incorrect.', 401);
    return this.accounts.authenticate(user.id, data.password);
  }
  me() {
    return this.db.user.findUniqueOrThrow({ where: { id: actor() }, select: safeUser });
  }
  async logout(token: string) {
    await this.db.session.deleteMany({ where: { id: digest(token) } });
    return { ok: true };
  }
}
