import { Body, Controller, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../identity/guards/auth-guard.js';
import { Database } from '../infrastructure/database.js';
import { authorizedWorkspace } from './workspace-access.js';
@Controller('api/v1/workspaces')
@UseGuards(AuthGuard)
export class WorkspaceInvitesController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(Accounts) private readonly accounts: Accounts,
  ) {}
  @Get(':workspaceId/invites') async invites(@Param('workspaceId') id: string) {
    await authorizedWorkspace(this.db.system, id, 'owner');
    return this.accounts.listWorkspaceInvites(id);
  }
  @Post(':workspaceId/invites') async invite(
    @Param('workspaceId') id: string,
    @Body() body: unknown,
  ) {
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
}

import { actor, inviteRole } from '../identity/account-helpers.js';
import { Accounts } from '../identity/accounts.service.js';
