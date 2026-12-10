import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  Inject,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard } from '../identity/guards/auth-guard.js';
import { WorkspaceGuard } from '../identity/guards/workspace-guard.js';
import { Database } from '../infrastructure/database.js';
import { authorizedWorkspace } from './workspace-access.js';
@Controller('api/v1/workspaces')
@UseGuards(AuthGuard)
export class WorkspaceMembersController {
  constructor(@Inject(Database) private readonly db: Database) {}
  @Get(':workspaceId/members') @UseGuards(WorkspaceGuard) async members(
    @Param('workspaceId') id: string,
  ) {
    const workspace = await authorizedWorkspace(this.db.system, id, 'viewer');
    const owner = await this.db.user.findUniqueOrThrow({
      where: { id: workspace.ownerId },
      select: { id: true, username: true, displayName: true },
    });
    const members = await this.db.workspaceMember.findMany({
      where: { workspaceId: id },
      select: { userId: true, role: true, user: { select: { username: true, displayName: true } } },
    });
    return [{ userId: owner.id, role: 'owner', user: owner }, ...members];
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
}

import { username } from '../identity/account-helpers.js';
