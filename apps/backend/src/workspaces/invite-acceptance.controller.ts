import { Body, Controller, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../identity/guards/auth-guard.js';
import { Database } from '../infrastructure/database.js';
@Controller('api/v1/auth')
export class InviteAcceptanceController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(Accounts) private readonly accounts: Accounts,
  ) {}
  @Get('invites/:token') async inviteDetails(@Param('token') token: string) {
    const invite = await this.accounts.resolveWorkspaceInvite(token);
    return {
      workspaceId: invite.workspaceId,
      workspaceName: invite.workspace.name,
      role: invite.role,
    };
  }
  @Post('invites/accept') @UseGuards(AuthGuard) async acceptInvite(@Body() body: unknown) {
    const { token } = z.object({ token: z.string().min(1) }).parse(body);
    const invite = await this.accounts.resolveWorkspaceInvite(token);
    const existingOwner = await this.db.workspace.findFirst({
      where: { id: invite.workspaceId, ownerId: actor() },
      select: { id: true, name: true },
    });
    if (existingOwner)
      return {
        workspaceId: existingOwner.id,
        workspaceName: existingOwner.name,
        role: 'owner',
        alreadyMember: true,
      };
    await this.db.workspaceMember.upsert({
      where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId: actor() } },
      create: { workspaceId: invite.workspaceId, userId: actor(), role: invite.role },
      update: { role: invite.role },
    });
    return {
      workspaceId: invite.workspaceId,
      workspaceName: invite.workspace.name,
      role: invite.role,
      alreadyMember: false,
    };
  }
}

import { actor } from '../identity/account-helpers.js';
import { Accounts } from '../identity/accounts.service.js';
